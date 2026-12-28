// What a row that is another person's node shows as the node changes and as
// it stops being readable (docs/plans/n5-remote-nodes.md, Q3, 4.6, 4.8 and step
// 14). Check for changes shows a renamed book; a renamed list draws its new
// name over the pill, in a row and in a page's title, while the file keeps the
// name it holds until Update name writes the new one as one undo step, and a
// save of the row keeps the file's name. Each broken state has its line:
// unpublished (and the node's text leaves the cache), the author left, the
// author left for a second instance (the rows still show), the signing
// computer removed, a block changed on its way, and an instance that doesn't
// answer before anything was read. A reference to an instance with no yes is a
// web link that asks nothing, until Read as a node; Settings › Previews lists
// the instance, and its switch takes the yes away and gives it back. A row's
// text cut to its limit says so on hover. Every name and text is invented.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { publishAs, readingListRows, type RemoteAuthorFixture } from '../test-support/remote-author.js'
import {
  AFTER,
  ANA,
  BOOKS,
  EMPTY,
  LIST,
  LIST_NOTE,
  LIST_TAG,
  READING_ENV,
  SECOND,
  TITLES,
  WITHIN,
  caretAtEnd,
  drawnName,
  drawnRow,
  fileText,
  freshSite,
  homeRow,
  keptBlocks,
  linkTo,
  mainItem,
  mainPane,
  markOf,
  nodeRowTexts,
  openToolbar,
  pasteAtEnd,
  pillIn,
  publishAna,
  readerWorkspace,
  requests,
  rowLine,
  stateLineOf,
  startRemote,
  toHome,
  toastOf,
  toolbarOf,
  type Remote,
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

const anaPage = (): string => `${remote.ana.proxy.origin}/@${ANA.handle}/${LIST}`
const anaLink = (name = 'Reading list'): string => linkTo(remote.ana, ana.author, LIST, name)

/** A row of the reader's that is Ana's list, written in the file before Aleph opens. */
const SEEDED = 'ae100000-0000-4000-a000-000000000011'

/** Ana's list pasted into the empty row, its editor closed so it opens, its books on screen. */
async function pasteList(page: Page, app: ElectronApplication, dir: string): Promise<void> {
  await pasteAtEnd(page, app, EMPTY, anaPage())
  await expect.poll(() => rowLine(dir, EMPTY), { timeout: WITHIN }).toBe(`*** ${anaLink()}`)
  await editorOf(page, AFTER).click()
  await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
}

/**
 * Check for changes, pressed on the row's mark. A node is read at most once in
 * 10 seconds (D38), so a press that comes sooner after the paste's read says
 * so, and is made again until it reads.
 */
async function check(page: Page, of = EMPTY): Promise<void> {
  const again = toastOf(page).filter({ hasText: 'Aleph checked this node a moment ago' })
  for (let tries = 0; tries < 8; tries++) {
    await markOf(page, of).click()
    const answered = await again
      .first()
      .waitFor({ timeout: 1500 })
      .then(
        () => true,
        () => false,
      )
    if (!answered) return
    await expect(again).toHaveCount(0, { timeout: WITHIN })
    await page.waitForTimeout(1000)
  }
  throw new Error('Check for changes never read the node again')
}

test('Check for changes shows a renamed book', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    await ana.rename(present(BOOKS[1]), 'A Map of Wide Rivers')
    await check(page)
    await expect(toastOf(page).first()).toContainText(`Read ${ANA.name}’s changes`, { timeout: WITHIN })
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES.map((t, i) => (i === 1 ? 'A Map of Wide Rivers' : t)))
    // Nothing of the author's reaches the file.
    expect(fileText(ws.dir)).not.toContain('Wide Rivers')
  } finally {
    await ws.close()
  }
})

test('a renamed list draws its new name in a row and in a page’s title, and the file keeps its own until Update name, one undo step', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    // A row that mentions the list, for its page's title.
    await caretAtEnd(page, SECOND)
    await page.keyboard.type('Notes on ')
    await pasteAtEnd(page, app, SECOND, anaPage())
    await expect.poll(() => rowLine(ws.dir, SECOND), { timeout: WITHIN }).toBe(`*** Notes on ${anaLink()}`)
    await editorOf(page, AFTER).click()

    await ana.rename(LIST, 'Books of 2026')
    await check(page)
    await expect.poll(() => drawnName(page, EMPTY), { timeout: WITHIN }).toBe('Books of 2026')
    await expect.poll(() => drawnName(page, SECOND)).toBe('Books of 2026')
    expect(rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()}`)
    // The pill's own text, which a save writes, stays the file's name.
    await expect(pillIn(page, EMPTY).locator('.web-link-label')).toHaveText('Reading list')

    // A save of the row while the pill shows the new name: a word typed beside it, and taken away.
    await caretAtEnd(page, EMPTY)
    await page.keyboard.type(' x')
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()} x`)
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()}`)
    await editorOf(page, AFTER).click()

    // Update name, offered while the names differ, writes the new name as one step, and goes.
    await openToolbar(page, EMPTY)
    await toolbarOf(page).locator('[data-action="link.update-name"]').click()
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink('Books of 2026')}`)
    await page.keyboard.press('Escape')
    await openToolbar(page, EMPTY)
    await expect(toolbarOf(page).locator('[data-action="link.check"]')).toBeVisible()
    await expect(toolbarOf(page).locator('[data-action="link.update-name"]')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()}`)

    // The page of the row that mentions the list: its title draws the current name too.
    await mainPane(page).locator(`.outline-item-row[data-row-block-id="${SECOND}"] .outline-item-bullet`).first().dblclick()
    const title = mainPane(page).locator('.hoist-title .web-link')
    await expect(title).toHaveAttribute('data-remote', '')
    await expect.poll(() => title.evaluate((pill) => getComputedStyle(pill, '::after').content), { timeout: WITHIN }).toBe('"Books of 2026"')
  } finally {
    await ws.close()
  }
})

test('an unpublished node shows its line, and the row it stands on keeps a copy that no longer changes', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    expect(keptBlocks(ws.dir, ana.author)).toBeGreaterThan(0)
    await ana.unpublish(LIST)
    await check(page)
    // Placed by its reader, it stays theirs to read (docs/plans/network.md, rule 18).
    await expect(stateLineOf(page, EMPTY)).toContainText(`${ANA.name} stopped sharing this node on`, { timeout: WITHIN })
    await expect(stateLineOf(page, EMPTY)).toContainText('This copy no longer changes.')
    await expect(mainItem(page, EMPTY).locator('.remote-rows')).toHaveCount(1)
    await expect(mainItem(page, EMPTY).locator('.remote-note', { hasText: LIST_NOTE })).toHaveCount(1)
    await expect(mainItem(page, EMPTY).locator('.remote-tag', { hasText: LIST_TAG })).toHaveCount(1)
    await expect(markOf(page, EMPTY)).toHaveClass(/is-faint/)
    expect(keptBlocks(ws.dir, ana.author)).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

test('the author left: the line names the instance, and the row keeps its copy', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    await ana.leave()
    await check(page)
    await expect(stateLineOf(page, EMPTY)).toContainText(`${ANA.name} left ${remote.ana.proxy.domain} on`, { timeout: WITHIN })
    await expect(mainItem(page, EMPTY).locator('.remote-rows')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('the author left for a second instance, and the rows show from there', async () => {
  // The same person publishes the same list on the second instance, then leaves the first naming it.
  await publishAs(remote.rui.instance, { ...ANA, rows: [{ ...readingListRows(), tags: [LIST_TAG], note: LIST_NOTE }], keys: ana.keys })
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    await ana.leave(remote.rui.proxy.domain)
    remote.rui.proxy.counts.clear()
    await check(page)
    // The mark's tooltip, which its `aria-label` holds too, as the tooltip layer takes the title while the pointer is over it.
    await expect(markOf(page, EMPTY)).toHaveAttribute('aria-label', new RegExp(`Moved from ${remote.ana.proxy.domain.replace('.', '\\.')}`), {
      timeout: WITHIN,
    })
    await expect(stateLineOf(page, EMPTY)).toHaveCount(0)
    await expect.poll(() => nodeRowTexts(page, EMPTY), { timeout: WITHIN }).toEqual(TITLES)
    expect(requests(remote.rui)).toBeGreaterThan(0)
    // The file keeps the domain it names (D14).
    expect(rowLine(ws.dir, EMPTY)).toBe(`*** ${anaLink()}`)
  } finally {
    await ws.close()
  }
})

test('the signing computer removed: the instance holds the node back', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    await ana.removeDevice()
    await check(page)
    await expect(stateLineOf(page, EMPTY)).toHaveText(
      `${remote.ana.proxy.domain} holds this node back, because the computer that signed it was removed from its author’s devices.`,
      { timeout: WITHIN },
    )
    await expect(mainItem(page, EMPTY).locator('.remote-rows')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a block changed on its way shows the signature line and none of the changed text', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    // From now on every answer that carries the list's name carries another.
    remote.ana.proxy.tamper = (_path, json) => JSON.parse(JSON.stringify(json).replaceAll('Reading list', 'Changed on the way')) as unknown
    await check(page)
    await expect(stateLineOf(page, EMPTY)).toHaveText('This node’s signature doesn’t match its author’s key, so Aleph doesn’t show it.', { timeout: WITHIN })
    await expect(page.getByText('Changed on the way')).toHaveCount(0)
    expect(await drawnName(page, EMPTY)).not.toContain('Changed')
    expect(fileText(ws.dir)).not.toContain('Changed on the way')
  } finally {
    await ws.close()
  }
})

test('reopened with the instance halted and nothing kept, the row shows the file’s name and the “can’t be read yet” line', async () => {
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteList(page, app, ws.dir)
    await ana.rename(LIST, 'Books of 2026')
    await remote.ana.instance.halt()
    // The reopen deletes the index's folder, the cache beside it among it.
    await ws.reopen()
    await toHome(ws.page)
    await expect(stateLineOf(ws.page, EMPTY)).toHaveText(
      `${remote.ana.proxy.domain} didn’t answer, so this node can’t be read yet. Aleph tries again when you come back to this page.`,
      { timeout: WITHIN },
    )
    expect(await drawnName(ws.page, EMPTY)).toBe('Reading list')
  } finally {
    await ws.close()
  }
})

test('a reference to an instance with no yes is a web link that asks nothing; Read as a node and Settings › Previews give and take the yes', async () => {
  const ws = await launchWith(readerWorkspace(homeRow(anaLink(), SEEDED)), { env: READING_ENV })
  const { page } = ws
  try {
    await toHome(page)
    await expect(pillIn(page, SEEDED)).toHaveAttribute('data-remote', '')
    await page.waitForTimeout(1500)
    await expect(markOf(page, SEEDED)).toHaveCount(0)
    expect(requests(remote.ana)).toBe(0)

    await openToolbar(page, SEEDED)
    await toolbarOf(page).locator('[data-action="link.read"]').click()
    await expect(markOf(page, SEEDED)).toBeVisible({ timeout: WITHIN })
    // A row nobody edited opens at its node's first read, as a pasted one does.
    await expect.poll(() => nodeRowTexts(page, SEEDED), { timeout: WITHIN }).toEqual(TITLES)
    expect(requests(remote.ana)).toBeGreaterThan(0)

    // Settings › Previews lists the instance, its switch on.
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Previews' }).click()
    await expect(page.locator('.settings-pane .settings-item-label', { hasText: remote.ana.proxy.domain })).toBeVisible()
    const toggle = page.getByRole('switch', { name: `Read published nodes from ${remote.ana.proxy.domain}` })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    // Off: the row is a web link again.
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(markOf(page, SEEDED)).toHaveCount(0, { timeout: WITHIN })
    await expect(mainItem(page, SEEDED).locator('.remote-rows')).toHaveCount(0)
    remote.ana.proxy.counts.clear()
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForTimeout(1000)
    expect(requests(remote.ana)).toBe(0)
    // On again: the node again.
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Previews' }).click()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await expect(markOf(page, SEEDED)).toBeVisible({ timeout: WITHIN })
    // The file never changed.
    expect(rowLine(ws.dir, SEEDED)).toBe(`*** ${anaLink()}`)
  } finally {
    await ws.close()
  }
})

test('a row whose text was cut to its limit says so on hover, and so does a cut note', async () => {
  const letters = await publishAs(remote.ana.instance, {
    handle: 'bea',
    name: 'Bea Rocha',
    rows: [{ content: 'Letters', children: [{ content: `Dear Rui, ${'the tide was low again. '.repeat(260)}`, note: 'a long aside '.repeat(200) }] }],
  })
  const node = present(letters.ids[0])
  const row = present(letters.ids[1])
  const ws = await launchWith(readerWorkspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteAtEnd(page, app, EMPTY, `${remote.ana.proxy.origin}/@bea/${node}`)
    await expect.poll(() => rowLine(ws.dir, EMPTY), { timeout: WITHIN }).toBe(`*** ${linkTo(remote.ana, letters.author, node, 'Letters')}`)
    await editorOf(page, AFTER).click()
    const cut = drawnRow(page, EMPTY, letters.author, row)
    await expect(cut).toBeVisible({ timeout: WITHIN })
    // Under the pointer, the tooltip layer holds an element's title in `data-tip`, and shows it.
    const tipOf = (el: Element): string | null => el.getAttribute('title') ?? el.getAttribute('data-tip')
    const editor = cut.locator('.block-editor-input')
    await editor.hover()
    expect(await editor.evaluate(tipOf)).toBe('Aleph shows the first 5,000 characters. Open the link for the rest.')
    const note = mainItem(page, EMPTY).locator('.remote-rows .remote-note').first()
    await note.hover()
    expect(await note.evaluate(tipOf)).toBe('Aleph shows the first 2,000 characters. Open the link for the rest.')
  } finally {
    await ws.close()
  }
})
