// Settings › Identity, end to end (docs/plans/n1-identity.md, step 9): the
// entry is there only when the channel has identity, the set-up shows the
// sheet and checks three of its words, no file in the workspace's folder and
// no log line holds the words, a second computer is approved by four words
// and removed again, a third brings the identity back from the sheet, the
// passphrase store locks the key across a relaunch, the marks beside text
// on the page sit within 0.75px of it in both themes, and a computer whose keys
// can't be read brings them back from the sheet and lists its earlier key for
// what it is. Identity is on through
// `ALEPH_IDENTITY=1` (`electron/main/identity/gate.ts`); the keys and the
// words are the app's own, made at run time, so nothing secret is written here.
//
// A second computer is `launchPeer`: its own app data on the first's folder,
// which is how two computers meet (`.aleph/identity/`, the synced folder).

import { expect, test } from '@playwright/test'
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Locator, Page } from 'playwright'
import { DAY_NAMES, MONTH_NAMES, RECOVERY_WORD_COUNT, present } from '@aleph/shared'
import { inkIn, textInk, type Ink } from './ink.js'
import { launchPeer, launchWith, ONE_PROPERTY_ONE_TAG, type Peer, type Workspace } from './workspace.js'

const ON = { ALEPH_IDENTITY: '1' }
const PASSPHRASE_STORE = { ALEPH_IDENTITY: '1', ALEPH_KEY_STORE: 'passphrase' }
/** A passphrase for the test's own throwaway store. */
const PASSPHRASE = 'correct horse staple'
/** The page follows the folder every 5 seconds (`identity-ipc.ts`), and a change reaches the other computer within one more. */
const WITHIN_A_TICK = 10_000
const THEMES = ['light', 'dark'] as const

const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
const devicesOf = (page: Page): Locator => page.locator('.settings-group[aria-label="Your devices"] .settings-item')
const keyOf = (page: Page): Locator => page.locator('.identity-key')

/** Opens Settings on its Identity page. */
async function openIdentity(page: Page): Promise<void> {
  if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
}

/** The 24 words of the sheet on screen, in order, after checking their numbers. */
async function sheetWords(page: Page): Promise<string[]> {
  await expect(dialogOf(page).locator('.recovery-sheet-text')).toHaveCount(RECOVERY_WORD_COUNT)
  const numbers = await dialogOf(page).locator('.recovery-sheet-number').allInnerTexts()
  expect(numbers.map((n) => n.trim())).toEqual(Array.from({ length: RECOVERY_WORD_COUNT }, (_, i) => String(i + 1)))
  const words = (await dialogOf(page).locator('.recovery-sheet-text').allInnerTexts()).map((w) => w.trim())
  for (const word of words) expect(word).toMatch(/^[a-z]+$/)
  return words
}

/** The step that asks for three words: which ones, from its sentence. */
async function askedPlaces(page: Page): Promise<number[]> {
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Check your recovery sheet')
  const body = await dialogOf(page).locator('.confirm-body').innerText()
  const places = (/Type words ([\d, and]+) from your sheet\./.exec(body)?.[1] ?? '').match(/\d+/g)
  return present(places).map(Number)
}

/** Types the asked words from the sheet, and presses Confirm. */
async function checkSheet(page: Page, words: readonly string[]): Promise<void> {
  for (const place of await askedPlaces(page))
    await dialogOf(page)
      .getByLabel(`Word ${place}`, { exact: true })
      .fill(present(words[place - 1]))
  await dialogOf(page).getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(dialogOf(page)).toHaveCount(0)
}

/**
 * "Set up identity" on the open Identity page: with a passphrase where the
 * computer's key store asks for one, to the sheet, and then either the check
 * of three words (`later: false`) or "Later". The sheet's words.
 */
async function setUp(page: Page, { passphrase, later = false }: { passphrase?: string; later?: boolean } = {}): Promise<string[]> {
  await page.getByRole('button', { name: 'Set up identity', exact: true }).click()
  if (passphrase !== undefined) {
    await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Choose a passphrase')
    await dialogOf(page).getByLabel('Passphrase', { exact: true }).fill(passphrase)
    await dialogOf(page).getByLabel('Type it again', { exact: true }).fill(`${passphrase}!`)
    await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(dialogOf(page).locator('.identity-error')).toHaveText('The two don’t match.')
    await dialogOf(page).getByLabel('Type it again', { exact: true }).fill(passphrase)
    await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
  }
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Your recovery sheet')
  const words = await sheetWords(page)
  await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Check your recovery sheet')
  if (later) {
    await dialogOf(page).getByRole('button', { name: 'Later', exact: true }).click()
    await expect(dialogOf(page)).toHaveCount(0)
  } else {
    await checkSheet(page, words)
  }
  return words
}

/** A second computer, on the folder of `ws`, at its Identity page. */
async function secondComputer(ws: Workspace): Promise<Peer> {
  const peer = await launchPeer(ws, { env: ON })
  await openIdentity(peer.page)
  return peer
}

/** Every file under `dir` outside the folders in `skip`, as text. */
function filesUnder(dir: string, skip: readonly string[] = []): Array<{ file: string; text: string }> {
  const found: Array<{ file: string; text: string }> = []
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    if (skip.includes(file)) continue
    // Chromium leaves a socket and a lock link in the app data: only folders and plain files are read.
    const kind = lstatSync(file)
    if (kind.isDirectory()) found.push(...filesUnder(file, skip))
    else if (kind.isFile()) found.push({ file, text: readFileSync(file, 'latin1') })
  }
  return found
}

/** Lower-case letters and single spaces: how a run of the sheet's words would read in any text. */
const asWords = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z]+/g, ' ')} `

/** The first run of 4 neighbouring words of the sheet that `text` holds, or null. */
function fourNeighbours(text: string, words: readonly string[]): string | null {
  const flat = asWords(text)
  for (let i = 0; i + 4 <= words.length; i++) {
    const run = ` ${words.slice(i, i + 4).join(' ')} `
    if (flat.includes(run)) return run.trim()
  }
  return null
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

const centre = (ink: { top: number; bottom: number }): number => (ink.top + ink.bottom) / 2

/** The ink of a button's glyph (an icon button's svg), or of an icon that is the svg itself. */
async function glyphInk(page: Page, button: Locator): Promise<Ink> {
  const svg = (await button.evaluate((el) => el.tagName.toLowerCase())) === 'svg' ? button : button.locator('svg').first()
  const b = present(await svg.boundingBox())
  return present(await inkIn(page, { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 }))
}

/** The first capital or digit of `el`'s text. */
async function firstCapital(el: Locator): Promise<string> {
  return (/[A-Z0-9]/.exec(await el.innerText()) ?? ['H'])[0]
}

/** What a row's control stands against: the middle of its two lines, a capital's top on the label to a capital's foot on the description. */
async function twoLineCentre(page: Page, row: Locator): Promise<number> {
  const label = row.locator('.settings-item-label')
  const description = row.locator('.settings-item-description')
  const top = await textInk(page, label, await firstCapital(label))
  const foot = await textInk(page, description, await firstCapital(description))
  return (top.top + foot.bottom) / 2
}

function expectWithin(what: string, theme: string, dy: number): void {
  console.log(`${what}, ${theme}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

test.describe('settings identity', () => {
  test('1. without ALEPH_IDENTITY, Settings has no Identity entry', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_IDENTITY: '' } })
    try {
      await ws.page.keyboard.press('ControlOrMeta+,')
      await expect(ws.page.locator('.settings-pane')).toBeVisible()
      const rail = ws.page.locator('.settings-pane-nav .sidebar-item')
      await expect(rail.filter({ hasText: 'Appearance' })).toHaveCount(1)
      await expect(rail.filter({ hasText: 'Identity' })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('2. the set-up shows the 24 words, checks three of them, and lists this computer', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    const { page } = ws
    try {
      await openIdentity(page)
      await expect(page.locator('.settings-page-lead')).toHaveText(
        'Your identity is a key that signs what you publish and share, so others can tell it came from you. Aleph makes it on this computer, and no server holds a copy.',
      )
      await page.getByRole('button', { name: 'Set up identity', exact: true }).click()
      await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Your recovery sheet')
      const words = await sheetWords(page)
      expect(new Set(words).size).toBeGreaterThan(12)
      await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()

      // A wrong word names its number, and the dialog stays.
      const [first] = await askedPlaces(page)
      await dialogOf(page)
        .getByLabel(`Word ${present(first)}`, { exact: true })
        .fill('zzzz')
      for (const place of (await askedPlaces(page)).slice(1))
        await dialogOf(page)
          .getByLabel(`Word ${place}`, { exact: true })
          .fill(present(words[place - 1]))
      await dialogOf(page).getByRole('button', { name: 'Confirm', exact: true }).click()
      await expect(dialogOf(page).locator('.identity-error')).toHaveText(`Word ${present(first)} doesn’t match your sheet.`)
      await checkSheet(page, words)

      // Ready: the key in fours, the sheet checked, this computer alone in the list.
      await expect(keyOf(page)).toHaveText(/^[0-9a-f]{4}( [0-9a-f]{4}){3}$/)
      await expect(page.getByRole('button', { name: 'Check the sheet', exact: true })).toHaveCount(0)
      await expect(devicesOf(page)).toHaveCount(1)
      await expect(devicesOf(page).first()).toContainText('This computer')
      await expect(page.locator('.settings-group[aria-label="You"] .settings-group-note')).toHaveText(
        'Your key is on this computer alone. If you lose it, you’ll need your recovery sheet.',
      )
    } finally {
      await ws.close()
    }
  })

  test('3. the words reach no file in the workspace folder and no log line', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    const { page } = ws
    try {
      await openIdentity(page)
      const words = await setUp(page)
      await expect(devicesOf(page)).toHaveCount(1)
      // The record is written to the folder at the next tick: wait for it, so the scan reads what a peer would.
      await expect.poll(() => filesUnder(join(ws.dir, '.aleph', 'identity')).length, { timeout: WITHIN_A_TICK }).toBeGreaterThan(0)
      await page.waitForTimeout(6_000)

      const userData = join(ws.dir, 'userdata')
      const folder = filesUnder(ws.dir, [userData])
      expect(folder.length).toBeGreaterThan(1)
      for (const { file, text } of folder) expect(fourNeighbours(text, words), `${file} holds 4 neighbouring words of the sheet`).toBeNull()
      // The app's own data too: what the key store seals is no plain text.
      for (const { file, text } of filesUnder(userData)) expect(fourNeighbours(text, words), `${file} holds 4 neighbouring words of the sheet`).toBeNull()
      expect(ws.lines.length, 'the main process printed something to read').toBeGreaterThan(0)
      for (const line of ws.lines) expect(fourNeighbours(line, words), `a log line holds 4 neighbouring words of the sheet`).toBeNull()
    } finally {
      await ws.close()
    }
  })

  test('4. a second computer asks, shows four words, and is approved by them', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    let peer: Peer | undefined
    try {
      await openIdentity(ws.page)
      await setUp(ws.page)

      peer = await secondComputer(ws)
      const asking = peer.page
      await expect(asking.getByText(/^This workspace already has an identity, made on .+\.$/)).toBeVisible({ timeout: WITHIN_A_TICK })
      await expect(asking.getByRole('button', { name: 'Use a recovery sheet', exact: true })).toBeVisible()
      await expect(asking.getByRole('button', { name: 'Start a new identity', exact: true })).toBeVisible()
      await asking.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click()
      await expect(asking.getByText('Waiting for approval. On a computer that holds your key, open Settings › Identity and type these words.')).toBeVisible()
      const shown = (await asking.locator('.identity-words').innerText()).trim().split(/\s+/)
      expect(shown).toHaveLength(4)
      for (const word of shown) expect(word).toMatch(/^[a-z]+$/)
      await expect(asking.getByRole('button', { name: 'Cancel request', exact: true })).toBeVisible()

      // The first computer shows the request within a tick.
      const approve = ws.page.getByRole('button', { name: 'Approve…', exact: true })
      await expect(approve).toBeVisible({ timeout: WITHIN_A_TICK })
      await expect(devicesOf(ws.page)).toHaveCount(2)
      await approve.click()
      await expect(dialogOf(ws.page).locator('.confirm-title')).toHaveText(/^Approve .+\?$/)
      const words = dialogOf(ws.page).getByLabel('Words on the other computer', { exact: true })
      await words.fill('zoo zoo zoo zoo')
      await dialogOf(ws.page).getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(dialogOf(ws.page).locator('.identity-error')).toHaveText('Those aren’t the words on that computer. 4 tries left.')
      await words.fill(shown.join(' '))
      await dialogOf(ws.page).getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(dialogOf(ws.page)).toHaveCount(0)

      // Both list two devices, and the one that asked holds no key.
      await expect(devicesOf(ws.page)).toHaveCount(2)
      await expect(ws.page.getByRole('button', { name: /^Remove / })).toHaveCount(1)
      await expect(devicesOf(asking)).toHaveCount(2, { timeout: WITHIN_A_TICK })
      await expect(keyOf(asking)).toHaveText(await keyOf(ws.page).innerText())
      await expect(asking.getByRole('button', { name: 'Keep my key here too', exact: true })).toBeVisible()
      await expect(asking.getByRole('button', { name: /^Remove / })).toHaveCount(0)
      await expect(asking.getByRole('button', { name: /^Approve/ })).toHaveCount(0)
    } finally {
      await peer?.close()
      await ws.close()
    }
  })

  test('5. a computer removed from the devices is told within a tick', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    let peer: Peer | undefined
    try {
      await openIdentity(ws.page)
      await setUp(ws.page)
      peer = await secondComputer(ws)
      const asking = peer.page
      await asking.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click({ timeout: WITHIN_A_TICK })
      const shown = (await asking.locator('.identity-words').innerText()).trim().split(/\s+/)
      await ws.page.getByRole('button', { name: 'Approve…', exact: true }).click({ timeout: WITHIN_A_TICK })
      await dialogOf(ws.page).getByLabel('Words on the other computer', { exact: true }).fill(shown.join(' '))
      await dialogOf(ws.page).getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(dialogOf(ws.page)).toHaveCount(0)
      await expect(devicesOf(asking)).toHaveCount(2, { timeout: WITHIN_A_TICK })

      await ws.page.getByRole('button', { name: /^Remove / }).click()
      await expect(dialogOf(ws.page).locator('.confirm-title')).toHaveText(/^Remove .+\?$/)
      await expect(dialogOf(ws.page).locator('.confirm-body')).toHaveText(
        'It can no longer publish or share as you, and what it signs is refused. To bring it back later, approve it again.',
      )
      await dialogOf(ws.page).getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(devicesOf(ws.page)).toHaveCount(1)

      await expect(
        asking.getByText(
          'This computer was removed from your devices. It can no longer publish or share as you. To bring it back, ask again and approve it from a computer that holds your key.',
        ),
      ).toBeVisible({ timeout: WITHIN_A_TICK })
      await expect(asking.getByRole('button', { name: 'Ask again', exact: true })).toBeVisible()
    } finally {
      await peer?.close()
      await ws.close()
    }
  })

  test('6. a third computer brings the identity back from the 24 words', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    let peer: Peer | undefined
    try {
      await openIdentity(ws.page)
      const words = await setUp(ws.page)
      const key = await keyOf(ws.page).innerText()

      peer = await secondComputer(ws)
      const typing = peer.page
      await typing.getByRole('button', { name: 'Use a recovery sheet', exact: true }).click({ timeout: WITHIN_A_TICK })
      const field = dialogOf(typing).locator('textarea')
      const bring = dialogOf(typing).getByRole('button', { name: 'Bring back my identity', exact: true })
      // The sheet as it is copied from paper: a numbered list, one word to a line.
      const numbered = (list: readonly string[]) => list.map((word, i) => `${i + 1}. ${word}`).join('\n')
      await field.fill(numbered(words.slice(0, 5)))
      await expect(dialogOf(typing).locator('.identity-count')).toHaveText('5 of 24 words')
      await expect(bring).toBeDisabled()
      const misspelt = words.map((word, i) => (i === 2 ? 'abandn' : word))
      await field.fill(numbered(misspelt))
      await expect(dialogOf(typing).locator('.identity-count')).toHaveText('24 of 24 words')
      await bring.click()
      await expect(dialogOf(typing).locator('.identity-error')).toHaveText('Word 3, “abandn”, isn’t one of the sheet’s words.')
      await field.fill(numbered(words))
      await bring.click()
      await expect(dialogOf(typing)).toHaveCount(0)

      await expect(keyOf(typing)).toHaveText(key)
      await expect(typing.getByRole('button', { name: 'Check the sheet', exact: true })).toHaveCount(0)
      await expect(devicesOf(typing)).toHaveCount(2, { timeout: WITHIN_A_TICK })
      await expect(devicesOf(typing).filter({ hasText: 'This computer' })).toHaveCount(1)
      // It holds the key, so it can remove the first computer's row but not its own.
      await expect(typing.getByRole('button', { name: /^Remove / })).toHaveCount(1)
      await expect(devicesOf(ws.page)).toHaveCount(2, { timeout: WITHIN_A_TICK })
    } finally {
      await peer?.close()
      await ws.close()
    }
  })

  test('7. with a passphrase store, the key is locked after a relaunch and a passphrase opens it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: PASSPHRASE_STORE })
    try {
      await openIdentity(ws.page)
      const words = await setUp(ws.page, { passphrase: PASSPHRASE })
      await expect(devicesOf(ws.page)).toHaveCount(1)
      const record = JSON.parse(readFileSync(join(ws.dir, 'userdata', 'identity', 'keystore.json'), 'utf8')) as { kind?: string }
      expect(record.kind).toBe('passphrase')

      const page = await ws.relaunch()
      await openIdentity(page)
      // The page shows the devices at once; the action asks for the passphrase first.
      await expect(devicesOf(page)).toHaveCount(1)
      await page.getByRole('button', { name: 'Show the sheet', exact: true }).click()
      await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Unlock your key')
      await dialogOf(page).getByLabel('Passphrase', { exact: true }).fill('not the passphrase')
      await dialogOf(page).getByRole('button', { name: 'Unlock', exact: true }).click()
      await expect(dialogOf(page).locator('.identity-error')).toHaveText('That isn’t the passphrase.')
      await dialogOf(page).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
      await dialogOf(page).getByRole('button', { name: 'Unlock', exact: true }).click()

      // Unlocked, the action that asked goes on: the sheet, the same words.
      await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Your recovery sheet')
      expect(await sheetWords(page)).toEqual(words)
      await dialogOf(page).getByRole('button', { name: 'Done', exact: true }).click()
      await expect(dialogOf(page)).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('8. the marks beside text on the page sit on the text, both themes', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    let peer: Peer | undefined
    try {
      const { page } = ws
      await openIdentity(page)
      await setUp(page, { later: true })

      // The warning icon beside the unchecked sheet's label.
      const sheetRow = page.locator('.settings-item.is-warning')
      await expect(sheetRow).toHaveCount(1)
      const label = sheetRow.locator('.settings-item-label')
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const icon = await glyphInk(page, sheetRow.locator('.settings-item-warning-icon'))
        const cap = await firstCapital(label)
        expectWithin(`the warning icon against the label's "${cap}"`, theme, centre(icon) - centre(await textInk(page, label, cap)))
      }

      // The word numbers in the sheet's grid, against a tall letter of their word.
      await sheetRow.getByRole('button', { name: 'Check the sheet', exact: true }).click()
      const words = await sheetWords(page)
      const grid = dialogOf(page).locator('.recovery-sheet-word')
      for (const theme of THEMES) {
        await setTheme(page, theme)
        let measured = 0
        for (const [i, word] of words.entries()) {
          const tall = /[bdfhkl]/.exec(word)?.[0]
          if (tall === undefined) continue
          const cell = grid.nth(i)
          const number = await textInk(page, cell.locator('.recovery-sheet-number'), String(i + 1))
          const letter = await textInk(page, cell.locator('.recovery-sheet-text'), tall)
          expectWithin(`the number ${i + 1} against the "${tall}" of "${word}"`, theme, centre(number) - centre(letter))
          measured += 1
        }
        expect(measured, `words with a tall letter, ${theme}`).toBeGreaterThanOrEqual(8)
      }
      await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
      await checkSheet(page, words)

      // A request's Approve button in its row, and then the Remove button of the approved computer.
      peer = await secondComputer(ws)
      await peer.page.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click({ timeout: WITHIN_A_TICK })
      const shown = (await peer.page.locator('.identity-words').innerText()).trim().split(/\s+/)
      const approve = page.getByRole('button', { name: 'Approve…', exact: true })
      await expect(approve).toBeVisible({ timeout: WITHIN_A_TICK })
      const requestRow = page.locator('.settings-item', { has: approve })
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const box = present(await approve.boundingBox())
        expectWithin('the Approve button against its row', theme, box.y + box.height / 2 - (await twoLineCentre(page, requestRow)))
      }
      await approve.click()
      await dialogOf(page).getByLabel('Words on the other computer', { exact: true }).fill(shown.join(' '))
      await dialogOf(page).getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(dialogOf(page)).toHaveCount(0)

      const remove = page.getByRole('button', { name: /^Remove / })
      await expect(remove).toBeVisible()
      const deviceRow = page.locator('.settings-item', { has: remove })
      for (const theme of THEMES) {
        await setTheme(page, theme)
        expectWithin('the Remove glyph against its row', theme, centre(await glyphInk(page, remove)) - (await twoLineCentre(page, deviceRow)))
      }
    } finally {
      await peer?.close()
      await ws.close()
    }
  })

  test('9. Print puts the title, the date and the 24 words on paper, and nothing else', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    try {
      const { page } = ws
      await openIdentity(page)
      await page.getByRole('button', { name: 'Set up identity', exact: true }).click()
      const words = await sheetWords(page)

      // The system's print dialog can't be driven: the window's `print` prints to a PDF kept in memory instead,
      // with what the button's handler asks for (`printPage` in `export-files.ts`), so the page printed is the app's own.
      await ws.app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]
        if (window === undefined) throw new Error('no window')
        const contents = window.webContents
        const g = globalThis as { printedPdf?: string }
        delete g.printedPdf
        contents.print = (options, done) => {
          void contents.printToPDF({ preferCSSPageSize: true, printBackground: options?.printBackground ?? false }).then((pdf) => {
            g.printedPdf = pdf.toString('base64')
            done?.(true, '')
          })
        }
      })
      await dialogOf(page).getByRole('button', { name: 'Print', exact: true }).click()
      await expect.poll(() => ws.app.evaluate(() => (globalThis as { printedPdf?: string }).printedPdf ?? ''), { timeout: 15_000 }).not.toBe('')
      const base64 = await ws.app.evaluate(() => (globalThis as { printedPdf?: string }).printedPdf ?? '')

      const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(base64, 'base64')), useSystemFonts: true }).promise
      expect(doc.numPages).toBe(1)
      const content = await (await doc.getPage(1)).getTextContent()
      const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
      const now = new Date()
      const date = `Printed on ${String(DAY_NAMES[now.getDay()])}, ${now.getDate()} ${String(MONTH_NAMES[now.getMonth()])} ${now.getFullYear()}`
      expect(text).toContain('Aleph recovery sheet')
      expect(text).toContain(date)

      // What is left once the title line, the date and the numbers are taken out is the 24 words, no more.
      const left = text
        .replace('Aleph recovery sheet', ' ')
        .replace(date, ' ')
        .split(/\s+/)
        .filter((token) => token !== '' && !/^\d+$/.test(token))
      expect([...left].sort()).toEqual([...words].sort())
      expect(text, 'the Print button is not on paper').not.toMatch(/\bPrint\b/)
      for (const other of ['Settings', 'Identity', 'Appearance', 'Continue', 'These 24 words', 'Your recovery sheet'])
        expect(text, `the page's own "${other}" is not on paper`).not.toContain(other)
    } finally {
      await ws.close()
    }
  })

  test('10. a computer whose keys can’t be read comes back from the sheet, and lists its earlier key with a Remove that asks first', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: ON })
    try {
      await openIdentity(ws.page)
      const words = await setUp(ws.page)
      // A damaged sealed file stands for a reset key store or another computer's data: either way this key won't open.
      const page = await ws.relaunch(async () => {
        writeFileSync(join(ws.dir, 'userdata', 'identity', 'device.sealed'), '{}')
      })
      await openIdentity(page)
      await expect(page.getByText('Aleph can’t read the keys on this computer. Your recovery sheet brings them back.')).toBeVisible()
      await page.getByRole('button', { name: 'Use a recovery sheet', exact: true }).click()
      await dialogOf(page).locator('textarea').fill(words.join(' '))
      await dialogOf(page).getByRole('button', { name: 'Bring back my identity', exact: true }).click()
      await expect(dialogOf(page)).toHaveCount(0)

      await expect(devicesOf(page)).toHaveCount(2)
      await expect(devicesOf(page).filter({ hasText: 'This computer’s key before its recovery, or the computer its data was copied from · ' })).toHaveCount(1)
      await page.getByRole('button', { name: /^Remove / }).click()
      await expect(dialogOf(page).locator('.confirm-body')).toHaveText(
        'This is the key this computer used before its recovery, or the key of the computer its data was copied from. A computer still using it will stop publishing and sharing as you, and what it signs is refused. To bring that computer back later, approve it again.',
      )
      await dialogOf(page).getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(devicesOf(page)).toHaveCount(1)
    } finally {
      await ws.close()
    }
  })
})
