// The publishing set-up's other ways (docs/plans/n4-publish.md, step 12): an
// instance that gives handles only to listed keys shows the whole key with
// Copy key, and Try again reaches the handle once the key is listed; a
// handle another person holds is taken; a handle that doesn't fit the pattern
// and an address that is no instance each read their line; and a second
// computer of the same person, approved as N1's spec approves one, opens
// straight on the dialog with the handle shown. The `@` and `@domain` around
// the Handle field, and Copy key beside the key, are held within 0.75 px of
// the text they sit beside in both themes, read from the pixels.
//
// Then what Settings › Identity holds once something is published (step 14):
// a name typed there reaches the page's line, a name with an `@` shows its
// rule, "Published nodes" follows an edit and a delete, a delete says in a
// toast that the node is still published, "Unpublish…" takes it down from its
// row, and a mark taken out of the file while the app is closed is written
// again by "Keep published".

import { expect, test, type Locator, type Page } from '@playwright/test'
import { once } from 'node:events'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { REQUEST_WORD_COUNT, present } from '@aleph/shared'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { centreBelow, inkIn, textInk, type Ink } from './ink.js'
import {
  BOOKS,
  LIST,
  READING_LIST,
  WITHIN,
  addressOf,
  bodyOf,
  buttonOf,
  choose,
  chooseEveryone,
  claimHandle,
  confirmInstance,
  dialogOf,
  envFor,
  flowToEveryone,
  openShare,
  pageStatus,
  personOf,
  publishList,
  refusalOf,
  setUpIdentity,
  showRow,
  titleOf,
  toNotebook,
  toastOf,
  typeAtEnd,
} from './publishing.js'
import { launchPeer, launchWith, workspaceText, type Workspace } from './workspace.js'

let instance: ScratchInstance

test.beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
})

test.beforeEach(async () => {
  await instance.restart({ registration: 'open', wipe: true })
})

test.afterAll(async () => {
  await instance.stop()
})

const THEMES = ['light', 'dark'] as const
/** The page follows the identity folder every 5 seconds, and a change reaches the other computer within one more. */
const WITHIN_A_TICK = 10_000

/** From Share… on a computer with no identity to the handle step: N1's set-up, the sheet's check, the instance. */
async function toHandle(ws: Workspace): Promise<void> {
  await toNotebook(ws.page)
  await choose(ws.page, 'Share…')
  await setUpIdentity(ws.page)
  await confirmInstance(ws.page, instance.domain)
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

function expectWithin(what: string, theme: string, dy: number): void {
  console.log(`${what}, ${theme}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

/** The ink of what a field holds: inside its border and its corners, so the box draws none of it. */
async function fieldInk(page: Page, field: Locator): Promise<Ink> {
  const b = present(await field.boundingBox())
  return present(await inkIn(page, { x: b.x + 4, y: b.y + 3, width: b.width - 8, height: b.height - 6 }))
}

/** The `@` before the Handle field and the one starting `@domain` after it, against `@` typed in the field. */
async function holdHandleAffixes(page: Page): Promise<void> {
  const field = dialogOf(page).getByLabel('Handle', { exact: true })
  await field.fill('@@@')
  // Out of the field, so no caret draws in it.
  await page.keyboard.press('Tab')
  const affixes = dialogOf(page).locator('.publish-handle-affix')
  for (const theme of THEMES) {
    await setTheme(page, theme)
    const typed = await fieldInk(page, field)
    expectWithin('the @ before the Handle field', theme, centreBelow(await textInk(page, affixes.first(), '@'), typed))
    expectWithin('the @domain after the Handle field', theme, centreBelow(await textInk(page, affixes.last(), '@'), typed))
  }
  await setTheme(page, 'light')
}

/** Copy key against the key's first line: a capital of its label against a digit of the line. */
async function holdCopyKey(page: Page, key: string): Promise<void> {
  const digit = present(/[0-9]/.exec(key.slice(0, 16))?.[0])
  const keyText = dialogOf(page).locator('.publish-key-text')
  const button = buttonOf(page, 'Copy key')
  for (const theme of THEMES) {
    await setTheme(page, theme)
    expectWithin('Copy key beside the key', theme, centreBelow(await textInk(page, button, 'C'), await textInk(page, keyText, digit)))
  }
  await setTheme(page, 'light')
}

/** Opens Settings on its Identity page. */
async function openIdentity(page: Page): Promise<void> {
  if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
}

/** The second computer asks to join, and shows its five words. */
async function asks(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click({ timeout: WITHIN_A_TICK })
  await expect(page.locator('.identity-words')).toBeVisible()
  const shown = (await page.locator('.identity-words').innerText()).trim().split(/\s+/)
  expect(shown).toHaveLength(REQUEST_WORD_COUNT)
  return shown
}

/** The computer that holds the key approves another by its five words, from Settings › Identity. */
async function approveByWords(holder: Page, words: readonly string[]): Promise<void> {
  await openIdentity(holder)
  await holder.getByRole('button', { name: 'Approve a computer…', exact: true }).click()
  await expect(titleOf(holder)).toHaveText('Approve a computer')
  await dialogOf(holder).getByLabel('Words on the other computer', { exact: true }).fill(words.join(' '))
  await buttonOf(holder, 'Approve').click()
  await expect(dialogOf(holder)).toHaveCount(0)
}

async function closeSettings(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

/** The "Public nodes" group of Settings › Identity, and the row of the list in it. */
const publishedGroup = (page: Page): Locator => page.getByRole('region', { name: 'Public nodes', exact: true })
const listRow = (page: Page): Locator => publishedGroup(page).locator('.settings-item', { hasText: 'Reading list' })
const stateLine = (page: Page): Locator => listRow(page).locator('.settings-item-description')

/** The page's words, its tags taken out. */
async function pageText(of: string = LIST): Promise<string> {
  const html = await (await fetch(addressOf(instance, of))).text()
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Takes the mark's line out of the workspace's files, as an edit made outside Aleph does. */
function unmark(dir: string): void {
  let taken = 0
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.org') || name.startsWith('userdata')) continue
    const file = join(dir, name)
    const text = readFileSync(file, 'utf8')
    const without = text.replace(/^:PUBLISHED: .*\n/m, '')
    if (without === text) continue
    taken += 1
    writeFileSync(file, without, 'utf8')
  }
  expect(taken).toBe(1)
}

/** Where the first line of an element's own words starts. */
const wordsLeft = (words: Locator): Promise<number> =>
  words.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getClientRects()[0]?.left ?? NaN
  })

test.describe('the publishing set-up', () => {
  test.setTimeout(180_000)

  test('1. an instance for listed keys shows the whole key with Copy key, and Try again reaches the handle once it is listed', async () => {
    await instance.restart({ registration: 'listed', wipe: true })
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await toHandle(ws)
      await holdHandleAffixes(page)
      await claimHandle(page)
      await expect(titleOf(page)).toHaveText(`${instance.domain} needs to add you first`, { timeout: WITHIN })
      await expect(bodyOf(page)).toContainText(
        `${instance.domain} gives handles only to people its operator has added. Send the operator your key, then try again.`,
      )
      const person = await personOf(page)
      await expect(dialogOf(page).locator('.publish-key-text')).toHaveText(present(person.match(/.{4}/g)).join(' '))
      await holdCopyKey(page, person)
      await buttonOf(page, 'Copy key').click()
      await expect(dialogOf(page).getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
      await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(person)
      await expect(buttonOf(page, 'Copy key')).toBeVisible({ timeout: 4_000 })

      await instance.restart({ registration: 'listed', keys: [person] })
      await buttonOf(page, 'Try again').click()
      await expect(titleOf(page)).toHaveText('What’s your handle?')
      await expect(dialogOf(page).getByLabel('Handle', { exact: true })).toHaveValue('ana')
      await buttonOf(page, 'Claim handle').click()
      await expect(titleOf(page)).toHaveText('Share Reading list', { timeout: WITHIN })
    } finally {
      await ws.close()
    }
  })

  test('2. a handle another person holds on the instance reads as taken', async () => {
    const first = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await flowToEveryone(first, instance)
    } finally {
      await first.close()
    }
    const second = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await toHandle(second)
      await claimHandle(second.page, 'ana', 'Bruno Sousa')
      await expect(refusalOf(second.page)).toHaveText(`@ana is taken on ${instance.domain}. Try another handle.`, { timeout: WITHIN })
      await expect(titleOf(second.page)).toHaveText('What’s your handle?')
    } finally {
      await second.close()
    }
  })

  test('3. a handle of two characters reads the pattern’s line when the field is left, and claims nothing', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    const rule = 'Use lowercase letters, digits and hyphens, 3 to 32 characters, with a letter or digit first and last and no two hyphens in a row.'
    try {
      await toHandle(ws)
      await dialogOf(page).getByLabel('Handle', { exact: true }).fill('an')
      await expect(refusalOf(page)).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(refusalOf(page)).toHaveText(rule)
      await buttonOf(page, 'Claim handle').click()
      await expect(refusalOf(page)).toHaveText(rule)
      await expect(titleOf(page)).toHaveText('What’s your handle?')
      expect((await fetch(`${instance.origin}/v1/handles/an`)).status).not.toBe(200)
    } finally {
      await ws.close()
    }
  })

  test('4. a typed address that is no instance reads its line under the field', async () => {
    // A server that answers every request with 404, as a web host with no instance does.
    const host: Server = createServer((_, res) => {
      res.statusCode = 404
      res.end()
    })
    host.listen(0, '127.0.0.1')
    await once(host, 'listening')
    const other = `localhost:${String((host.address() as AddressInfo).port)}`
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await toNotebook(page)
      await choose(page, 'Share…')
      await setUpIdentity(page)
      await expect(titleOf(page)).toHaveText('Where do you want your handle?', { timeout: WITHIN })
      await dialogOf(page).getByLabel('Instance', { exact: true }).fill(other)
      await buttonOf(page, 'Continue').click()
      await expect(refusalOf(page)).toHaveText(`${other} didn’t answer as an Aleph instance. Check the address.`, { timeout: WITHIN })
      await expect(titleOf(page)).toHaveText('Where do you want your handle?')
    } finally {
      await ws.close()
      host.close()
      await once(host, 'close')
    }
  })

  test('5. a second computer of the same person, once approved, opens Share… straight on its window with the handle shown', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await flowToEveryone(ws, instance)
      await buttonOf(ws.page, 'Cancel').click()
      await expect(dialogOf(ws.page)).toHaveCount(0)

      const peer = await launchPeer(ws, { env: envFor(instance) })
      try {
        await openIdentity(peer.page)
        await approveByWords(ws.page, await asks(peer.page))
        await expect
          .poll(async () => ((await peer.page.evaluate(() => window.aleph.identityState())) as { status: string }).status, { timeout: WITHIN_A_TICK })
          .toBe('ready')
        await closeSettings(peer.page)
        await toNotebook(peer.page)
        await openShare(peer.page)
        await chooseEveryone(peer.page)
        await expect(bodyOf(peer.page)).toContainText(`Signed by this computer as Ana Lima (@ana@${instance.domain}).`, { timeout: WITHIN })
      } finally {
        await peer.close()
      }
    } finally {
      await ws.close()
    }
  })

  test('6. a name typed in Settings reaches the page’s line once the field is left, and a name with an @ reads the rule and changes nothing', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await openIdentity(page)
      const field = page.getByRole('textbox', { name: 'Your name', exact: true })
      await expect(field).toHaveValue('Ana Lima')
      await field.fill('Ana Ferreira')
      expect(await pageText()).toContain(`Published by Ana Lima (@ana@${instance.domain})`)
      await page.keyboard.press('Tab')
      await expect.poll(() => pageText(), { timeout: WITHIN }).toContain(`Published by Ana Ferreira (@ana@${instance.domain})`)

      await field.fill('Ana@Ferreira')
      await page.keyboard.press('Tab')
      await expect(page.locator('.settings-pane .publish-refusal')).toHaveText('A name is 1 to 64 characters, with no @ and no line breaks.')
      expect(await pageText()).toContain(`Published by Ana Ferreira (@ana@${instance.domain})`)

      // Copy key in "You" copies the whole key, stands level with it, and leaves it where it was as it reads "Copied".
      const key = page.locator('.identity-key')
      const copy = page.locator('.identity-copy-key')
      await key.scrollIntoViewIfNeeded()
      const digit = present(/[0-9]/.exec(await key.innerText())?.[0])
      for (const theme of THEMES) {
        await setTheme(page, theme)
        expectWithin('Copy key beside the key in Settings', theme, centreBelow(await textInk(page, copy, 'C'), await textInk(page, key, digit)))
      }
      const at = present(await key.boundingBox()).x
      await copy.click()
      await expect(copy).toHaveText('Copied')
      expect(present(await key.boundingBox()).x).toBe(at)
      await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(await personOf(page))
    } finally {
      await ws.close()
    }
  })

  test('7. Public nodes lists the node, then says readers are behind after an edit, and its title opens it', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await openIdentity(page)
      // The handle and the instance are facts, so About holds them (backlog #2299).
      await expect(page.getByRole('region', { name: 'Sharing', exact: true })).toHaveCount(0)
      await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'About' }).click()
      const account = page.getByRole('region', { name: 'Sharing', exact: true })
      await expect(account).toContainText(`@ana@${instance.domain}`)
      await expect(account).toContainText(instance.domain)
      await openIdentity(page)
      await expect(stateLine(page)).toHaveText('Everyone can view')
      // The title is in the type of every row's label.
      const typeOf = (words: Locator): Promise<string> => words.evaluate((el) => `${getComputedStyle(el).fontSize} ${getComputedStyle(el).lineHeight}`)
      expect(await typeOf(listRow(page).locator('.publish-node-title'))).toBe(await typeOf(page.locator('.settings-item-label', { hasText: 'Your key' })))
      const title = listRow(page).getByRole('button', { name: 'Reading list', exact: true })
      expect(Math.abs((await wordsLeft(title)) - (await wordsLeft(stateLine(page))))).toBeLessThanOrEqual(0.75)

      await closeSettings(page)
      await showRow(page, present(BOOKS[3]), [LIST])
      await typeAtEnd(page, present(BOOKS[3]), ' revisited')
      await openIdentity(page)
      await expect(stateLine(page)).toHaveText('Everyone can view. Readers don’t have your latest changes yet.', { timeout: WITHIN })

      await title.click()
      await expect(page.locator('.settings-pane')).toHaveCount(0)
      await expect(page.locator('.hoist-title')).toContainText('Reading list')
    } finally {
      await ws.close()
    }
  })

  test('8. a public node deleted says it is still public, stays readable, is listed as in the Trash, and Stop sharing… there takes it down', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await choose(page, 'Delete block')
      await expect(toastOf(page)).toContainText('“Reading list” is still public', { timeout: WITHIN })
      await expect(toastOf(page).getByRole('button', { name: 'Stop sharing…', exact: true })).toBeVisible()
      expect(await pageStatus(instance, LIST)).toBe(200)

      await openIdentity(page)
      await expect(stateLine(page)).toHaveText('In the Trash, and still public')
      await expect(listRow(page).getByRole('button', { name: 'Reading list', exact: true })).toHaveCount(0)
      await listRow(page).getByRole('button', { name: 'Stop sharing…', exact: true }).click()
      await expect(titleOf(page)).toHaveText('Stop sharing “Reading list” with everyone?', { timeout: WITHIN })
      await expect(buttonOf(page, 'Stop sharing')).toBeEnabled({ timeout: WITHIN })
      await buttonOf(page, 'Stop sharing').click()
      await expect(toastOf(page)).toContainText('“Reading list” is no longer public', { timeout: WITHIN })
      await expect(publishedGroup(page)).toHaveCount(0)
      expect(await pageStatus(instance, LIST)).toBe(410)
    } finally {
      await ws.close()
    }
  })

  test('9. a mark taken out of the file while the app is closed is listed with Keep public, which writes it again', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await publishList(ws, instance)
      await expect.poll(() => workspaceText(ws.dir)).toContain(':PUBLISHED:')
      const page = await ws.relaunch(async () => {
        unmark(ws.dir)
      })
      await openIdentity(page)
      await expect(stateLine(page)).toHaveText('Still public. Its mark is gone from your notes.', { timeout: WITHIN })
      expect(await pageStatus(instance, LIST)).toBe(200)
      await listRow(page).getByRole('button', { name: 'Keep public', exact: true }).click()
      await expect.poll(() => workspaceText(ws.dir)).toContain(`:PUBLISHED: ${instance.domain}`)
      await expect(stateLine(page)).toHaveText('Everyone can view', { timeout: WITHIN })
      await expect(listRow(page).getByRole('button', { name: 'Keep public', exact: true })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })
})
