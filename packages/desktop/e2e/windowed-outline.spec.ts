// The window over a long page's top-level rows (VZ1, stage 3,
// docs/plans/virtualization.md): a page of 400 rows mounts the rows around
// the view and the scroll reaches the rest; the focused row stays mounted
// while the page scrolls away; ↓ walks on past the window's edge; Enter on
// the last row lands on the new one; a drag lands where its line shows; a
// hoist from a link to a row off the window fades its title in; and the
// sticky trail names a row whose children are in view.
//
// Each at two sizes: 400 rows, read whole, and 1,200, past a list's first
// read, held as its length and the windows around the view and the caret
// (EA10, docs/plans/ea10-long-lists-by-window.md, §3 and §4).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
/** A page read whole, and one held in part: past `LIST_FIRST_WINDOW`, 500. */
const SIZES = [400, 1_200]
const LINK_TO = 300
const WITH_CHILDREN = 10
const rowId = (i: number) => `vz300000-0000-4000-a000-${String(i).padStart(12, '0')}`
const childId = (i: number) => `vz3c0000-0000-4000-a000-${String(i).padStart(12, '0')}`

function source(N: number): string {
  let out = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`
  for (let i = 1; i <= N; i++) {
    const text = i === 2 ? `See [[id:${rowId(LINK_TO)}][Row ${LINK_TO}]]` : `Row ${i}`
    out += `*** ${text}\n${drawer(rowId(i))}`
    if (i === WITH_CHILDREN) for (let c = 1; c <= 50; c++) out += `**** Child ${c}\n${drawer(childId(c))}`
  }
  return out
}

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) })
const row = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
const main = (page: Page) => page.locator('.app-main')
const mounted = (page: Page) => page.locator('.outliner .outline-item-row[data-placement-id]').count()
const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent ?? null)

async function scrollMainTo(page: Page, top: number): Promise<void> {
  await main(page).evaluate((el, y) => {
    el.scrollTo({ top: y })
  }, top)
}

/** To the end, again as the rows measured there lengthen the page. */
async function scrollToEnd(page: Page, lastText: string): Promise<void> {
  await expect
    .poll(async () => {
      await main(page).evaluate((el) => {
        el.scrollTo({ top: el.scrollHeight })
      })
      return editor(page, lastText).isVisible()
    })
    .toBe(true)
}

/** A click at the end of a row's text, where the caret goes. */
async function clickEnd(page: Page, text: string): Promise<void> {
  const el = editor(page, text)
  const box = present(await el.boundingBox())
  await el.click({ position: { x: box.width - 2, y: box.height / 2 } })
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

for (const N of SIZES) {
  test(`a long page mounts the rows around the view; the scroll reaches the rest (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(editor(page, 'Row 1')).toBeVisible()
      expect(await mounted(page)).toBeLessThan(150)
      await expect(editor(page, `Row ${N}`)).toHaveCount(0)
      await scrollToEnd(page, `Row ${N}`)
      await expect(editor(page, 'Row 1')).toHaveCount(0)
      expect(await mounted(page)).toBeLessThan(150)
      // The rows around the view sit in flow, one after the other.
      const ordered = await page.evaluate(() => {
        const inPage = <T>(v: T | null | undefined): T => {
          if (v === null || v === undefined) throw new Error('expected a value')
          return v
        }
        const rows = [...document.querySelectorAll<HTMLElement>('.outline-window-item:not(.is-pinned-away)')]
        return rows.every((el, i) => i === 0 || el.getBoundingClientRect().top >= inPage(rows[i - 1]).getBoundingClientRect().bottom - 1)
      })
      expect(ordered).toBe(true)
    } finally {
      await ws.close()
    }
  })

  test(`the focused row stays mounted while the page scrolls away, and takes the typing (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await clickEnd(page, 'Row 3')
      await scrollToEnd(page, `Row ${N}`)
      await expect(editor(page, 'Row 3')).toHaveCount(1)
      expect(await focusedText(page)).toBe('Row 3')
      await page.keyboard.type(' typed')
      await expect.poll(() => readOrg(ws)).toContain('Row 3 typed')
      await scrollMainTo(page, 0)
      await expect(editor(page, 'Row 3 typed')).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test(`↓ walks on past the window’s edge (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await clickEnd(page, 'Row 1')
      // As a held key repeats: a frame between presses.
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press('ArrowDown')
        await page.waitForTimeout(30)
      }
      await expect.poll(() => focusedText(page)).toBe('Row 81')
      // In view, as the focus's own scroll leaves it: it aligns the editor's
      // box and lets a few pixels of its padding sit under the edge.
      const box = present(await editor(page, 'Row 81').boundingBox())
      const scroller = present(await main(page).boundingBox())
      expect(box.y).toBeGreaterThanOrEqual(scroller.y)
      expect(box.y + box.height).toBeLessThanOrEqual(scroller.y + scroller.height + 8)
    } finally {
      await ws.close()
    }
  })

  test(`Enter on the last row of a long page lands the caret on the new row (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await scrollToEnd(page, `Row ${N}`)
      await clickEnd(page, `Row ${N}`)
      await page.keyboard.press('Enter')
      await page.keyboard.type(`Row ${N + 1}`)
      await expect.poll(() => focusedText(page)).toBe(`Row ${N + 1}`)
      await expect.poll(() => readOrg(ws)).toContain(`Row ${N + 1}`)
      const org = readOrg(ws)
      expect(org.indexOf(`Row ${N + 1}`)).toBeGreaterThan(org.indexOf(rowId(N)))
    } finally {
      await ws.close()
    }
  })

  test(`a drag on a long page lands where its line shows, before the next row in the list (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const bullet = present(await row(page, rowId(1)).locator('.outline-item-bullet').first().boundingBox())
      const target = present(await row(page, rowId(5)).boundingBox())
      await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
      await page.mouse.down()
      await page.mouse.move(bullet.x + bullet.width / 2, target.y + target.height - 2, { steps: 10 })
      await expect(page.locator('.outliner-dnd-indicator')).toHaveCount(1)
      await page.mouse.up()
      await expect
        .poll(() => {
          const org = readOrg(ws)
          return org.indexOf(rowId(5)) < org.indexOf(rowId(1)) && org.indexOf(rowId(1)) < org.indexOf(rowId(6))
        })
        .toBe(true)
    } finally {
      await ws.close()
    }
  })

  test(`a hoist from a link to a row off the window fades its title in, with no flight (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(editor(page, 'Row 1')).toBeVisible()
      // The title's transform on every frame of the next second: a flight
      // starts on the row's glyphs and shows as a translate.
      const sampled = page.evaluate(
        () =>
          new Promise<string[]>((resolve) => {
            const seen: string[] = []
            const start = performance.now()
            const tick = () => {
              const el = document.querySelector<HTMLElement>('.hoist-title-morph')
              if (el) seen.push(el.style.transform || 'none')
              if (performance.now() - start < 1000) requestAnimationFrame(tick)
              else resolve(seen)
            }
            requestAnimationFrame(tick)
          }),
      )
      await page.locator('.inline-link', { hasText: `Row ${LINK_TO}` }).click()
      await expect(page.locator('.hoist-title')).toHaveText(`Row ${LINK_TO}`)
      const frames = await sampled
      expect(frames.length).toBeGreaterThan(0)
      expect(frames.filter((t) => t !== 'none')).toEqual([])
    } finally {
      await ws.close()
    }
  })

  test(`the sticky trail names a row whose children are in view on a long page (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const parent = row(page, rowId(WITH_CHILDREN))
      await parent.locator('.outline-item-bullet').first().click()
      await expect(editor(page, 'Child 1')).toBeVisible()
      const top = await parent.evaluate((el) => {
        const inPage = <T>(v: T | null | undefined): T => {
          if (v === null || v === undefined) throw new Error('expected a value')
          return v
        }
        const scroller = inPage(el.closest<HTMLElement>('.app-main'))
        return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      })
      await scrollMainTo(page, top + 120)
      await expect(page.locator('.sticky-trail .crumb', { hasText: `Row ${WITH_CHILDREN}` })).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  // Select All reaches the rows the window leaves out (TASKS.md, Outliner;
  // docs/plans/select-all-windowed.md): every row of the page is selected,
  // a Delete takes them all and one undo brings them all back, and a copy
  // holds them all.
  test(`Select All on a windowed page selects every row, mounted or not, and Delete and Copy act on all of them (${N} rows)`, async () => {
    const ws = await launchWith(source(N))
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(editor(page, 'Row 1')).toBeVisible()
      expect(await mounted(page)).toBeLessThan(N / 2)
      await clickEnd(page, 'Row 1')
      // The row's text, then its siblings: the page's every row.
      await clickMenu(ws, 'Select All')
      await clickMenu(ws, 'Select All')
      await expect(row(page, rowId(1))).toHaveClass(/is-selected/)
      // The last row, mounted only once scrolled to, is selected too.
      await scrollToEnd(page, `Row ${N}`)
      await expect(row(page, rowId(N))).toHaveClass(/is-selected/)

      // Copy holds every row.
      await page.keyboard.press('ControlOrMeta+c')
      await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toContain(`Row ${N}`)
      const copied = await ws.app.evaluate(({ clipboard }) => clipboard.readText())
      expect(copied).toContain('Row 1\n')
      expect(copied).toContain(`Row ${N}`)
      expect(copied.match(/^\* Row \d+/gmu)?.length ?? 0).toBe(N - 1)

      // Delete takes them all, in one call, so the file has them gone
      // within the save's second and a little (the item of 2026-11-06:
      // 1,200 calls took ten seconds); one undo brings them all back, as
      // soon.
      const deleted = Date.now()
      await page.keyboard.press('Backspace')
      await expect.poll(() => readOrg(ws).includes('*** Row 1\n'), { timeout: 6000 }).toBe(false)
      console.log(`[windowed] ${N} rows deleted to the file in ${Date.now() - deleted} ms`)
      expect(readOrg(ws)).not.toContain(`*** Row ${N}\n`)
      const undone = Date.now()
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => readOrg(ws).includes(`*** Row ${N}\n`), { timeout: 6000 }).toBe(true)
      console.log(`[windowed] ${N} rows back in the file in ${Date.now() - undone} ms`)
      expect(readOrg(ws)).toContain('*** Row 1\n')
    } finally {
      await ws.close()
    }
  })
}
