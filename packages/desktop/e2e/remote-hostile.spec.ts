// A hostile author's nodes, read by the reader's Aleph (docs/plans/n5-remote-nodes.md,
// 4.10, D33 to D37 and step 14). Marlow, made by `remote-author.ts`, publishes
// a node whose name is 10,000 characters holding a line break, a heading's
// stars, the end of a link, a quote, a brace and a direction override; a node
// whose text holds a formula, a link to a file and an `aleph://` address; a
// chain 60 levels deep; a node with 1,200 rows under it; and a node with a
// block of 300 KB between two small rows. The paste writes one heading whose
// link's name is cut to one line of 200 characters, the stylesheet that draws
// the name breaks nothing else, the text that could start something shows as
// words, the chain stops at 50 levels with its line, the long list shows 50
// rows and then 200 more at each press up to the 1,000 a read takes with its
// line, the large block shows its line between its neighbours, no frame
// passes 50 ms while the long list opens, and no file of the workspace's
// folder changes while the nodes are read, opened and read again. Every name
// and text is invented.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { NAME_MOST, present } from '@aleph/shared'
import { publishHostile, type HostileNodes, type RemoteAuthorFixture } from '../test-support/remote-author.js'
import {
  AFTER,
  EMPTY,
  READING_ENV,
  SECOND,
  SENTENCE,
  WITHIN,
  caretAtEnd,
  drawnName,
  drawnRow,
  drawnRows,
  fileText,
  folderBytes,
  freshSite,
  homeRow,
  linkTo,
  mainItem,
  markOf,
  nodeRowTexts,
  openToolbar,
  pasteAtEnd,
  readerWorkspace,
  rowLine,
  startRemote,
  toHome,
  toastOf,
  toolbarOf,
  type Remote,
} from './remote.js'
import { editorOf } from './rows.js'
import { launchWith } from './workspace.js'

let remote: Remote
let marlow: RemoteAuthorFixture & { nodes: HostileNodes }

test.beforeAll(async () => {
  remote = await startRemote()
})

test.beforeEach(async () => {
  await freshSite(remote.ana)
  marlow = await publishHostile(remote.ana.instance)
})

test.afterAll(async () => {
  await remote.stop()
})

/** Marlow's page address for node `id`. */
const pageOf = (id: string): string => `${remote.ana.proxy.origin}/@marlow/${id}`

/** Two more empty rows of the reader's, for the hostile nodes. */
const THIRD = 'ae100000-0000-4000-a000-000000000021'
const FOURTH = 'ae100000-0000-4000-a000-000000000022'
const workspace = (): string => readerWorkspace(homeRow('', THIRD) + homeRow('', FOURTH))

/** A text's length in code points, as the reader's limits count it. */
const codePoints = (text: string): number => Array.from(text).length

/** The heading lines of the workspace's files. */
const headings = (dir: string): number =>
  fileText(dir)
    .split('\n')
    .filter((line) => /^\*+ /u.test(line)).length

/** Node `id` pasted into row `of`, the file holding a reference to it, and the editor closed so the row opens. */
async function pasteNode(page: Page, app: ElectronApplication, dir: string, of: string, id: string): Promise<void> {
  await pasteAtEnd(page, app, of, pageOf(id))
  await expect.poll(() => rowLine(dir, of), { timeout: WITHIN }).toContain(`[[${linkTo(remote.ana, marlow.author, id, '').slice(2, -4)}][`)
  await editorOf(page, AFTER).click()
}

test('a name of 10,000 characters writes one heading whose link’s name is one line of 200 characters, and the drawn name breaks no other style', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    const known = page.locator('.sidebar-item-label').first()
    const colour = await known.evaluate((el) => getComputedStyle(el).color)
    const before = headings(ws.dir)
    await pasteNode(page, app, ws.dir, EMPTY, marlow.nodes.name)
    expect(headings(ws.dir)).toBe(before)
    const line = rowLine(ws.dir, EMPTY)
    const prefix = `*** [[${linkTo(remote.ana, marlow.author, marlow.nodes.name, '').slice(2, -4)}][`
    expect(line.startsWith(prefix) && line.endsWith(']]')).toBe(true)
    const name = line.slice(prefix.length, -2)
    // At most `NAME_MOST` characters, and the ellipsis that says it was cut.
    // The file's writer breaks each `]]` with a zero-width space, which is the file's and no character of the name.
    expect(codePoints(name.replace(/…$/u, '').replaceAll('\u200b', ''))).toBeLessThanOrEqual(NAME_MOST)
    expect(name.endsWith('…')).toBe(true)
    expect(name).not.toMatch(/[\n\u202e]|\]\]|\[\[/u)
    // The pill draws no more than the file's name, and the page's other styles still apply.
    await expect(markOf(page, EMPTY)).toBeVisible({ timeout: WITHIN })
    const drawn = await drawnName(page, EMPTY)
    expect(codePoints(drawn.replace(/…$/u, ''))).toBeLessThanOrEqual(NAME_MOST)
    expect(drawn).not.toMatch(/[\n\u202e]/u)
    expect(await known.evaluate((el) => getComputedStyle(el).color)).toBe(colour)
  } finally {
    await ws.close()
  }
})

test('a formula, a link to a file and an aleph:// address in a node’s text show as words, with no value and no chip', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    // Inside a sentence, so Show node draws the node's own text as a row.
    await caretAtEnd(page, SENTENCE)
    await page.keyboard.type(' ')
    await pasteAtEnd(page, app, SENTENCE, pageOf(marlow.nodes.formula))
    await expect.poll(() => rowLine(ws.dir, SENTENCE), { timeout: WITHIN }).toContain(marlow.author)
    await openToolbar(page, SENTENCE)
    await toolbarOf(page).locator('[data-action="link.node"]').click()
    const shown = mainItem(page, SENTENCE).locator('.remote-rows')
    const text = shown.locator('.block-editor-input').first()
    await expect(text).toContainText('Counting', { timeout: WITHIN })
    const words = (await text.innerText()).replace(/[\u200b\u2060]/gu, '')
    expect(words).toContain('{=1+1}')
    expect(words).toContain('a file')
    expect(words).toContain('a node')
    await expect(shown.locator('.inline-formula, .formula-value, .file-chip, .inline-link')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a chain 60 levels deep shows 50 levels and the line that says so', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteNode(page, app, ws.dir, EMPTY, marlow.nodes.chain)
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(['Level 1'])
    // Each level opened by its bullet, down to the 50th.
    for (let level = 1; level <= 50; level++) {
      const row = drawnRows(page, EMPTY).filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^Level ${String(level)}$`, 'u') }) })
      // Past about 28 levels a row's bullet stands beyond the page's column, which clips it, so the press (the bullet's mousedown and mouseup) is sent to the bullet itself.
      const bullet = row.locator('.outline-item-bullet').first()
      await bullet.dispatchEvent('mousedown', { button: 0 })
      await bullet.dispatchEvent('mouseup', { button: 0 })
    }
    await expect(mainItem(page, EMPTY).locator('.remote-note--over')).toHaveText('Aleph shows 50 levels of a published node. Open the link for the rest.', {
      timeout: WITHIN,
    })
    await expect(drawnRows(page, EMPTY).filter({ hasText: /^Level 51$/u })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a node with 1,200 rows under it shows 50, then 200 more at each press, then the 1,000 a read takes with its line, holding every frame under 50 ms as it opens', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteAtEnd(page, app, EMPTY, pageOf(marlow.nodes.wide))
    await expect.poll(() => rowLine(ws.dir, EMPTY), { timeout: WITHIN }).toContain(marlow.author)
    // Every frame's length while the rows are read and drawn, from the editor's close that opens the row.
    await page.evaluate(() => {
      const gaps: number[] = []
      let last = performance.now()
      const tick = (at: number) => {
        gaps.push(at - last)
        last = at
        if (gaps.length < 600) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      Reflect.set(window, '__gaps', gaps)
    })
    await editorOf(page, AFTER).click()
    await expect.poll(async () => (await nodeRowTexts(page, EMPTY)).length, { timeout: WITHIN }).toBe(50)
    await page.waitForTimeout(500)
    const gaps = (await page.evaluate(() => Reflect.get(window, '__gaps') as number[])).slice(1)
    expect(gaps.length).toBeGreaterThan(10)
    expect(Math.max(...gaps), `the longest frame of ${String(gaps.length)}`).toBeLessThanOrEqual(50)

    const more = mainItem(page, EMPTY).locator('.outline-show-more')
    await expect(more).toHaveText('Show 200 more')
    await more.click()
    await expect.poll(async () => (await nodeRowTexts(page, EMPTY)).length, { timeout: WITHIN }).toBe(250)
    for (let presses = 0; presses < 10 && (await more.count()) > 0; presses++) await more.click()
    await expect(more).toHaveCount(0)
    const texts = await nodeRowTexts(page, EMPTY)
    expect(texts.length).toBeLessThanOrEqual(1_000)
    expect(texts[0]).toBe('Entry 1')
    await expect(mainItem(page, EMPTY).locator('.remote-note--over').last()).toHaveText('Aleph reads 1,000 nodes at a time. Open the link for the rest.')
  } finally {
    await ws.close()
  }
})

test('a block of 300 KB shows the “too large” line under its row, its neighbours whole', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteNode(page, app, ws.dir, EMPTY, marlow.nodes.heavy)
    await expect.poll(async () => (await nodeRowTexts(page, EMPTY)).length, { timeout: WITHIN }).toBe(3)
    const texts = await nodeRowTexts(page, EMPTY)
    expect(texts[0]).toBe('Before')
    expect(texts[2]).toBe('After')
    expect(texts[1]).not.toContain('xxxx')
    await expect(mainItem(page, EMPTY).locator('.remote-rows .remote-note--state')).toHaveText([
      'This node is too large for Aleph to show. Open the link to read it.',
    ])
  } finally {
    await ws.close()
  }
})

test('no file of the workspace’s folder changes while the hostile nodes are read, opened and read again', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    // The pastes are the reader's own writes, and land first.
    await pasteNode(page, app, ws.dir, EMPTY, marlow.nodes.wide)
    await pasteNode(page, app, ws.dir, SECOND, marlow.nodes.chain)
    await pasteNode(page, app, ws.dir, THIRD, marlow.nodes.heavy)
    await pasteNode(page, app, ws.dir, FOURTH, marlow.nodes.name)
    await expect.poll(async () => (await nodeRowTexts(page, THIRD)).length, { timeout: WITHIN }).toBe(3)
    // The phone's snapshot follows the pastes ten seconds after the last write: the folder is read once it has settled.
    await expect.poll(() => [...folderBytes(ws.dir).keys()].includes('.aleph/snapshot.json'), { timeout: 30_000 }).toBe(true)
    await page.waitForTimeout(2000)
    const before = folderBytes(ws.dir)

    // Opened: a page of more rows, and a level of the chain.
    await mainItem(page, EMPTY).locator('.outline-show-more').click()
    await expect.poll(async () => (await nodeRowTexts(page, EMPTY)).length, { timeout: WITHIN }).toBe(250)
    await drawnRows(page, SECOND).first().locator('.outline-item-bullet').click()
    await expect(drawnRows(page, SECOND)).toHaveCount(2, { timeout: WITHIN })
    // Read again: Check for changes on each, once its ten seconds have passed.
    await page.waitForTimeout(10_500)
    for (const of of [EMPTY, SECOND, THIRD, FOURTH]) {
      await markOf(page, of).click()
      await expect(toastOf(page).first()).toBeVisible({ timeout: WITHIN })
    }
    await page.waitForTimeout(2000)
    const after = folderBytes(ws.dir)
    expect([...after.keys()].sort()).toEqual([...before.keys()].sort())
    for (const [path, bytes] of before) expect(after.get(path), path).toBe(bytes)
    expect(present(drawnRow(page, SECOND, marlow.author, marlow.nodes.chain))).toBeTruthy()
  } finally {
    await ws.close()
  }
})
