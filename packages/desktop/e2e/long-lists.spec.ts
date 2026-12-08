// Long lists past their first read (EA10, docs/plans/ea10-long-lists-by-window.md,
// §4 and §5): a tag on 1,000 rows lists every one at its page's foot, its count
// the whole count; the Trash scrolls through 600 entries; a row far down a long
// page, wanted on screen, is read around and scrolled to; a long list open
// inside a row shows its first 500 rows, then "Show 500 more" until it is whole.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { clearInvokedCalls, gotoSection, invokedCalls, launchWith, tapInvokes, type Workspace, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-27 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const rowId = (i: number) => `ea100000-0000-4000-a000-${String(i).padStart(12, '0')}`
const childId = (i: number) => `ea10c000-0000-4000-a000-${String(i).padStart(12, '0')}`
const ROOT = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}`
const HOME = `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`
const TAGS = `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}`

const main = (page: Page) => page.locator('.app-main')
const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) })
const readOrg = (ws: Workspace) => workspaceText(ws.dir)

/** Every distinct text `texts` reads, the view scrolled down from the top a screen at a time to the end. */
async function textsScrolledThrough(page: Page, texts: () => Promise<string[]>): Promise<Set<string>> {
  const seen = new Set<string>()
  await main(page).evaluate((el) => { el.scrollTo({ top: 0 }) })
  for (let at = 0; ; ) {
    // The entries in view land, then the next screen.
    await page.waitForTimeout(120)
    for (const text of await texts()) seen.add(text)
    const next = await main(page).evaluate((el) => {
      el.scrollBy({ top: el.clientHeight * 0.8 })
      return el.scrollTop
    })
    if (next === at) break
    at = next
  }
  await page.waitForTimeout(200)
  for (const text of await texts()) seen.add(text)
  return seen
}

const innerTexts = (locator: Locator) => locator.allInnerTexts().then((all) => all.map((t) => t.trim()))

/**
 * What the main process answered since the tap on `app`: how many whole reads of `long`'s rows, the most rows
 * one window of `long` held, how many lists of rows the windows' reads asked for and the most in one read.
 */
async function readsOf(app: Workspace['app'], long: string): Promise<{ whole: number; rows: number; lists: number; most: number }> {
  const out = { whole: 0, rows: 0, lists: 0, most: 0 }
  for (const call of await invokedCalls(app, 'reads')) {
    const args = call.args as { parentId?: string; reads?: Array<{ parentId: string | null; count: number }> }
    if (call.channel === 'get_children' && args.parentId === long) out.whole++
    if (call.channel === 'read_children_windows') {
      const reads = args.reads ?? []
      out.lists += reads.length
      out.most = Math.max(out.most, reads.length)
      reads.forEach((r, i) => {
        if (r.parentId === long) out.rows = Math.max(out.rows, call.rowCounts?.[i] ?? 0)
      })
    }
  }
  return out
}

/** A menu item's click, as the OS sends it for the item's key: Playwright's Meta+A goes straight to the page. */
async function clickMenu(ws: Workspace, label: string): Promise<void> {
  await ws.app.evaluate(({ Menu }, l) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === l) return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item) throw new Error(`no menu item ${l}`)
    item.click()
  }, label)
}

test('a tag on 1,000 rows lists every one at its page’s foot, its count the whole count', async () => {
  const N = 1_000
  let org = ROOT + HOME
  for (let i = 1; i <= N; i++) org += `*** Row ${i}  :task:\n${drawer(rowId(i))}`
  org += `${TAGS}*** task\n${drawer('ea10ee00-0000-4000-a000-000000000001')}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Tags')
    const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
    if ((await crumb.count()) > 0) await crumb.click()
    await page.locator('.outline-item-row').filter({ has: editor(page, 'task') }).first().locator('.outline-item-bullet').first().dblclick()
    const tagged = page.locator('.references-subsection', { hasText: 'Tagged with this' })
    await expect(tagged.locator('.disclosure-toggle-count')).toHaveText(`(${N})`)
    // The rows around the view mount, and the scroll reaches every one.
    const entries = tagged.locator('.block-editor-input')
    await expect(entries.first()).toBeVisible()
    expect(await entries.count()).toBeLessThan(N / 2)
    const seen = await textsScrolledThrough(page, () => innerTexts(entries))
    expect(seen.size).toBe(N)
    expect(seen.has('Row 1')).toBe(true)
    expect(seen.has(`Row ${N}`)).toBe(true)
  } finally {
    await ws.close()
  }
})

test('the Trash scrolls through 600 entries', async () => {
  const N = 600
  let org = ROOT + HOME
  for (let i = 1; i <= N; i++) org += `*** Gone ${i}\n${drawer(rowId(i))}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(editor(page, 'Gone 1')).toBeVisible()
    const el = editor(page, 'Gone 1')
    const box = present(await el.boundingBox())
    await el.click({ position: { x: box.width - 2, y: box.height / 2 } })
    // The row's text, then its siblings: the page's every row, then gone.
    await clickMenu(ws, 'Select All')
    await clickMenu(ws, 'Select All')
    await expect(page.locator(`.outline-item-row[data-row-block-id="${rowId(1)}"]`).first()).toHaveClass(/is-selected/)
    await page.keyboard.press('Backspace')
    await expect.poll(() => readOrg(ws).includes('*** Gone 1\n')).toBe(false)
    await gotoSection(page, 'Trash')
    const entries = page.locator('.trash-entry .block-editor-input')
    await expect(entries.first()).toBeVisible()
    expect(await page.locator('.trash-entry').count()).toBeLessThan(N / 2)
    const seen = await textsScrolledThrough(page, () => innerTexts(entries))
    expect(seen.size).toBe(N)
  } finally {
    await ws.close()
  }
})

test('a row far down a long page, wanted on screen, is read around and scrolled to', async () => {
  const N = 1_200
  let org = ROOT + HOME
  for (let i = 1; i <= N; i++) org += `*** Row ${i}\n${drawer(rowId(i))}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(editor(page, 'Row 1')).toBeVisible()
    await expect(editor(page, 'Row 1100')).toHaveCount(0)
    // What a focus asks for a row its window doesn't hold (`requestFocus`).
    await page
      .locator('.outliner[data-page-id]')
      .first()
      .evaluate((el, blockId) => el.dispatchEvent(new CustomEvent('aleph:row-wanted', { detail: { blockId } })), rowId(1100))
    await expect(editor(page, 'Row 1100')).toBeInViewport()
  } finally {
    await ws.close()
  }
})

// The same read, asked by a gesture: a key typed with nothing focused on a
// long page held from its top starts a row at the list's end, which no
// window holds, and gives it the caret. The list changed under the read,
// so it is asked again until the row lands (`WANTED_AGAIN_MS`).
test('a key typed with nothing focused at the top of a long page lands the caret in a row at its end, read around and scrolled to', async () => {
  const N = 1_200
  let org = ROOT + HOME
  for (let i = 1; i <= N; i++) org += `*** Row ${String(i)}\n${drawer(rowId(i))}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(editor(page, 'Row 1')).toBeVisible()
    await expect(editor(page, `Row ${String(N)}`)).toHaveCount(0)
    await page.evaluate(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
    // The focus asks for its row as `requestFocus` does for one no window holds.
    const wanted = () => page.evaluate(() => (window as Window & { __wanted?: number }).__wanted ?? 0)
    await page
      .locator('.outliner[data-page-id]')
      .first()
      .evaluate((el) => {
        const w = window as Window & { __wanted?: number }
        w.__wanted = 0
        el.addEventListener('aleph:row-wanted', () => {
          w.__wanted = (w.__wanted ?? 0) + 1
        })
      })
    await page.keyboard.type('made far down', { delay: 30 })
    const made = page.locator('.block-editor-input:focus')
    await expect(made).toHaveText('made far down')
    await expect(made).toBeInViewport()
    expect(await wanted()).toBeGreaterThan(0)
    await expect.poll(() => readOrg(ws)).toMatch(new RegExp(`\\*\\*\\* Row ${String(N)}\\n[^*]*\\*\\*\\* made far down\\n`))
  } finally {
    await ws.close()
  }
})

test('a long list open inside a row shows its first 500 rows, then 500 more at each press until it is whole', async () => {
  const N = 1_200
  let org = ROOT + HOME + `*** A long list\n${drawer(rowId(1))}`
  for (let i = 1; i <= N; i++) org += `**** Item ${i}\n${drawer(childId(i))}`
  org += `*** After it\n${drawer(rowId(2))}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const parent = page.locator('.outline-item-row').filter({ has: editor(page, 'A long list') }).first()
    await expect(parent).toBeVisible()
    if ((await editor(page, 'Item 1').count()) === 0) await parent.locator('.outline-item-bullet').first().click()
    await expect(editor(page, 'Item 500')).toHaveCount(1)
    await expect(editor(page, 'Item 501')).toHaveCount(0)
    const more = page.locator('.outline-show-more')
    await expect(more).toHaveCount(1)
    await more.click()
    await expect(editor(page, 'Item 1000')).toHaveCount(1)
    await expect(editor(page, 'Item 1001')).toHaveCount(0)
    await more.click()
    await expect(editor(page, `Item ${N}`)).toHaveCount(1)
    await expect(more).toHaveCount(0)
    await expect(editor(page, 'After it')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

/** Runs in the page: the open outline as indented lines (as `at-key.spec.ts` reads it). */
function readOutline(): string[] {
  const lines: string[] = []
  for (const row of document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id]')) {
    if (getComputedStyle(row).visibility === 'hidden') continue
    let depth = 0
    for (let el = row.parentElement; el; el = el.parentElement) if (el.classList.contains('outline-item-children')) depth++
    const editor = row.querySelector('.block-editor-input, .pill-widget')
    lines.push('  '.repeat(depth) + (editor?.textContent ?? '').replace(/\u200b/g, ''))
  }
  return lines
}

/** The outline in the first frame after `key`, then once the answer has landed. */
async function firstFrameAndAfter(page: Page, key: string): Promise<{ first: string[]; after: string[] }> {
  await page.evaluate(`window.__readOutline = ${readOutline.toString()}`)
  await page.evaluate((key) => {
    const w = window as unknown as { __first: string[] | null; __readOutline: () => string[] }
    w.__first = null
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== key) return
      document.removeEventListener('keydown', onKey, true)
      requestAnimationFrame(() => {
        w.__first = w.__readOutline()
      })
    }
    document.addEventListener('keydown', onKey, true)
  }, key)
  await page.keyboard.press(key)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __first: string[] | null }).__first)).not.toBeNull()
  const first = await page.evaluate(() => (window as unknown as { __first: string[] }).__first)
  await page.waitForTimeout(600)
  return { first, after: await page.evaluate(readOutline) }
}

test('Tab under a closed row with a long list lands the row last at the key, the list open on its first rows and its end', async () => {
  const N = 600
  let org = ROOT + HOME + `*** Above\n${drawer(rowId(1))}`
  for (let i = 1; i <= N; i++) org += `**** Item ${i}\n${drawer(childId(i))}`
  org += `*** Mover\n${drawer(rowId(2))}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    // Above closed, the caret at Mover's end, settled: the list is read ahead.
    await editor(page, 'Above').click()
    if ((await editor(page, 'Item 1').count()) > 0) await page.keyboard.press('ControlOrMeta+ArrowUp')
    await expect(editor(page, 'Item 1')).toHaveCount(0)
    await editor(page, 'Mover').click()
    await page.keyboard.press('End')
    await page.waitForTimeout(400)
    const { first, after } = await firstFrameAndAfter(page, 'Tab')
    const at = first.indexOf('  Mover')
    expect(at).toBeGreaterThan(0)
    expect(first.slice(at - 2, at + 1)).toEqual(['  Item 500', `  Item ${N}`, '  Mover'])
    expect(first).not.toContain('  Item 501')
    expect(after).toEqual(first)
    // Between the first rows and the end, the press for the rest.
    await expect(page.locator('.outline-show-more')).toHaveCount(1)
    // The caret stays in the row, which the file holds last under Above.
    await page.keyboard.type(' moved')
    await expect.poll(() => readOrg(ws)).toMatch(new RegExp(`\\*\\*\\*\\* Item ${N}\\n[^*]*\\*\\*\\*\\* Mover moved\\n`))
  } finally {
    await ws.close()
  }
})

// A page read ahead of its view takes its list's first window (EA15b part
// 5b, `usePrefetchPage`): a long page opened from a link is read by window,
// as a section's is, and a row made at its end reads the lists of a
// window's rows.
test('a long page opened from a link reads its first window, and a row made at its end reads no list of the rows it holds', async () => {
  const N = 1_200
  const LONG = 'ea15b5b0-0000-4000-a000-000000000001'
  let org = ROOT + HOME + `*** See [[id:${LONG}][The long page]]\n${drawer(rowId(0))}` + `*** The long page\n${drawer(LONG)}`
  for (let i = 1; i <= N; i++) org += `**** Row ${i}\n${drawer(rowId(i))}`
  const ws = await launchWith(org)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.inline-link', { hasText: 'The long page' })).toBeVisible()
    await page.waitForTimeout(500)
    await tapInvokes(app, 'reads', { record: ['get_children', 'read_children_windows'] })

    await page.locator('.inline-link', { hasText: 'The long page' }).click()
    await expect(page.locator('.hoist-title')).toHaveText(['The long page'])
    await expect(editor(page, 'Row 1')).toBeVisible()
    await page.waitForTimeout(800)
    const opened = await readsOf(app, LONG)
    // The page's list came by window: no whole read, 500 rows at most.
    expect(opened.whole).toBe(0)
    expect(opened.rows).toBeLessThanOrEqual(500)

    // The scroll reaches the list's end, read as the view moves.
    await expect
      .poll(async () => {
        await main(page).evaluate((el) => { el.scrollTo({ top: el.scrollHeight }) })
        return editor(page, `Row ${N}`).isVisible()
      })
      .toBe(true)
    await page.waitForTimeout(500)
    await clearInvokedCalls(app, 'reads')
    const last = editor(page, `Row ${N}`)
    const box = present(await last.boundingBox())
    await last.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await page.keyboard.press('Enter')
    await page.keyboard.type('made at the end')
    // One row holds the whole phrase.
    await expect(editor(page, 'made at the end')).toBeVisible()
    await page.waitForTimeout(1500)
    const made = await readsOf(app, LONG)
    // Its landing read the lists of a window's rows at most.
    expect(made.whole).toBe(0)
    expect(made.most).toBeLessThanOrEqual(600)
  } finally {
    await ws.close()
  }
})

// EA15b part 9 (E39): a node many values name lists its holders in
// References' "Appears as" from a kept list, sorted once on the search
// thread and moved by each write. Every holder is there, the row edited
// last first, and an edit moves a row to the top.
test('a node 1,000 rows name in a field lists every one at its page’s foot, the row edited last first', async () => {
  const N = 1_000
  const NODE = 'ea109000-0000-4000-a000-000000000001'
  const ESTADO = 'ea109000-0000-4000-a000-000000000002'
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const two = (n: number) => String(n).padStart(2, '0')
  /** Row i's last edit: a minute apart, row N the newest. */
  const edited = (i: number) => {
    const d = new Date(Date.UTC(2026, 9, 1, 9, 0) + i * 60_000)
    return `[${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${String(DAYS[d.getUTCDay()])} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}]`
  }
  const holderDrawer = (id: string, i: number) =>
    `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${edited(i)}\n:estado: [[id:${NODE}][done]]\n:END:\n`
  let org = ROOT + HOME + `*** done\n${drawer(NODE)}` + `*** Tasks\n${drawer('ea109000-0000-4000-a000-000000000003')}`
  for (let i = 1; i <= N; i++) org += `**** Task ${i}\n${holderDrawer(rowId(i), i)}`
  org += `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** estado\n:PROPERTIES:\n:ID: ${ESTADO}\n:CREATED: ${STAMP}\n:TYPE: free\n:END:\n`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${NODE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['done'])
    const appears = page.locator('.references-subsection', { hasText: 'Appears as estado' })
    await expect(appears.locator('.disclosure-toggle-count')).toHaveText(`(${N})`)
    const entries = appears.locator('.block-editor-input')
    await expect(entries.first()).toHaveText(`Task ${N}`)
    // The rows around the view mount, and the scroll reaches every one.
    expect(await entries.count()).toBeLessThan(N / 2)
    const seen = await textsScrolledThrough(page, () => innerTexts(entries))
    expect(seen.size).toBe(N)
    expect(seen.has('Task 1')).toBe(true)
    // The oldest row edited: it lists first.
    await page.evaluate((id) => window.aleph.invoke('update_block', { id, content: 'Task 1, edited', blockType: null }), rowId(1))
    await main(page).evaluate((el) => { el.scrollTo({ top: 0 }) })
    await expect(entries.first()).toHaveText('Task 1, edited')
    await expect(appears.locator('.disclosure-toggle-count')).toHaveText(`(${N})`)
  } finally {
    await ws.close()
  }
})
