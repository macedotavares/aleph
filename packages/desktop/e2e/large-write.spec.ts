// A large write of your own (EA15b part 3, docs/plans/ea15-the-budgets.md):
// a paste of rows, a selection's Delete, a tag deleted from the rows that
// carry it, and the undo and redo of each, run in slices inside one
// transaction, and their saves render in the jobs process. The bounds are
// lowered here so the suite's small workspaces reach them: 20 rows make a
// write large (`ALEPH_LONG_ROWS`), and a save naming more than 20 blocks
// goes to the job (`ALEPH_SAVE_JOB_BLOCKS`). Every save is held to a full
// render and every change set to the tables, as in every spec: a miss fails
// the test when its workspace closes.
//
// The last tests hold what the window shows while such a write lands (your
// answer of 2026-11-22, design-system D103): from 0.3 s in, a line at the
// bottom with the write's count, and no key or click taken until it ends;
// from 5 s in, a bar along its lower edge and, with more than 15 s to go,
// the time left; its end in the past tense (EA15d part 3, D145).

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import { propertyTexts } from '../test-support/org-text.js'

const ENV = { ALEPH_LONG_ROWS: '20', ALEPH_SAVE_JOB_BLOCKS: '20', ALEPH_VERIFY_CHANGES: '1', ALEPH_VERIFY_ORG_WRITES: '1' }
/** A step a slice, and 40 ms between slices: a write of 60 rows takes about 2.5 s. */
const SLOW = { ...ENV, ALEPH_SLICE_MS: '0', ALEPH_SLICE_PAUSE_MS: '40' }

const id = (n: number) => `1a000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`
const TAGGED = 40
const HOME_ROWS = 30

/** Home with 30 rows, and 40 Library pages that carry #proj. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  Array.from({ length: HOME_ROWS }, (_, i) => `*** Home row ${i + 1}\n${drawer(id(1000 + i))}`).join('') +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  Array.from({ length: TAGGED }, (_, i) => `*** Page ${i + 1}  :proj:\n${drawer(id(2000 + i))}`).join('') +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer(id(1))}`

/** What the app's main process logs, a line at a time. */
function logOf(app: ElectronApplication): string[] {
  const lines: string[] = []
  const keep = (chunk: Buffer) => void lines.push(...chunk.toString().split('\n'))
  app.process().stdout?.on('data', keep)
  app.process().stderr?.on('data', keep)
  return lines
}
const LARGE = (kind: string) => new RegExp(`\\[org\\] a large write \\(${kind}, \\d+\\) ran in \\d+ slices? over`, 'u')
const SAVED_AWAY = /\[org\] saved \d+ files? in \d+ ms, \d+ ms of it on the main process \(in the jobs process: /u
const count = (lines: readonly string[], line: RegExp) => lines.filter((l) => line.test(l)).length

const rowsReading = (page: Page, text: RegExp) => page.locator('.app-main .outline-item-row .block-editor-input', { hasText: text })
const inFiles = (ws: Workspace, text: RegExp) => [...workspaceText(ws.dir).matchAll(text)].length

/** A new row at the end of Home, with the caret in it. */
async function newHomeRow(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await page.locator('.app-main .outline-item-add-row').last().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
}

/** `n` lines pasted where the caret is. */
async function pasteLines(app: ElectronApplication, page: Page, n: number): Promise<void> {
  const text = Array.from({ length: n }, (_, i) => `pasted row ${i + 1}`).join('\n')
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
  await page.keyboard.press('ControlOrMeta+v')
}

/**
 * From here on, every toast the window draws, its class and its line's text
 * at each change, in `window.__toasts`: the line's words alone, without its
 * Cancel's (EA15d part 4).
 */
const recordToasts = (page: Page) =>
  page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { __toasts: string[] }).__toasts = seen
    const note = () => {
      const all = [...document.querySelectorAll('.toast')].map((el) => `${el.className}|${(el.querySelector('.toast-text') ?? el).textContent}`)
      const now = all.length === 0 ? '(none)' : all.join(' + ')
      if (seen.at(-1) !== now) seen.push(now)
    }
    new MutationObserver(note).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], characterData: true })
  })
const toastsSeen = (page: Page) => page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts)

/** The Edit menu's Select All, as its key runs it. */
const selectAll = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) => {
    const inPage = <T>(v: T | null | undefined): T => {
      if (v === null || v === undefined) throw new Error('expected a value')
      return v
    }
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === 'Select All') return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = inPage(find(Menu.getApplicationMenu()?.items ?? []))
    item.click.call(item)
  })

test('a paste of 60 lines shows its rows at once, its save renders in the jobs process, and its undo and redo take and bring every row', async () => {
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    const log = logOf(ws.app)
    const pasted = rowsReading(page, /^pasted row \d+$/u)
    await newHomeRow(page)
    await pasteLines(ws.app, page, 60)
    // On screen at the key, before anything is written.
    await expect(pasted).toHaveCount(60, { timeout: 2_000 })
    // Written in slices, and saved through the job: the files hold all 60.
    await expect.poll(() => inFiles(ws, /^\*+ pasted row \d+$/gmu), { timeout: 15_000 }).toBe(60)
    expect(count(log, LARGE('add'))).toBe(1)
    expect(count(log, SAVED_AWAY)).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect(pasted).toHaveCount(0)
    await expect.poll(() => inFiles(ws, /^\*+ pasted row \d+$/gmu), { timeout: 15_000 }).toBe(0)
    expect(count(log, LARGE('delete'))).toBe(1)

    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(pasted).toHaveCount(60)
    await expect.poll(() => inFiles(ws, /^\*+ pasted row \d+$/gmu), { timeout: 15_000 }).toBe(60)
    // The redo brings back the rows its undo took: a restore.
    expect(count(log, LARGE('restore'))).toBe(1)
    expect(await rowsReading(page, /^Home row \d+$/u).count()).toBe(HOME_ROWS)
  } finally {
    await ws.close()
  }
})

test("Select All's Delete takes every row of the page, and its undo brings them back", async () => {
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    const log = logOf(ws.app)
    const rows = rowsReading(page, /^Home row \d+$/u)
    await gotoSection(page, 'Notebook')
    await expect(rows).toHaveCount(HOME_ROWS)
    await rows.first().click()
    // Once for the row's text, once more for the page's rows.
    await selectAll(ws.app)
    await page.waitForTimeout(150)
    await selectAll(ws.app)
    await expect(page.locator('.app-main .outline-item-row.is-selected')).toHaveCount(HOME_ROWS)
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(300)
    // A confirmation, where the selection asks for one.
    const confirm = page.locator('.confirm-dialog button').last()
    if (await confirm.isVisible().catch(() => false)) await confirm.click()
    await expect(rows).toHaveCount(0)
    await expect.poll(() => inFiles(ws, /^\*+ Home row \d+$/gmu), { timeout: 15_000 }).toBe(0)
    expect(count(log, LARGE('delete'))).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect(rows).toHaveCount(HOME_ROWS)
    await expect.poll(() => inFiles(ws, /^\*+ Home row \d+$/gmu), { timeout: 15_000 }).toBe(HOME_ROWS)
    expect(count(log, LARGE('restore'))).toBe(1)
  } finally {
    await ws.close()
  }
})

test('a tag on 40 rows is deleted, put back and deleted again, a call each, and the rows’ chips follow', async () => {
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    const log = logOf(ws.app)
    const chips = page.locator('.app-main .block-tag-name', { hasText: /^proj$/u })
    const tagRow = page.locator('.app-main .outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^proj$/u }) }).first()
    const carriers = () => inFiles(ws, /^\*+ Page \d+ +:proj:$/gmu)
    await gotoSection(page, 'Library')
    await expect(chips).toHaveCount(TAGGED)

    await gotoSection(page, 'Tags')
    await tagRow.click({ button: 'right' })
    await page.locator('.block-context-menu').getByText('Delete', { exact: false }).first().click()
    await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete tag' }).click()
    await expect(tagRow).toHaveCount(0)
    await expect.poll(carriers, { timeout: 15_000 }).toBe(0)
    expect(count(log, LARGE('untag'))).toBe(1)
    await gotoSection(page, 'Library')
    await expect(rowsReading(page, /^Page \d+$/u)).toHaveCount(TAGGED)
    await expect(chips).toHaveCount(0)

    // Undone in one call, and the chips are back on every row.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(chips).toHaveCount(TAGGED)
    await expect.poll(carriers, { timeout: 15_000 }).toBe(TAGGED)
    expect(count(log, LARGE('tag'))).toBe(1)

    // Redone in one call.
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(chips).toHaveCount(0)
    await expect.poll(carriers, { timeout: 15_000 }).toBe(0)
    expect(count(log, LARGE('untag'))).toBe(2)
  } finally {
    await ws.close()
  }
})

test('a large write that takes a while shows its count at the bottom, takes no key meanwhile, and gives the window back when it ends', async () => {
  const ws = await launchWith(SOURCE, { env: SLOW })
  try {
    const { page } = ws
    const toast = page.locator('.toast')
    // The line's words, beside its Cancel while the write runs (EA15d part 4).
    const line = toast.locator('.toast-text')
    const pasted = rowsReading(page, /^pasted row \d+$/u)
    const typed = rowsReading(page, /typed/u)
    const LINE = /^Adding (\d+) of 60 nodes…$/u
    await newHomeRow(page)
    await expect(toast).toHaveCount(0)
    await recordToasts(page)
    await pasteLines(ws.app, page, 60)

    // The line shows once the write has run 0.3 s, with its count.
    await expect(line).toHaveText(LINE, { timeout: 700 })
    await expect(toast).toHaveAttribute('role', 'status')
    await expect(toast.locator('.toast-action', { hasText: 'Cancel' })).toBeVisible()
    const first = Number(present(LINE.exec(present(await line.textContent())))[1])
    // The window takes no key and no click: its root is inert, and the pointer says so.
    await expect(page.locator('#root')).toHaveAttribute('inert', '')
    await expect(page.locator('html')).toHaveAttribute('data-long-write', '')
    expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toBe('progress')
    await page.keyboard.type(' typed while it runs')
    await page.keyboard.press('ControlOrMeta+z')
    // The count rises in place: the same line, no second one.
    await expect.poll(async () => Number(LINE.exec((await line.textContent()) ?? '')?.[1] ?? first)).toBeGreaterThan(first)
    await expect(toast).toHaveCount(1)
    await expect(typed).toHaveCount(0)

    // The write ends: the window takes input again in that commit, and the line fades out.
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 10_000 })
    await expect(page.locator('html')).not.toHaveAttribute('data-long-write', '')
    await expect(toast).toHaveCount(0, { timeout: 2_000 })
    // One line throughout: it counted up in place, said the whole count as it left, and went.
    const seen = await toastsSeen(page)
    const counts = seen.filter((s) => s.startsWith('toast toast--asks toast--status|Adding')).map((s) => Number(LINE.exec(s.slice(s.indexOf('|') + 1))?.[1]))
    expect(counts.length).toBeGreaterThan(3)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    // It says what it did as it leaves, in the past tense (EA15d part 3).
    expect(seen.at(-2)).toBe('toast toast--status is-leaving|Added 60 nodes')
    expect(seen.at(-1)).toBe('(none)')
    expect(seen.every((s) => s === '(none)' || /^toast (toast--asks )?toast--status( is-leaving)?\|(Adding \d+ of 60 nodes…|Added 60 nodes)$/u.test(s))).toBe(
      true,
    )
    // Nothing typed meanwhile landed, and the undo pressed meanwhile undid nothing.
    await expect(pasted).toHaveCount(60)
    await expect(typed).toHaveCount(0)
    // The caret is back in the row it was in: a key types there.
    await expect(page.locator('.block-editor-input:focus')).toHaveCount(1)
    await page.keyboard.type(' typed after')
    await expect(typed).toHaveCount(1)
    await expect(typed).toHaveText(/^pasted row \d+ typed after$/u)
    await expect.poll(() => inFiles(ws, /^\*+ pasted row \d+( typed after)?$/gmu), { timeout: 15_000 }).toBe(60)
    await expect.poll(() => inFiles(ws, / typed after$/gmu), { timeout: 15_000 }).toBe(1)
  } finally {
    await ws.close()
  }
})

test('a large write past 5 s draws a bar along the line’s edge and says the time left, and its end says what it did', async () => {
  test.setTimeout(90_000)
  // A step a slice, and 300 ms between them: 80 rows take about 24 s, so at
  // 5 s in about 19 s is left.
  const ws = await launchWith(SOURCE, { env: { ...ENV, ALEPH_SLICE_MS: '0', ALEPH_SLICE_PAUSE_MS: '300' } })
  try {
    const { page } = ws
    const toast = page.locator('.toast')
    // The line's words, beside its Cancel while the write runs (EA15d part 4).
    const words = toast.locator('.toast-text')
    const bar = toast.locator('.progress-bar.progress-bar--thin.toast-progress')
    const LINE = /^Adding (\d+) of 80 nodes(, about (a|\d+) minutes? left)?…$/u
    await newHomeRow(page)
    await recordToasts(page)
    await pasteLines(ws.app, page, 80)
    await expect(words).toHaveText(LINE, { timeout: 1_000 })
    // Under 5 s in: the count alone, and no bar.
    await expect(words).toHaveText(/^Adding \d+ of 80 nodes…$/u)
    await expect(bar).toHaveCount(0)
    // From 5 s in: the bar, filled as far as the count, and the time left after the count.
    await expect(bar).toHaveCount(1, { timeout: 8_000 })
    await expect(words).toHaveText(/^Adding \d+ of 80 nodes, about a minute left…$/u, { timeout: 3_000 })
    const now = Number(await bar.getAttribute('aria-valuenow'))
    expect(await bar.getAttribute('aria-valuemax')).toBe('80')
    expect(now).toBeGreaterThan(0)
    expect(now).toBeLessThan(80)
    // Its fill is a share of its track, as the count is of 80.
    const share = await bar.evaluate((el) => (el.firstElementChild as HTMLElement).getBoundingClientRect().width / el.getBoundingClientRect().width)
    expect(share).toBeGreaterThan(0)
    expect(share).toBeLessThan(1)
    // The bar stands along the line's lower edge, inside it.
    const [edge, line] = await Promise.all([bar.boundingBox(), toast.boundingBox()])
    if (edge === null || line === null) throw new Error('the bar or the line has no box')
    expect(Math.abs(edge.y + edge.height - (line.y + line.height))).toBeLessThanOrEqual(1.5)
    expect(edge.height).toBeCloseTo(2, 0)
    // It ends: the line says what it did, with no bar, as it fades, and goes.
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 40_000 })
    await expect(toast).toHaveCount(0, { timeout: 2_000 })
    const seen = await toastsSeen(page)
    expect(seen.at(-2)).toBe('toast toast--status is-leaving|Added 80 nodes')
    expect(seen.at(-1)).toBe('(none)')
    // The time left went once 15 s or less was left, before the end.
    const lines = seen.filter((t) => t.startsWith('toast toast--asks toast--status|Adding')).map((t) => t.slice(t.indexOf('|') + 1))
    expect(lines.some((t) => t.includes('about a minute left'))).toBe(true)
    expect(lines.at(-1)).toMatch(/^Adding \d+ of 80 nodes…$/u)
    await expect(rowsReading(page, /^pasted row \d+$/u)).toHaveCount(80)
  } finally {
    await ws.close()
  }
})

/** Home's 30 rows selected, and Set property giving each a new property, up to the value's Enter. */
async function setNewProperty(ws: Workspace): Promise<void> {
  const { page } = ws
  const rows = rowsReading(page, /^Home row \d+$/u)
  await gotoSection(page, 'Notebook')
  await expect(rows).toHaveCount(HOME_ROWS)
  await rows.first().click()
  // Once for the row's text, once more for the page's rows.
  await selectAll(ws.app)
  await page.waitForTimeout(150)
  await selectAll(ws.app)
  await expect(page.locator('.app-main .outline-item-row.is-selected')).toHaveCount(HOME_ROWS)
  await page.locator('[data-action="selection.set-property"]').click()
  const search = page.locator('.picker-search')
  await expect(search).toBeFocused()
  await page.keyboard.type('Season')
  await expect(page.locator('.picker-item').first()).toHaveText('+ Create property “Season”')
  await page.keyboard.press('Enter')
  await expect(search).toHaveAttribute('placeholder', 'Set Season to…')
  await expect(search).toBeFocused()
  await page.keyboard.type('autumn')
  await expect(page.locator('.picker-item').first()).toHaveText('“autumn”')
  await page.keyboard.press('Enter')
}

const seasons = (ws: Workspace) => inFiles(ws, /^\*+ autumn$/gmu)
const propertyNames = async (page: Page): Promise<string[]> => {
  const defs = await page.evaluate(() =>
    (window as Window & { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph.invoke('get_property_definitions', {}),
  )
  return (defs as Array<{ name: string }>).map((d) => d.name)
}

test('a new property on 30 rows lands in slices, and its undo leaves none', async () => {
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    const log = logOf(ws.app)
    await setNewProperty(ws)
    await expect(page.locator('.toast').first()).toContainText('Set Season on 30 nodes')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Season').length, { timeout: 15_000 }).toBe(HOME_ROWS)
    expect(count(log, LARGE('change'))).toBe(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Season').length, { timeout: 15_000 }).toBe(0)
    await expect.poll(() => propertyNames(page)).not.toContain('Season')
    expect(count(log, LARGE('change'))).toBe(2)
  } finally {
    await ws.close()
  }
})

test('Cancel midway leaves no value and no property', async () => {
  const ws = await launchWith(SOURCE, { env: SLOW })
  try {
    const { page } = ws
    await setNewProperty(ws)
    const cancel = page.locator('.toast .toast-action', { hasText: 'Cancel' })
    await cancel.click({ timeout: 10_000 })
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 10_000 })
    await expect.poll(() => propertyNames(page)).not.toContain('Season')
    // Longer than a save takes to leave.
    await page.waitForTimeout(1500)
    expect(propertyTexts(workspaceText(ws.dir), 'Season')).toEqual([])
    expect(seasons(ws)).toBe(0)
  } finally {
    await ws.close()
  }
})
