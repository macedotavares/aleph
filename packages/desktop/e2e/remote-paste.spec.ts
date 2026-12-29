// A published node's page address pasted into a row (docs/plans/n5-remote-nodes.md,
// 4.1, 4.6 and step 14): pasted into an empty row it makes the row Ana's list,
// with its name, its tag chip, its note and its mark, and her 12 books under
// it once its editor closes; the file holds one web link to the node under a
// heading with a drawer, and no link card opens; Cmd+Z leaves the plain link,
// and typing while the node is read leaves the text as typed; a query and a
// fragment change nothing, and the typed form picked from the `@` list gives
// the same file. Inside a sentence it is a pill whose Show node opens the list
// under the row. Ana's rows take no edit, a word beside the pill takes them
// away, Rui's node from a second instance sits on the same page, a relaunch
// with both instances halted shows the kept copy with its line, and with
// reading off the paste is today's web link and no instance is asked
// anything. Every name and text is invented.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import type { RemoteAuthorFixture } from '../test-support/remote-author.js'
import {
  AFTER,
  ANA,
  BOOKS,
  EMPTY,
  FIELD_NOTES,
  FIELD_ROWS,
  LIST,
  LIST_NOTE,
  LIST_TAG,
  NOTES,
  READING_ENV,
  RUI,
  SECOND,
  SENTENCE,
  TITLES,
  WITHIN,
  caretAtEnd,
  caretBeside,
  drawnRow,
  fileText,
  freshSite,
  linkTo,
  localTime,
  mainItem,
  mainRow,
  markOf,
  nodeRowTexts,
  openToolbar,
  pasteAtEnd,
  pillIn,
  placedIn,
  publishAna,
  publishRui,
  readerWorkspace,
  referenceOf,
  requests,
  rowLine,
  stateLineOf,
  startRemote,
  toHome,
  toolbarOf,
  type Remote,
  type Site,
} from './remote.js'
import { editorOf } from './rows.js'
import { launchWith } from './workspace.js'

let remote: Remote
let ana: RemoteAuthorFixture

test.beforeAll(async () => {
  remote = await startRemote()
})

test.beforeEach(async () => {
  await freshSite(remote.ana)
  await freshSite(remote.rui)
  ana = await publishAna(remote.ana)
})

test.afterAll(async () => {
  await remote.stop()
})

/** A page address of `site`'s instance, as a browser shows it. */
const pageAddress = (site: Site, handle: string, id: string): string => `${site.proxy.origin}/@${handle}/${id}`
/** Ana's page address for her list. */
const anaPage = (): string => pageAddress(remote.ana, ANA.handle, LIST)
/** The reference to Ana's list, named as the file names it. */
const anaLink = (): string => linkTo(remote.ana, ana.author, LIST, 'Reading list')

/** Row `of` made the node by a paste: the file holds `link`, and the editor closes, which opens the row the first time. */
async function pastedNode(page: Page, dir: string, app: ElectronApplication, of: string, address: string, link: string): Promise<void> {
  await pasteAtEnd(page, app, of, address)
  await expect.poll(() => rowLine(dir, of), { timeout: WITHIN }).toBe(`*** ${link}`)
  await editorOf(page, AFTER).click()
}

test('a page address pasted into an empty row makes the row Ana’s list, and the file holds one link to it', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteAtEnd(page, app, EMPTY, anaPage())
    // One heading, with its drawer, holding the link to the node under the author's key.
    await expect.poll(() => fileText(ws.dir), { timeout: WITHIN }).toContain(`*** ${anaLink()}\n:PROPERTIES:\n:ID: ${EMPTY}\n`)
    expect(fileText(ws.dir).split(referenceOf(remote.ana, ana.author, LIST))).toHaveLength(2)
    // The row is the node: its name, its tag, its note and its mark.
    await expect(pillIn(page, EMPTY)).toHaveAttribute('data-remote', '')
    await expect(pillIn(page, EMPTY).locator('.web-link-label')).toHaveText('Reading list')
    await expect(mainRow(page, EMPTY).locator('.remote-tag')).toHaveText([LIST_TAG])
    await expect(mainItem(page, EMPTY).locator('.remote-note').first()).toHaveText(LIST_NOTE)
    await expect(markOf(page, EMPTY)).toBeVisible()
    // Its editor closed, it opens the first time, with its 12 books under it.
    await editorOf(page, AFTER).click()
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
    // The row reads as any other: the node's text, and no link.
    await expect(placedIn(page, EMPTY)).toHaveText('Reading list')
    await expect(pillIn(page, EMPTY)).toHaveCount(0)
    // A book opened shows its three notes.
    const book = drawnRow(page, EMPTY, ana.author, present(BOOKS[0]))
    await book.locator('.outline-item-bullet').click()
    for (const n of [0, 1, 2]) await expect(drawnRow(page, EMPTY, ana.author, present(NOTES[n]))).toBeVisible({ timeout: WITHIN })
    await expect(drawnRow(page, EMPTY, ana.author, present(NOTES[1]))).toContainText('Note 2')
    // A reference has no link card (step 11c), and the app never asks for the page itself.
    await expect(mainItem(page, EMPTY).locator('.web-embed')).toHaveCount(0)
    expect([...remote.ana.proxy.counts.keys()].filter((path) => path.startsWith('/@'))).toEqual([])
  } finally {
    await ws.close()
  }
})

test('Cmd+Z after a paste leaves the plain link, and typing while the node is read leaves the text as typed', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteAtEnd(page, app, EMPTY, anaPage())
    await expect.poll(() => rowLine(ws.dir, EMPTY), { timeout: WITHIN }).toBe(`*** ${anaLink()}`)
    await page.keyboard.press('ControlOrMeta+z')
    // The paste's own step stays: the link to the address as pasted.
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toContain(anaPage())
    expect(rowLine(ws.dir, EMPTY)).not.toContain(ana.author)
    await expect(pillIn(page, EMPTY)).toHaveAttribute('data-href', anaPage())
    await expect(markOf(page, EMPTY)).toHaveCount(0)
    const undone = rowLine(ws.dir, EMPTY)

    // A slow instance: a word typed while the node is read stays, and the link stays the address pasted.
    remote.ana.proxy.delayMs = 1500
    await pasteAtEnd(page, app, SECOND, anaPage())
    await page.keyboard.type(' soon')
    await expect.poll(() => rowLine(ws.dir, SECOND)).toBe(`${undone} soon`)
    await page.waitForTimeout(3000)
    expect(rowLine(ws.dir, SECOND)).toBe(`${undone} soon`)
    await expect(markOf(page, SECOND)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('an address with a query and a fragment, and the typed form picked from the @ list, give the same file text', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pastedNode(page, ws.dir, app, EMPTY, `${anaPage()}?from=2#top`, anaLink())

    await caretAtEnd(page, SECOND)
    await page.keyboard.type(`@${ANA.handle}@${remote.ana.proxy.domain}/${LIST}`, { delay: 10 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveText(`@${ANA.handle}’s node at ${remote.ana.proxy.domain}`)
    await page.keyboard.press('Enter')
    await expect.poll(() => rowLine(ws.dir, SECOND), { timeout: WITHIN }).toBe(`*** ${anaLink()}`)
    await expect(markOf(page, SECOND)).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('pasted inside a sentence the reference is a pill, and Show node opens Ana’s list under the row', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await caretAtEnd(page, SENTENCE)
    await page.keyboard.type(' ')
    await pasteAtEnd(page, app, SENTENCE, anaPage())
    await expect.poll(() => rowLine(ws.dir, SENTENCE), { timeout: WITHIN }).toBe(`*** See ${anaLink()}`)
    // A row that mentions the node is no node: no mark, no rows of Ana's.
    await expect(markOf(page, SENTENCE)).toHaveCount(0)
    await expect(mainItem(page, SENTENCE).locator('.portal-view')).toHaveCount(0)
    await openToolbar(page, SENTENCE)
    await toolbarOf(page).locator('[data-action="link.node"]').click()
    // The node itself, open, its books under it.
    const shown = mainItem(page, SENTENCE).locator('.portal-view')
    await expect(shown.locator('.block-editor-input', { hasText: 'Reading list' }).first()).toBeVisible({ timeout: WITHIN })
    await expect(shown.locator('.block-editor-input', { hasText: present(TITLES[11]) }).first()).toBeVisible({ timeout: WITHIN })
  } finally {
    await ws.close()
  }
})

test('typing in Ana’s rows, a press on her ticked box, Tab and Enter change nothing; a word beside the node takes her rows away', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pastedNode(page, ws.dir, app, EMPTY, anaPage(), anaLink())
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
    const before = fileText(ws.dir)
    const book = drawnRow(page, EMPTY, ana.author, present(BOOKS[0]))
    const box = book.locator('.task-checkbox')
    await expect(box).toHaveAttribute('aria-checked', 'true')

    await book.locator('.block-editor-input').click()
    await page.keyboard.type('xyz')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    // The box takes no pointer of its own, so the press is made where it draws, as a person's is.
    const at = present(await box.boundingBox())
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    await page.waitForTimeout(800)
    expect(await nodeRowTexts(page, EMPTY)).toEqual(TITLES)
    await expect(box).toHaveAttribute('aria-checked', 'true')
    expect(fileText(ws.dir)).toBe(before)

    // A word beside the node: the row mentions it, so Ana's rows leave and the node is a link.
    await caretBeside(page, EMPTY)
    await page.keyboard.type(' later')
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()} later`)
    await expect(mainItem(page, EMPTY).locator('.remote-rows')).toHaveCount(0)
    await expect(markOf(page, EMPTY)).toHaveCount(0)
    await expect(pillIn(page, EMPTY)).toHaveAttribute('data-remote', '')
  } finally {
    await ws.close()
  }
})

test('Rui’s node from a second instance sits on the page beside Ana’s, and both show from the copy after a relaunch with the instances halted', async () => {
  const rui = await publishRui(remote.rui)
  // The clock is pinned, so the relaunch can come ten minutes later, when a copy is old enough to be read again. It is
  // pinned to noon tomorrow, after every signature the test makes, so the ten minutes never cross midnight and the line
  // names the copy's time of day.
  const noon = new Date()
  noon.setDate(noon.getDate() + 1)
  noon.setHours(12, 0, 0, 0)
  const start = noon.getTime()
  const env: Record<string, string> = { ...READING_ENV, ALEPH_NOW: localTime(start) }
  const ws = await launchWith(readerWorkspace(), { env })
  const { page, app } = ws
  try {
    await toHome(page)
    await pastedNode(page, ws.dir, app, EMPTY, anaPage(), anaLink())
    await pastedNode(page, ws.dir, app, SECOND, pageAddress(remote.rui, RUI.handle, FIELD_NOTES), linkTo(remote.rui, rui.author, FIELD_NOTES, 'Field notes'))
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
    await expect.poll(() => nodeRowTexts(page, SECOND), { timeout: WITHIN }).toEqual(FIELD_ROWS)
    expect(requests(remote.rui)).toBeGreaterThan(0)

    env['ALEPH_NOW'] = localTime(start + 10 * 60_000)
    await ws.relaunch(async () => {
      await remote.ana.instance.halt()
      await remote.rui.instance.halt()
    })
    await toHome(ws.page)
    await expect.poll(() => nodeRowTexts(ws.page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
    await expect.poll(() => nodeRowTexts(ws.page, SECOND), { timeout: WITHIN }).toEqual(FIELD_ROWS)
    await expect(stateLineOf(ws.page, EMPTY)).toContainText(`${remote.ana.proxy.domain} didn’t answer. This is the copy read at`, { timeout: WITHIN })
    await expect(stateLineOf(ws.page, SECOND)).toContainText(`${remote.rui.proxy.domain} didn’t answer. This is the copy read at`, { timeout: WITHIN })
  } finally {
    await ws.close()
  }
})

test('with reading off, the paste leaves today’s web link and no instance is asked anything', async () => {
  const ws = await launchWith(readerWorkspace())
  const { page, app } = ws
  try {
    await toHome(page)
    remote.ana.proxy.counts.clear()
    await pasteAtEnd(page, app, EMPTY, anaPage())
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toContain(anaPage())
    await page.waitForTimeout(2000)
    expect(rowLine(ws.dir, EMPTY)).not.toContain(ana.author)
    await expect(markOf(page, EMPTY)).toHaveCount(0)
    expect(requests(remote.ana)).toBe(0)
  } finally {
    await ws.close()
  }
})
