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
// The last test holds what the window shows while such a write lands (your
// answer of 2026-11-22, design-system D103): from 0.3 s in, a line at the
// bottom with the write's count, and no key or click taken until it ends.

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'

const ENV = { ALEPH_LONG_ROWS: '20', ALEPH_SAVE_JOB_BLOCKS: '20', ALEPH_VERIFY_CHANGES: '1', ALEPH_VERIFY_ORG_WRITES: '1' }
/** A step a slice, and 40 ms between slices: a write of 60 rows takes about 2.5 s. */
const SLOW = { ...ENV, ALEPH_SLICE_MS: '0', ALEPH_SLICE_PAUSE_MS: '40' }

const STAMP = '[2026-11-02 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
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
const count = (lines: readonly string[], line: RegExp) => lines.filter(l => line.test(l)).length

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

/** The Edit menu's Select All, as its key runs it. */
const selectAll = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === 'Select All') return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    find(Menu.getApplicationMenu()?.items ?? [])!.click()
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
    const pasted = rowsReading(page, /^pasted row \d+$/u)
    const typed = rowsReading(page, /typed/u)
    const LINE = /^Adding (\d+) of 60 nodes…$/u
    await newHomeRow(page)
    await expect(toast).toHaveCount(0)
    // Every toast the window draws from here on: its class and its text, at each change.
    await page.evaluate(() => {
      const seen: string[] = []
      ;(window as unknown as { __toasts: string[] }).__toasts = seen
      const note = () => {
        const all = [...document.querySelectorAll('.toast')].map(el => `${el.className}|${el.textContent ?? ''}`)
        const now = all.length === 0 ? '(none)' : all.join(' + ')
        if (seen.at(-1) !== now) seen.push(now)
      }
      new MutationObserver(note).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], characterData: true })
    })
    await pasteLines(ws.app, page, 60)

    // The line shows once the write has run 0.3 s, with its count.
    await expect(toast).toHaveText(LINE, { timeout: 700 })
    await expect(toast).toHaveAttribute('role', 'status')
    const first = Number(LINE.exec((await toast.textContent())!)![1])
    // The window takes no key and no click: its root is inert, and the pointer says so.
    await expect(page.locator('#root')).toHaveAttribute('inert', '')
    await expect(page.locator('html')).toHaveAttribute('data-long-write', '')
    expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).toBe('progress')
    await page.keyboard.type(' typed while it runs')
    await page.keyboard.press('ControlOrMeta+z')
    // The count rises in place: the same line, no second one.
    await expect.poll(async () => Number(LINE.exec((await toast.textContent()) ?? '')?.[1] ?? first)).toBeGreaterThan(first)
    await expect(toast).toHaveCount(1)
    await expect(typed).toHaveCount(0)

    // The write ends: the window takes input again in that commit, and the line fades out.
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 10_000 })
    await expect(page.locator('html')).not.toHaveAttribute('data-long-write', '')
    await expect(toast).toHaveCount(0, { timeout: 2_000 })
    // One line throughout: it counted up in place, said the whole count as it left, and went.
    const seen = await page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts)
    const counts = seen.filter(s => s.startsWith('toast toast--status|')).map(s => Number(LINE.exec(s.split('|')[1]!)?.[1]))
    expect(counts.length).toBeGreaterThan(3)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    expect(seen.at(-2)).toBe('toast toast--status is-leaving|Adding 60 of 60 nodes…')
    expect(seen.at(-1)).toBe('(none)')
    expect(seen.every(s => s === '(none)' || /^toast toast--status( is-leaving)?\|Adding \d+ of 60 nodes…$/u.test(s))).toBe(true)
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
