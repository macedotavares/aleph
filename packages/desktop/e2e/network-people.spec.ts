// Sharing a node with a person (docs/plans/network-1-people.md, steps 1a.3, 1a.5 and 1a.6), end to end in two copies
// of the app: Ana names Bea by her handle, which leaves an invitation in Bea's inbox at the instance; Bea's Aleph reads
// it when she opens Network, she accepts it, and both write in the same rows; with Network closed, her Aleph's wait at
// her instance shows it within seconds (docs/formats/instance-api.md, Waiting for a change); and Cai, with nothing set up, joins by an
// invitation link with a name alone, then takes his handle with his first Share…; a computer Bea approves after the
// share shows the request and opens the node (docs/plans/network-1-people.md, section 10, backlog #2262); and Network says when a person's own
// instance can't be reached to read what was shared with them. Each test starts an instance that gives handles, keeps the inboxes and runs the
// relay, and its copies (`network-support.ts`), and stops them after. Then what Bea keeps and is told once a node shared by
// handle ends for her (docs/plans/kept-copy.md, backlog #2345): a copy of her own where she placed it or wrote in it, a notice
// held until she answers, also one for an ending while her Aleph was quit, and nothing where she only opened it; and a node
// shared with her again arrives as a new share beside the copy (backlog #2346), which waits for her word where she was taken
// out and shared with again while her Aleph was quit (docs/plans/accepted-stay.md, backlog #2399). Every name is invented.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present, type HandleAnswer } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { NOT_ACCEPTED_YET } from '../src/lib/sharing-words.js'
import {
  NARROW,
  WITHIN_A_TICK,
  approveByWords,
  asks,
  buttonOf,
  countOf,
  dialogOf,
  firstShare,
  group,
  member,
  openIdentity,
  squeezedRows,
  widen,
  withStand,
  type Stand,
} from './network-support.js'
import {
  ANA,
  ANA_TREE,
  BEA,
  BEA_TREE,
  CALL,
  CAMPING,
  FERRY,
  MAIN,
  PASSPHRASE,
  SHARED_ROWS,
  TRIP,
  bound,
  checkSheet,
  closeShare,
  fillJoin,
  joined,
  keepClipboard,
  makeIdentity,
  rowText,
  setTheme,
  shareTrip,
  sharingEnv,
  showTrip,
  toastLayout,
  tripRow,
  typeAt,
} from './shared-node-support.js'
import { inkIn, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { gotoSection, launchPeer, workspaceText, type Peer, type Workspace } from './workspace.js'

/** Bea's own "Garden jobs", which her Notebook holds as it starts. */
const GARDEN = '7b000000-0000-4000-8000-000000000001'
/** The row of the trip plan Ana deletes. */
const CALL_TEXT = 'Call the harbour office'
const ENDED = 'Trip plan is no longer shared with you.'
const ENDED_WITH_COPY = `${ENDED} Your copy is now your own node.`

/**
 * Two copies of the app whose people hold handles on the instance, whose relay opens rooms only for keys that hold one
 * (`ALEPH_RELAY_OPEN=listed`): Ana shares "Trip plan" with Bea by hers, and Bea accepts it in Network, which leaves her
 * on the node's page with every row bound and no place of it in her outline.
 */
async function sharedByHandle({ open }: Stand): Promise<{ anas: Workspace; beas: Workspace }> {
  const anas = await open(ANA_TREE)
  const beas = await open(BEA_TREE)
  const [a, b] = [anas.page, beas.page]
  await makeIdentity(a)
  await makeIdentity(b)
  await gotoSection(b, 'Notebook')
  await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
  await closeShare(b)
  await showTrip(a)
  await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
  await shareWithBea(a)
  await gotoSection(b, 'Network')
  await group(b, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click({ timeout: 60_000 })
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
  await bound(b)
  await bound(a)
  return { anas, beas }
}

/**
 * The test's key store starts each run locked, where the Mac's Keychain opens itself, and nothing is read of sharing
 * until it opens. Unlocked by the bridge, so that no key and no press reaches the window, either of which would answer
 * a notice.
 */
async function unlock(page: Page): Promise<void> {
  const unlocked = await page.evaluate(
    (passphrase) => (Reflect.get(globalThis, 'aleph') as { identityUnlock(p: string): Promise<unknown> }).identityUnlock(passphrase),
    PASSPHRASE,
  )
  expect(unlocked).toMatchObject({ ok: true })
}

/** Dispatches a paste of `text` on `field`: true while nothing took it from the field. */
const pasteLeft = (field: Locator, text: string): Promise<boolean> =>
  field.evaluate((el, value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    return el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)

/** The files under `dir`, the index and the app's data among them, that hold any of `words`. */
const filesHolding = (dir: string, words: readonly string[]): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((name) => join(dir, name))
    .filter((path) => {
      if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) return false
      const text = readFileSync(path, 'latin1')
      return words.some((word) => text.includes(word))
    })

/** The words of a By me line stand level with its Share…, read from their capitals' pixels, in both themes. */
async function levelWithShare(page: Page, entry: Locator, line: Locator, capital: string): Promise<void> {
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const words = await textInk(page, line, capital)
    const button = await textInk(page, entry.getByRole('button', { name: 'Share…', exact: true }), 'S')
    const off = (words.top + words.bottom) / 2 - (button.top + button.bottom) / 2
    console.log(
      `[ink] ${theme}: By me's “${await line.innerText()}” ${off.toFixed(2)} px off Share…, heights ${(words.bottom - words.top).toFixed(2)} and ${(button.bottom - button.top).toFixed(2)}`,
    )
    expect(Math.abs(off), `the words level with Share…, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

/** The request count stands level with the sidebar's "Network", from pixels, and leaves its row as tall as the others, in both themes. */
async function countLevelWithName(page: Page): Promise<void> {
  const count = countOf(page)
  const item = page.locator('.sidebar-item', { has: count })
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const box = present(await count.boundingBox())
    // Inside the chip, where its own fill is the ground the digit is read against.
    const digit = present(await inkIn(page, { x: box.x + 2, y: box.y + 2, width: box.width - 4, height: box.height - 4 }))
    const name = await textInk(page, item, 'N')
    const off = (digit.top + digit.bottom) / 2 - (name.top + name.bottom) / 2
    console.log(`[ink] ${theme}: the count ${off.toFixed(2)} px off "Network"`)
    expect(Math.abs(off), `the count level with Network, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    const own = present(await item.boundingBox()).height
    const rows = await page.locator('.sidebar-item').evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height))
    console.log(`[row] ${theme}: Network’s row ${String(own)} px, the sidebar’s ${String(rows.length)} rows ${[...new Set(rows)].join(', ')} px`)
    expect(rows.length, 'the other rows are there to compare with').toBeGreaterThan(1)
    expect([...new Set(rows)], `every sidebar row as tall as Network’s, ${theme}`).toEqual([own])
  }
  await setTheme(page, 'light')
}

/** People… stands level with the line's words: its P against the A the line starts with, from pixels, in both themes. */
async function peopleStandsWithWords(page: Page): Promise<void> {
  const line = page.locator(`${MAIN} .shared-page-line`)
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const words = await textInk(page, line.locator('.network-about'), 'A')
    const people = await textInk(page, line.getByRole('button', { name: 'People…', exact: true }), 'P')
    const off = (words.top + words.bottom) / 2 - (people.top + people.bottom) / 2
    console.log(`[ink] ${theme}: People… ${off.toFixed(2)} px off its words`)
    expect(Math.abs(off), `People… level with its words, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

/**
 * A person's disc on `line`: centred on their words, name top to handle bottom, and its initial centred on it,
 * from pixels, in both themes.
 */
async function discSitsWithWords(page: Page, line: Locator): Promise<void> {
  const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const box = present(await line.locator('.person-disc').boundingBox())
    // A disc's fill is faint on the window's, so its edge is read at a low threshold.
    const disc = present(await inkIn(page, { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4 }, 6))
    const initial = present(await inkIn(page, { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 }))
    const words = present(await inkIn(page, present(await line.locator('.person-words').boundingBox())))
    const off = centre(disc) - centre(words)
    const inside = centre(initial) - centre(disc)
    console.log(`[ink] ${theme}: a person’s disc ${off.toFixed(2)} px off their words, the initial ${inside.toFixed(2)} px off the disc`)
    expect(Math.abs(off), `the disc level with the words, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    expect(Math.abs(inside), `the initial centred on the disc, ${theme}: ${inside.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

/** An offer's "First time…" stands level with the person's words, from pixels, in both themes. */
async function firstTimeSitsWithWords(page: Page, offer: Locator): Promise<void> {
  const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const words = present(await inkIn(page, present(await offer.locator('.person-words').boundingBox())))
    const meta = present(await inkIn(page, present(await offer.locator('.share-standing').boundingBox())))
    const off = centre(meta) - centre(words)
    console.log(`[ink] ${theme}: “First time…” ${off.toFixed(2)} px off the person’s words`)
    expect(Math.abs(off), `“First time…” level with the words, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

/** In Ana's open Share window, names Bea by her handle and presses Share, which closes it. */
async function shareWithBea(a: Page): Promise<void> {
  const field = dialogOf(a).getByLabel('Share with', { exact: true })
  await field.fill('@bea')
  await expect(a.locator('.share-offer')).toContainText(BEA)
  await field.press('Enter')
  await buttonOf(a, 'Share').click()
  await expect(a.getByText(`Shared with ${BEA}`)).toBeVisible({ timeout: 15_000 })
}

/** Bea takes her handle with a Share… of her own, and Ana shares "Trip plan" with her by it. Bea accepts nothing. */
async function sharedAndWaiting({ open }: Stand): Promise<{ anas: Workspace; beas: Workspace }> {
  const anas = await open(ANA_TREE)
  const beas = await open(BEA_TREE)
  const [a, b] = [anas.page, beas.page]
  await makeIdentity(a)
  await makeIdentity(b)
  await gotoSection(b, 'Notebook')
  await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
  await closeShare(b)
  await showTrip(a)
  await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
  await shareWithBea(a)
  return { anas, beas }
}

/** Ana opens the node's Share window from its row. */
async function openShareWindow(a: Page): Promise<void> {
  await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
  await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(a).locator('.confirm-title')).toHaveText('Share Trip plan')
}

/** Ana takes Bea out by the button on her line, which leaves the Share window open. */
async function removeBea(a: Page): Promise<void> {
  await openShareWindow(a)
  await member(a, BEA)
    .getByRole('button', { name: `Remove ${BEA}` })
    .click()
  await buttonOf(a, 'Remove').click()
  await expect(a.getByText(`Removed ${BEA} from Trip plan`)).toBeVisible({ timeout: 15_000 })
}

/** The row of the page that reads `text`, which in a copy is under an id of its own. */
const reading = (page: Page, text: string): Locator => page.locator(`${MAIN} .block-editor-input`).filter({ hasText: new RegExp(`^${text}$`) })

/** The page is Bea's copy, an ordinary node of hers: titled as the node was, with no line under its title, and `ferry` hers to type in. */
async function onTheCopy(page: Page, ferry: string): Promise<void> {
  await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 15_000 })
  await expect(page.locator(`${MAIN} .shared-page-line`)).toHaveCount(0)
  await expect(reading(page, ferry)).toHaveAttribute('contenteditable', 'true')
  expect(await reading(page, ferry).getAttribute('data-block-id')).not.toBe(FERRY)
}

/** From the node's title, Bea places it in her "Garden jobs" with Move to…. */
async function placeInGarden(b: Page): Promise<void> {
  await b.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
  await b.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
  await expect(b.locator('.picker-search')).toBeFocused()
  await b.keyboard.type('Garden')
  await expect(b.locator('.picker-item .suggestion-row-title')).toHaveText(['Garden jobs'])
  await b.keyboard.press('Enter')
  // The toast offers to show the place, so it holds until answered: sent away here, or a later notice waits behind it.
  const placed = b.locator('.toast', { hasText: 'Placed in Garden jobs' })
  await expect(placed).toBeVisible()
  await b.keyboard.press('Escape')
  await expect(placed).toHaveCount(0)
}

/** Bea's Notebook with "Garden jobs" unfolded: the rows under it that read "Trip plan". */
async function underGarden(b: Page): Promise<Locator> {
  await gotoSection(b, 'Notebook')
  const garden = b.locator(`${MAIN} .outline-item-row[data-row-block-id="${GARDEN}"]`).first()
  await garden.waitFor()
  const rows = b.locator(`${MAIN} .outline-item-row[data-parent-block-id="${GARDEN}"]`).filter({ hasText: 'Trip plan' })
  if ((await rows.count()) === 0) await garden.locator('.outline-item-toggle').first().click()
  return rows
}

/**
 * Bea placed the node in "Garden jobs" and was taken out, so she keeps a copy there, which `trashed` sends to the Trash.
 * Ana then shares the node with her again: it waits for her beside With me's other nodes, since she knows Ana now, and
 * its button opens the node's page, with its own ids, while the copy stays where she left it (backlog #2346).
 */
async function sharedAgain(stand: Stand, trashed: boolean): Promise<void> {
  const { anas, beas } = await sharedByHandle(stand)
  const [a, b] = [anas.page, beas.page]
  await placeInGarden(b)
  // Back on the Notebook's own page, so their window is on no page of the node as they are taken out.
  await b.locator(`${MAIN} .breadcrumb-bar .crumb`).first().click()
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveCount(0)
  await removeBea(a)
  const told = b.locator('.toast', { hasText: ENDED_WITH_COPY })
  await expect(told).toBeVisible({ timeout: 30_000 })
  await b.keyboard.press('Escape')
  await expect(told).toHaveCount(0)
  const copy = await underGarden(b)
  await expect(copy).toHaveCount(1)
  const copyId = present(await copy.getAttribute('data-row-block-id'))
  expect(copyId).not.toBe(TRIP)
  if (trashed) {
    await copy.locator('.block-editor-input').first().click({ button: 'right' })
    await b.locator('.block-context-menu').getByText('Delete block', { exact: true }).click()
    await expect(copy).toHaveCount(0)
  }

  await shareWithBea(a)
  await gotoSection(b, 'Network')
  const waiting = group(b, 'With me').locator('.network-request', { hasText: 'Trip plan' })
  await waiting.getByRole('button', { name: 'Open', exact: true }).click({ timeout: 60_000 })
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
  await bound(b)
  await expect(b.locator(`${MAIN} .shared-page-line`)).toContainText(`${ANA} · can edit`)

  if (trashed) {
    await gotoSection(b, 'Trash')
    await expect(b.locator(`${MAIN} .outline-item-row[data-row-block-id="${copyId}"]`)).toHaveCount(1)
    await expect(await underGarden(b)).toHaveCount(0)
  } else await expect(await underGarden(b)).toHaveAttribute('data-row-block-id', copyId)
}

test.describe('sharing with a person', () => {
  test.describe.configure({ timeout: 300_000 })

  test('Ana shares by handle, Bea accepts it in Network, and each reads what the other types', async () => {
    await withStand(async ({ open }) => {
      const anas = await open(ANA_TREE)
      const beas = await open(BEA_TREE)
      const [a, b] = [anas.page, beas.page]
      await makeIdentity(a)
      await makeIdentity(b)

      // Bea takes her handle with a Share… of her own, and shares nothing.
      await gotoSection(b, 'Notebook')
      await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
      await closeShare(b)
      // Network is the fifth in her sidebar, and on ⌘5 (backlog #2184).
      await b.keyboard.press('ControlOrMeta+5')
      await expect(group(b, 'With me')).toContainText('Nodes people share with you show here.')
      await expect(group(b, 'By me')).toContainText('Nodes you share show here.')
      await expect(countOf(b)).toHaveCount(0)
      // Her sidebar is hidden, so only its button can say that something came.
      await gotoSection(b, 'Notebook')
      await b.getByRole('button', { name: 'Hide sidebar' }).click()

      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      const field = dialogOf(a).getByLabel('Share with', { exact: true })
      // Typed, Bea shows under the field; Enter puts her in the list; and nothing leaves before the one Share.
      await expect(buttonOf(a, 'Done')).toBeEnabled()
      await field.fill('@bea')
      const offer = a.locator('.share-offer')
      await expect(offer).toContainText(BEA)
      await expect(offer).toContainText('First time sharing with them')
      await firstTimeSitsWithWords(a, offer)
      await expect(buttonOf(a, 'Share')).toBeDisabled()
      await field.press('Enter')
      await expect(offer).toHaveCount(0)
      await expect(member(a, BEA)).toContainText('Not shared yet')
      await discSitsWithWords(a, member(a, BEA))
      // The field is empty again, with the caret drawn at its start.
      const caretAt = async () => present(await dialogOf(a).locator('.drawn-caret').boundingBox()).x - present(await field.boundingBox()).x
      await expect.poll(caretAt).toBeLessThan(12)
      expect(await a.evaluate(() => document.querySelectorAll('[data-shared-marks]').length), 'the node is Ana’s alone still').toBe(0)
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared with ${BEA}`)).toBeVisible({ timeout: 15_000 })
      await expect(dialogOf(a)).toHaveCount(0)

      // Bea shares nothing yet, so no relay tells her Aleph: it reads her inbox as she opens Network, and every 30 seconds while it shows.
      await b.keyboard.press('ControlOrMeta+5')
      await expect(b.locator('.main-titlebar .button-dot')).toHaveCount(1, { timeout: 60_000 })
      await b.getByRole('button', { name: /Show sidebar/ }).click()
      await expect(countOf(b)).toHaveText('1')
      await expect(b.locator('.main-titlebar .button-dot')).toHaveCount(0)
      await countLevelWithName(b)
      await gotoSection(b, 'Network')
      await expect(group(b, 'Requests')).toContainText('Trip plan')
      await expect(group(b, 'Requests')).toContainText(`${ANA} shared it with you. You can edit it.`)
      await expect(group(b, 'Requests')).toContainText('@ana@')
      await group(b, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
      await bound(b)
      await expect(countOf(b)).toHaveCount(0)
      await expect(b.locator('.shared-page-line')).toContainText(`${ANA} · can edit`)
      await peopleStandsWithWords(b)

      await bound(a)
      await typeAt(b, FERRY, 'Book the ferry'.length, ' on Friday')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')
      await typeAt(a, FERRY, 'Book the ferry on Friday'.length, ', early')
      await expect.poll(() => rowText(b, FERRY)).toBe('Book the ferry on Friday, early')

      // Ana's list holds the node as a row a double click on its bullet opens. The line over it says who has it (backlog #2234), with Share… at its end.
      await gotoSection(a, 'Network')
      const entry = group(a, 'By me')
        .locator('.references-entry')
        .filter({ has: a.locator(`[data-row-block-id="${TRIP}"]`) })
      const row = entry.locator(`.outline-item-row[data-row-block-id="${TRIP}"]`)
      await expect(row).toHaveCount(1)
      const who = entry.locator('.network-who')
      await expect(who).toHaveText(`${BEA} · can edit`, { timeout: 30_000 })
      await expect(who).toHaveAttribute('title', `${BEA} · can edit`)
      await levelWithShare(a, entry, who.locator('.network-who-name'), 'B')
      await entry.getByRole('button', { name: 'Share…', exact: true }).click()
      await expect(member(a, BEA)).toContainText('Can edit')
      await expect(member(a, BEA)).toContainText('@bea@')
      await closeShare(a)
      await row.locator('.outline-item-bullet').first().dblclick()
      await expect(a.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
      await expect(a.locator('.shared-page-line')).toHaveCount(0)

      // Bea's says whose it is, and opens it.
      await gotoSection(b, 'Network')
      await expect(group(b, 'With me')).toContainText(ANA)
      // Nothing with words stands beside a node's text, in a narrow window or a wide one (backlog #2190).
      for (const width of [NARROW, 1280]) {
        for (const ws of [anas, beas]) await widen(ws, width)
        await gotoSection(a, 'Network')
        for (const [page, list] of [
          [a, 'By me'],
          [b, 'With me'],
        ] as const) {
          await expect(group(page, list).locator('.outline-item-row')).toHaveCount(1)
          await expect.poll(() => squeezedRows(page), { message: `${list}, ${String(width)} px wide` }).toEqual([])
        }
      }
      await group(b, 'With me').locator('.outline-item-bullet').first().dblclick()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
      await bound(b)
    })
  })

  test('Bea pastes Ana’s invitation link into With me’s field, presses Enter and joins, and the link reaches no file of hers', async () => {
    await withStand(async ({ open }) => {
      const { page: a } = await open(ANA_TREE)
      const beas = await open(BEA_TREE)
      const b = beas.page
      await makeIdentity(a)
      await makeIdentity(b)
      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      await closeShare(a)
      const link = await shareTrip(a, null)
      await closeShare(a)
      const secret = present(new URL(link).searchParams.get('s'))

      await gotoSection(b, 'Network')
      await expect(group(b, 'With me')).toContainText('paste it in the field above')
      const field = group(b, 'With me').getByRole('textbox', { name: 'Link to the node' })
      // Text that is no link stays, with why under the field.
      await field.fill('the trip plan')
      await field.press('Enter')
      await expect(group(b, 'With me').getByRole('status')).toHaveText('That isn’t a link Aleph can open. Paste an invitation link, or a node’s private link.')
      await field.fill('')
      await expect(group(b, 'With me').getByRole('status')).toHaveCount(0)

      // The paste lands in the field, as text, and nothing opens before Enter.
      await field.click()
      expect(await pasteLeft(field, link), 'the window’s guard leaves the field’s paste alone').toBe(true)
      await field.fill(link)
      await expect(dialogOf(b)).toHaveCount(0)
      await field.press('Enter')
      await expect(dialogOf(b).locator('.confirm-title')).toHaveText('Join a shared node')
      await expect(dialogOf(b).getByLabel('Link to the node')).toHaveValue(link)
      await expect(field).toHaveValue('')
      expect(filesHolding(beas.dir, ['aleph://join', secret]), 'before Join, nothing Bea keeps holds the link').toEqual([])
      await dialogOf(b).getByLabel('Your name, as others see it').fill(BEA)
      await buttonOf(b, 'Join').click()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 45_000 })
      await bound(b)
      // A save of Bea's own after the join has landed, so what the join wrote has too.
      await gotoSection(b, 'Notebook')
      await typeAt(b, GARDEN, 0, 'Weekly: ')
      await expect.poll(() => workspaceText(beas.dir), { timeout: 15_000 }).toContain('Weekly: Garden jobs')
      expect(filesHolding(beas.dir, ['aleph://join', secret])).toEqual([])
    })
  })

  test('By me says that nobody else is in a node, and then that Bea hasn’t accepted it yet', async () => {
    await withStand(async ({ open }) => {
      const { page: a } = await open(ANA_TREE)
      const { page: b } = await open(BEA_TREE)
      await makeIdentity(a)
      await makeIdentity(b)
      await gotoSection(b, 'Notebook')
      await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
      await closeShare(b)
      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      await closeShare(a)
      // A link shares the node with nobody in it yet.
      await shareTrip(a, null)
      await closeShare(a)

      await gotoSection(a, 'Network')
      const entry = group(a, 'By me').locator('.references-entry')
      const line = entry.locator('.references-entry-note')
      await expect(line).toHaveText('Nobody else is in this node yet')
      await levelWithShare(a, entry, line, 'N')

      await entry.getByRole('button', { name: 'Share…', exact: true }).click()
      await shareWithBea(a)
      await expect(entry.locator('.network-who')).toHaveText(`${BEA} · Hasn’t accepted yet`, { timeout: 30_000 })
      await expect(entry.locator('.network-who')).toHaveAttribute('title', `${BEA} · can edit · Hasn’t accepted yet`)
    })
  })

  test('a computer Bea approves after Ana shared with her shows the request, and Accept opens the node there', async () => {
    await withStand(async (stand) => {
      const { beas } = await sharedAndWaiting(stand)
      let peer: Peer | undefined
      try {
        peer = await launchPeer(beas, { env: sharingEnv(stand.relay) })
        const p = peer.page
        await openIdentity(p)
        await approveByWords(beas.page, await asks(beas, peer, PASSPHRASE))
        await expect(p.getByRole('button', { name: 'Keep my key here too', exact: true })).toBeVisible({ timeout: WITHIN_A_TICK })
        await p.keyboard.press('Escape')
        await expect(p.locator('.settings-pane')).toHaveCount(0)

        // Bea's first copy passes the key through the folder, which the new one looks at every 15 seconds.
        await gotoSection(p, 'Network')
        await expect(group(p, 'Requests')).toContainText('Trip plan', { timeout: 90_000 })
        await group(p, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click()
        await expect(p.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
        await bound(p)
        await expect.poll(() => rowText(p, FERRY)).toBe('Book the ferry')

        // The note named her instance too, so her handle shows here with no restart.
        await openIdentity(p)
        await p.locator('.settings-pane-nav .sidebar-item', { hasText: 'About' }).click()
        await expect(p.locator('.settings-pane')).toContainText('@bea')
      } finally {
        await peer?.close()
      }
    })
  })

  test('a node shared by handle shows on Bea’s computer within seconds, with Network closed and nothing shared with her', async () => {
    await withStand(async ({ open }) => {
      const { page: a } = await open(ANA_TREE)
      const { page: b } = await open(BEA_TREE)
      await makeIdentity(a)
      await makeIdentity(b)
      await gotoSection(b, 'Notebook')
      await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
      await closeShare(b)
      await b.getByRole('button', { name: 'Hide sidebar' }).click()

      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      const field = dialogOf(a).getByLabel('Share with', { exact: true })
      await field.fill('@bea')
      await expect(a.locator('.share-offer')).toContainText(BEA)
      await field.press('Enter')
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared with ${BEA}`)).toBeVisible({ timeout: 15_000 })
      // Bea never opens Network, and no relay has a line to her: her Aleph's wait at her instance answers as the invitation lands.
      const shared = Date.now()
      await expect(b.locator('.main-titlebar .button-dot')).toHaveCount(1, { timeout: 10_000 })
      expect(Date.now() - shared, 'the dot shows within seconds').toBeLessThan(10_000)
      await b.getByRole('button', { name: /Show sidebar/ }).click()
      await expect(countOf(b)).toHaveText('1')
    })
  })

  test('Bea, taken out of a node shared by handle while she looks at another page, is told so until she answers, and Open shows the copy she keeps', async () => {
    await withStand(async (stand) => {
      const { anas, beas } = await sharedByHandle(stand)
      const [a, b] = [anas.page, beas.page]
      // She writes in it, so she keeps a copy of her own.
      await typeAt(b, FERRY, 'Book the ferry'.length, ' on Friday')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')

      // Bea looks at a page of her own, and Ana takes her out.
      await gotoSection(b, 'Notebook')
      await removeBea(a)
      const removed = Date.now()
      await closeShare(a)

      // Her window says so within seconds, and goes on saying it past a toast's three seconds, until she answers it.
      const told = b.locator('.toast', { hasText: ENDED_WITH_COPY })
      await expect(told).toBeVisible({ timeout: 15_000 })
      console.log(`[removed] Bea's window said so ${String(Date.now() - removed)} ms after Ana's did`)
      await b.waitForTimeout(6000)
      await expect(told).toBeVisible()
      await told.getByRole('button', { name: 'Open', exact: true }).click()
      await expect(told).toHaveCount(0, { timeout: 5000 })

      // Open shows her copy, which names nobody under its title and takes her typing.
      await onTheCopy(b, 'Book the ferry on Friday')
      await reading(b, 'Book the ferry on Friday').click()
      await b.keyboard.press(lineEndKey)
      await b.keyboard.type(' early')
      await expect(reading(b, 'Book the ferry on Friday early')).toHaveCount(1)
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')
    })
  })

  test('Bea, taken out while her Aleph was quit, is told at its start, again at the next until she answers', async () => {
    await withStand(async (stand) => {
      const { anas, beas } = await sharedByHandle(stand)
      const a = anas.page
      await typeAt(beas.page, FERRY, 'Book the ferry'.length, ' on Friday')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')

      let b = await beas.relaunch(async () => {
        await removeBea(a)
        await closeShare(a)
      })
      await unlock(b)
      await expect(b.locator('.toast', { hasText: ENDED_WITH_COPY })).toBeVisible({ timeout: 30_000 })

      // Quit with the notice unanswered, it is there at the next start too.
      b = await beas.relaunch()
      await unlock(b)
      const told = b.locator('.toast', { hasText: ENDED_WITH_COPY })
      await expect(told).toBeVisible({ timeout: 15_000 })
      await told.getByRole('button', { name: 'Open', exact: true }).click()
      await onTheCopy(b, 'Book the ferry on Friday')
    })
  })

  test('Bea, who only opened it, keeps nothing when Ana stops sharing it, and is told with no button', async () => {
    await withStand(async (stand) => {
      const { anas, beas } = await sharedByHandle(stand)
      const [a, b] = [anas.page, beas.page]
      await openShareWindow(a)
      await dialogOf(a).getByRole('button', { name: 'Stop sharing…' }).click()
      await dialogOf(a).getByRole('button', { name: 'Stop sharing', exact: true }).click()

      // Ana's "Stopped sharing" toast is a plain one, which the notice with no button is measured against.
      const plain: Array<{ height: number; off: number }> = []
      for (const theme of ['light', 'dark']) {
        await setTheme(a, theme)
        plain.push(await toastLayout(a, 'Stopped sharing Trip plan', 'S'))
      }
      const told = b.locator('.toast', { hasText: ENDED })
      await expect(told).toHaveText(ENDED, { timeout: 30_000 })
      await expect(told.locator('button')).toHaveCount(0)
      for (const [i, theme] of ['light', 'dark'].entries()) {
        await setTheme(b, theme)
        const pill = await toastLayout(b, ENDED, 'T')
        const other = present(plain[i])
        console.log(
          `[ink] ${theme}: the notice with no button, its line ${pill.off.toFixed(2)} px off its pill's middle, ${String(pill.height)} px high; a plain toast ${other.off.toFixed(2)} px, ${String(other.height)} px high`,
        )
        expect(pill.height).toBe(other.height)
        expect(Math.abs(pill.off), `the line against its pill, ${theme}: ${pill.off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
        expect(Math.abs(other.off), `a plain toast's line against its pill, ${theme}: ${other.off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
      }
      await setTheme(b, 'light')

      // Her page of the node goes to Network, which no longer lists it, and her Library holds no node of that name.
      await expect(group(b, 'With me')).toBeVisible()
      await expect(group(b, 'With me')).not.toContainText('Trip plan')
      await gotoSection(b, 'Library')
      await expect(b.locator(`${MAIN} .outline-item-row`, { hasText: 'Trip plan' })).toHaveCount(0)
      expect(workspaceText(beas.dir)).not.toContain('Trip plan')
    })
  })

  test('Bea, who only opened it, finds the row Ana deletes in her Trash with none of its text in her folder, and keeps nothing when Ana stops sharing it', async () => {
    await withStand(async (stand) => {
      const { anas, beas } = await sharedByHandle(stand)
      const [a, b] = [anas.page, beas.page]
      const trashFile = (): string => {
        const path = join(beas.dir, '.aleph', 'trash.org')
        return existsSync(path) ? readFileSync(path, 'utf8') : ''
      }
      await invokeIn(a, 'trash_block', { blockId: CALL })
      await gotoSection(b, 'Trash')
      const entry = b.locator('.trash-entry', { hasText: CALL_TEXT })
      await expect(entry.locator('.trash-entry-line')).toContainText('Trip plan', { timeout: 30_000 })

      // A save of Bea's own, which writes her trash file with the rest: the row stays out of it.
      await gotoSection(b, 'Notebook')
      await typeAt(b, GARDEN, 0, 'Weekly: ')
      await expect.poll(() => workspaceText(beas.dir), { timeout: 15_000 }).toContain('Weekly: Garden jobs')
      expect(trashFile()).not.toContain(CALL_TEXT)
      expect(workspaceText(beas.dir)).not.toContain(CALL_TEXT)

      await openShareWindow(a)
      await dialogOf(a).getByRole('button', { name: 'Stop sharing…' }).click()
      await dialogOf(a).getByRole('button', { name: 'Stop sharing', exact: true }).click()
      const told = b.locator('.toast', { hasText: ENDED })
      await expect(told).toHaveText(ENDED, { timeout: 30_000 })
      await expect(told.locator('button')).toHaveCount(0)
      await gotoSection(b, 'Trash')
      await expect(entry).toHaveCount(0)
      await gotoSection(b, 'Library')
      await expect(b.locator(`${MAIN} .outline-item-row`, { hasText: 'Trip plan' })).toHaveCount(0)
      for (const words of ['Trip plan', CALL_TEXT]) {
        expect(workspaceText(beas.dir)).not.toContain(words)
        expect(trashFile()).not.toContain(words)
      }
    })
  })

  test('Bea, shared with again, opens the node beside the copy she keeps in her outline', async () => {
    await withStand(async (stand) => {
      await sharedAgain(stand, false)
    })
  })

  test('Bea, shared with again, opens the node while the copy she keeps is in her Trash', async () => {
    await withStand(async (stand) => {
      await sharedAgain(stand, true)
    })
  })

  test('Bea, taken out and shared with again while her Aleph was quit, keeps her copy and finds the node waiting for her word', async () => {
    await withStand(async (stand) => {
      const { anas, beas } = await sharedByHandle(stand)
      const a = anas.page
      await placeInGarden(beas.page)
      // Back on the Notebook's own page, which her window opens on at its next start.
      await beas.page.locator(`${MAIN} .breadcrumb-bar .crumb`).first().click()
      await expect(beas.page.locator(`${MAIN} .hoist-title`)).toHaveCount(0)

      const b = await beas.relaunch(async () => {
        await removeBea(a)
        await shareWithBea(a)
        await openShareWindow(a)
        await expect(member(a, BEA)).toContainText(NOT_ACCEPTED_YET)
        await closeShare(a)
      })
      await unlock(b)
      // Her Aleph ends the membership she accepted, and she keeps a copy where she had placed the node.
      const told = b.locator('.toast', { hasText: ENDED_WITH_COPY })
      await expect(told).toBeVisible({ timeout: 30_000 })
      await b.keyboard.press('Escape')
      await expect(told).toHaveCount(0)
      const copy = await underGarden(b)
      await expect(copy).toHaveCount(1)
      const copyId = present(await copy.getAttribute('data-row-block-id'))
      expect(copyId).not.toBe(TRIP)
      // She said nothing to the new share, so Ana still reads that she hasn't accepted it.
      await openShareWindow(a)
      await expect(member(a, BEA)).toContainText(NOT_ACCEPTED_YET)
      await closeShare(a)

      await gotoSection(b, 'Network')
      const waiting = group(b, 'With me').locator('.network-request', { hasText: 'Trip plan' })
      await waiting.getByRole('button', { name: 'Open', exact: true }).click({ timeout: 60_000 })
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
      await bound(b)
      await expect(b.locator(`${MAIN} .shared-page-line`)).toContainText(`${ANA} · can edit`)
      await expect(await underGarden(b)).toHaveAttribute('data-row-block-id', copyId)
      await openShareWindow(a)
      await expect(member(a, BEA)).toContainText('Can edit')
      await expect(member(a, BEA)).not.toContainText(NOT_ACCEPTED_YET, { timeout: 30_000 })
    })
  })

  test('someone with nothing set up joins by a link with a name alone, writes, and takes a handle with their first Share…', async () => {
    await withStand(async ({ open, relay }) => {
      const { page: a } = await open(ANA_TREE)
      const { page: c } = await open(BEA_TREE)
      await makeIdentity(a)
      await keepClipboard(c)
      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      await closeShare(a)
      const link = await shareTrip(a, null)
      await closeShare(a)

      await fillJoin(c, link, 'Cai Rocha')
      // This copy's key store is the passphrase one, so it asks for that too.
      await dialogOf(c).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
      await dialogOf(c).getByLabel('Type it again', { exact: true }).fill(PASSPHRASE)
      await buttonOf(c, 'Join').click()
      await joined(c)
      await expect(c.locator(`${MAIN} .block-editor-input[data-shared="bound"]`)).toHaveCount(SHARED_ROWS.length)
      await typeAt(c, FERRY, 'Book the ferry'.length, ' at noon')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry at noon')
      await gotoSection(a, 'Network')
      await group(a, 'By me').getByRole('button', { name: 'Share…', exact: true }).click()
      await expect(member(a, 'Cai Rocha')).toContainText('Can edit')

      // Cai's first Share… of a node of his own walks what joining left: the sheet's check, then his handle, in words about sharing.
      await gotoSection(c, 'Notebook')
      await c.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first().locator('.block-editor-input').first().click({ button: 'right' })
      await c.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
      await expect(dialogOf(c).locator('.confirm-title')).toHaveText('Check your recovery sheet before you share?')
      await buttonOf(c, 'Check the sheet').click()
      await checkSheet(c)
      await expect(dialogOf(c).locator('.confirm-title')).toHaveText('Where do you want your handle?')
      await buttonOf(c, 'Continue').click()
      // The name he joined with is the one his handle goes with.
      await expect(dialogOf(c).getByLabel('Name', { exact: true })).toHaveValue('Cai Rocha')
      await dialogOf(c).getByLabel('Handle', { exact: true }).fill('cai')
      await buttonOf(c, 'Claim handle').click()
      await expect(dialogOf(c).locator('.confirm-title')).toHaveText('Share Garden jobs', { timeout: 15_000 })
      // The instance holds his name with the handle, so whoever types it reads who it is.
      const found = (await (await fetch(`http://${relay.domain}/v1/handles/cai`)).json()) as HandleAnswer
      expect(found.profile?.profile.name).toBe('Cai Rocha')
    })
  })

  test('Network says when your own instance can’t be reached to read what was shared with you, and stops once it answers', async () => {
    await withStand(async ({ open, relay }) => {
      const { page: a } = await open(ANA_TREE)
      await makeIdentity(a)
      await gotoSection(a, 'Notebook')
      await firstShare(a, a.locator(`${MAIN} .outline-item-row[data-row-block-id="${CAMPING}"]`).first(), 'Camping list', ANA, 'ana')
      await closeShare(a)
      const line = a.getByText(`Aleph can’t reach your instance at ${relay.domain}. Nodes people share with you show here once it can.`)
      await a.keyboard.press('ControlOrMeta+5')
      await expect(group(a, 'With me')).toContainText('Nodes people share with you show here.')
      await expect(line).toHaveCount(0)

      // Opening Network reads the inbox, and the read finds the instance away.
      await relay.halt()
      await gotoSection(a, 'Notebook')
      await a.keyboard.press('ControlOrMeta+5')
      await expect(line).toBeVisible({ timeout: 30_000 })
      await expect(line).toHaveAttribute('role', 'status')
      // Nothing of the relay is said: Ana shares no node yet.
      await expect(a.getByText(/can’t reach the relay/)).toHaveCount(0)

      await relay.resume()
      await gotoSection(a, 'Notebook')
      await a.keyboard.press('ControlOrMeta+5')
      await expect(line).toHaveCount(0, { timeout: 30_000 })
    })
  })
})

test('someone in a node sees that everyone can view it once its owner says so, where, and when that ends', async () => {
  await withStand(async (stand) => {
    const { anas, beas } = await sharedByHandle(stand)
    const [a, b] = [anas.page, beas.page]
    const line = b.locator(`${MAIN} .shared-page-line .network-about`)
    await expect(line).toContainText(`${ANA} · can edit`)

    await openShareWindow(a)
    const choice = dialogOf(a).getByRole('combobox', { name: 'Everyone else', exact: true })
    await choice.selectOption('everyone')
    await buttonOf(a, 'Share').click()
    await expect(dialogOf(a)).toHaveCount(0, { timeout: 15_000 })

    // Said on the node's page with no window opened, and the same in Network.
    await expect(line).toContainText(`${ANA} · can edit · Everyone can view`, { timeout: 15_000 })
    await b.locator(`${MAIN} .shared-page-line`).getByRole('button', { name: 'People…', exact: true }).click()
    const all = dialogOf(b).getByRole('region', { name: 'Everyone else', exact: true })
    await expect(all).toContainText('Everyone can view this node.')
    const address = present(await all.locator('.publish-address').textContent())
    expect(address).toBe(`http://${stand.relay.domain}/@ana/${TRIP}`)
    expect((await fetch(address)).status).toBe(200)
    await expect(dialogOf(b).getByRole('combobox', { name: 'Everyone else', exact: true })).toHaveCount(0)
    for (const theme of ['light', 'dark']) {
      await setTheme(b, theme)
      if (process.env['SHOTS'] !== undefined) await b.screenshot({ path: `${process.env['SHOTS']}/told-${theme}.png` })
    }
    await buttonOf(b, 'Close').click()

    // The page taken down, she is told that too.
    await openShareWindow(a)
    await choice.selectOption('people')
    await dialogOf(a)
      .getByRole('button', { name: /^(Done|Share)$/ })
      .click()
    await expect(dialogOf(a)).toHaveCount(0, { timeout: 15_000 })
    await expect(line).not.toContainText('Everyone can view', { timeout: 15_000 })
    expect((await fetch(address)).status).not.toBe(200)
  })
})
