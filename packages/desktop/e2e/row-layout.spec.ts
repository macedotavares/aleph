// A row's tags follow its text's last word, inline, and wrap with it, each on
// its own (TASKS.md, Outliner: the Inbox of 2026-10-29, tags at the row text's
// end, inline, and the answers of 2026-10-29 and 2026-11-13). While you type they follow the last
// word at every key, in the frame the text changes, and a click into or out
// of a row moves nothing. A click on the blank after them puts the caret at
// the text's end; the caret never stands after a tag; ↓ from the text's last
// line goes to the next row though tags wrapped below it; a drag across the
// text selects no tag. The task count, the reference count and a sorted
// list's values keep the row's right edge.
//
// It replaces the layout of 2026-09-26 to 2026-10-24: the tags pushed right
// in a column of their own, the text keeping two thirds of the row.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { inkIn, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Weekly sales 2026  :meeting:
${drawer('aa000000-0000-4000-a000-0000000000f1')}*** A much longer row whose words run past the end of the first line and onto a second one, as notes often do  :meeting:project:
${drawer('aa000000-0000-4000-a000-0000000000f2')}*** Many tags  :meeting:project:important:review:discussion:planning:research:writing:travel:reading:
${drawer('aa000000-0000-4000-a000-0000000000f3')}***   :idea:
${drawer('aa000000-0000-4000-a000-0000000000f4')}*** TODO A short task  :meeting:project:
${drawer('aa000000-0000-4000-a000-0000000000f5')}*** A plain row
${drawer('aa000000-0000-4000-a000-0000000000f6')}`

const rowOf = (page: Page, text: string) => page.locator('.outline-item-row', { hasText: text }).first()
const editorOf = (row: Locator) => row.locator('.block-editor-input')
const chips = (row: Locator) => row.locator('.block-title-cell .block-tags-inline > .block-tag')

/** The text's lines, as the range over its characters draws them: each line's left, right, top and bottom. */
const textLines = (row: Locator) => editorOf(row).evaluate((el) => {
  const r = document.createRange()
  r.selectNodeContents(el)
  const lines: Array<{ left: number; right: number; top: number; bottom: number }> = []
  for (const b of r.getClientRects()) {
    if (b.width === 0) continue
    const line = lines.find((l) => Math.abs(l.top - b.top) < 4)
    if (line) { line.left = Math.min(line.left, b.left); line.right = Math.max(line.right, b.right) }
    else lines.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom })
  }
  return lines.sort((a, b) => a.top - b.top)
})

const caretAtEnd = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null
  const sel = getSelection()
  if (el === null || !el.classList.contains('block-editor-input') || sel === null || sel.focusNode === null) return null
  const r = document.createRange()
  r.selectNodeContents(el)
  r.setStart(sel.focusNode, sel.focusOffset)
  return { text: el.textContent, atEnd: r.toString() === '' }
})

test.describe('a row’s tags follow its text', () => {
  test('after the last word, wrapping with it, each on its own, a wrapped tag at the text’s edge, and no line taller', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      // The long row: its tags on its text's last line, right after the last word.
      const long = rowOf(page, 'A much longer row')
      await expect(chips(long)).toHaveCount(2)
      const lines = await textLines(long)
      expect(lines.length).toBe(2)
      const last = present(lines[1])
      const first = present(await chips(long).first().boundingBox())
      const mid = first.y + first.height / 2
      expect(mid).toBeGreaterThan(last.top)
      expect(mid).toBeLessThan(last.bottom)
      expect(first.x - last.right).toBeGreaterThan(2)
      expect(first.x - last.right).toBeLessThan(7)

      // Many tags: they wrap one by one, a wrapped one starting at the text's left edge.
      const many = rowOf(page, 'Many tags')
      const text = present((await textLines(many))[0])
      const boxes = await chips(many).evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y } }))
      const rows = [...new Set(boxes.map((b) => Math.round(b.y)))]
      expect(rows.length).toBeGreaterThan(1)
      const wrapped = present(boxes.find((b) => Math.round(b.y) === rows[1]))
      expect(Math.abs(wrapped.x - text.left)).toBeLessThanOrEqual(1)

      // A row with its tags on one line stands as tall as a plain row.
      const plain = present(await rowOf(page, 'A plain row').boundingBox()).height
      expect(Math.abs(present(await rowOf(page, 'Weekly sales').boundingBox()).height - plain)).toBeLessThanOrEqual(0.5)
      // A task's tags beside its text.
      const task = rowOf(page, 'A short task')
      const taskText = present((await textLines(task))[0])
      const taskChip = present(await chips(task).first().boundingBox())
      expect(taskChip.y + taskChip.height / 2).toBeLessThan(taskText.bottom)
      expect(taskChip.x).toBeGreaterThan(taskText.right)
    } finally {
      await ws.close()
    }
  })

  // The alignment rule (the note of 2026-10-28): a mark beside text is
  // measured by its ink against a run with no ascender or descender. The
  // chip's wash fills its box.
  test('a chip stands centred on its text’s line, in both themes', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    try {
      await gotoSection(page, 'Notebook')
      const row = rowOf(page, 'Weekly sales')
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
        const digits = await textInk(page, editorOf(row), '2026')
        const chip = present(await chips(row).first().boundingBox())
        const off = chip.y + chip.height / 2 - (digits.top + digits.bottom) / 2
        expect(Math.abs(off), `${theme}: ${off}`).toBeLessThanOrEqual(0.75)
      }
    } finally {
      await page.evaluate((t) => {
        if (t === null) document.documentElement.removeAttribute('data-theme')
        else document.documentElement.setAttribute('data-theme', t)
      }, before)
      await ws.close()
    }
  })

  test('typing moves them with the last word in the frame it lands, and a click into the row and out moves nothing', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      const row = rowOf(page, 'Weekly sales')
      const chip = chips(row).first()
      const resting = present(await chip.boundingBox())
      // Into the row, at its end.
      const lines = await textLines(row)
      await page.mouse.click(present(lines[0]).right - 2, present(lines[0]).top + 8)
      await expect.poll(async () => (await caretAtEnd(page))?.text).toBe('Weekly sales 2026')
      await page.keyboard.press('End')
      expect(await chip.boundingBox()).toEqual(resting)

      // Each frame while typing: the chip just after the last word, on its line.
      const frames = page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise<Array<{ gap: number; text: string }>>((resolve) => {
        const out: Array<{ gap: number; text: string }> = []
        const el = document.activeElement as HTMLElement
        const tag = inPage(inPage(el.closest('.block-title-cell')).querySelector('.block-tag'))
        const start = performance.now()
        const tick = () => {
          const r = document.createRange()
          r.selectNodeContents(el)
          const rects = [...r.getClientRects()].filter((b) => b.width > 0)
          const end = inPage(rects[rects.length - 1])
          const t = tag.getBoundingClientRect()
          const sameLine = t.top + t.height / 2 > end.top && t.top + t.height / 2 < end.bottom
          out.push({ gap: sameLine ? t.left - end.right : t.left - inPage(rects[0]).left, text: el.textContent ?? '' })
          if (performance.now() - start < 1500) requestAnimationFrame(tick)
          else resolve(out)
        }
        requestAnimationFrame(tick)
      }) })
      await page.keyboard.type(' and the long agenda that runs on past the edge', { delay: 20 })
      const seen = await frames
      expect(seen.length).toBeGreaterThan(10)
      // On the last word's line, 4px after it; or wrapped, at the text's edge.
      for (const f of seen) expect(f.gap === 0 || (f.gap > 2 && f.gap < 7) || Math.abs(f.gap) <= 1, JSON.stringify(f)).toBe(true)
      expect(present(seen[seen.length - 1]).text).toContain('past the edge')

      // Out of the row: nothing moves.
      const typed = present(await chip.boundingBox())
      await page.keyboard.press('Escape')
      await expect(editorOf(row)).not.toBeFocused()
      expect(await chip.boundingBox()).toEqual(typed)
    } finally {
      await ws.close()
    }
  })

  test('a click on the blank after the tags puts the caret at the text’s end, and ↓ from the last line goes to the next row', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      const row = rowOf(page, 'Weekly sales')
      const chip = present(await chips(row).first().boundingBox())
      const cell = present(await row.locator('.block-title-cell').boundingBox())
      await page.mouse.click(cell.x + cell.width - 6, chip.y + chip.height / 2)
      await expect.poll(() => caretAtEnd(page)).toEqual({ text: 'Weekly sales 2026', atEnd: true })

      // Many tags: its tags wrapped below its text; ↓ from the text leaves the row.
      const many = rowOf(page, 'Many tags')
      await editorOf(many).click()
      await page.keyboard.press('ArrowDown')
      await expect(page.locator('.block-editor-input:focus')).toHaveText('')
      // The empty row: typed into, its text before its tag.
      await page.keyboard.type('Novo')
      const empty = page.locator('.outline-item-row', { has: page.locator('.block-editor-input:focus') })
      const words = present((await textLines(empty))[0])
      const tag = present(await chips(empty).first().boundingBox())
      expect(tag.x).toBeGreaterThan(words.right)
    } finally {
      await ws.close()
    }
  })

  test('an empty tagged row takes the caret on a click beside its tag, and a drag across a row’s text selects no tag', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      const empty = page.locator('.outline-item-row', { has: page.locator('.block-tag', { hasText: 'idea' }) }).first()
      const cell = present(await empty.locator('.block-title-cell').boundingBox())
      await page.mouse.click(cell.x + cell.width - 6, cell.y + cell.height / 2)
      await expect(editorOf(empty)).toBeFocused()
      await page.keyboard.type('Ola')
      await expect(editorOf(empty)).toHaveText('Ola')
      await page.keyboard.press('Escape')

      const row = rowOf(page, 'Weekly sales')
      const lines = await textLines(row)
      const chip = present(await chips(row).first().boundingBox())
      await page.mouse.move(present(lines[0]).left + 2, present(lines[0]).top + 8)
      await page.mouse.down()
      await page.mouse.move(chip.x + chip.width + 20, chip.y + chip.height / 2, { steps: 8 })
      await page.mouse.up()
      const sel = await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const s = inPage(getSelection())
        const tags = [...document.querySelectorAll('.block-tag')]
        return { text: s.toString(), tagged: tags.some((t) => s.containsNode(t, true)) }
      })
      expect(sel.tagged).toBe(false)
      expect(sel.text).not.toContain('meeting')
    } finally {
      await ws.close()
    }
  })

  // The Inbox of 2026-11-15: in an empty tagged row the caret stood on the
  // chip's left edge, the chip's space dropped at the line's start; after
  // text it stands a space before it. The drawn caret and the chip's wash are
  // solid, so their boxes are their ink across.
  test('the caret stands as far from the first tag in an empty row as after text, emptied by typing too', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      // Read once the caret stands where the selection is: it's placed a frame after.
      const gap = async (row: Locator) => {
        await expect(page.locator('.drawn-caret:not([data-off])')).toBeVisible()
        const textEnd = (await textLines(row)).at(-1)?.right ?? null
        const caret = async () => present(await page.locator('.drawn-caret').boundingBox())
        await expect.poll(async () => textEnd === null || Math.abs((await caret()).x + 1.25 - textEnd) < 2).toBe(true)
        // An empty row has no text to tell the caret's new place from its old
        // one (a row just emptied still held the typed letter's place, 8.1px
        // right, until the measure the text change schedules for the next
        // frame, which runs before that frame paints): read it once two
        // frames have passed and two reads a frame apart agree.
        const frame = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => { r() }))))
        await frame()
        let before = (await caret()).x
        await expect
          .poll(async () => {
            await frame()
            const now = (await caret()).x
            const still = now === before
            before = now
            return still
          })
          .toBe(true)
        const chip = present(await chips(row).first().boundingBox())
        const c = await caret()
        return chip.x - (c.x + c.width)
      }
      const typed = rowOf(page, 'Weekly sales')
      await editorOf(typed).click()
      await page.keyboard.press('ControlOrMeta+ArrowRight')
      await expect.poll(() => caretAtEnd(page)).toMatchObject({ atEnd: true })
      const afterText = await gap(typed)
      expect(afterText).toBeGreaterThan(1)

      const empty = page.locator('.outline-item-row', { has: page.locator('.block-tag', { hasText: 'idea' }) }).first()
      const cell = present(await empty.locator('.block-title-cell').boundingBox())
      await page.mouse.click(cell.x + cell.width - 6, cell.y + cell.height / 2)
      await expect(editorOf(empty)).toBeFocused()
      expect(Math.abs((await gap(empty)) - afterText)).toBeLessThanOrEqual(0.75)
      // Emptied by typing: a letter typed and taken back.
      await page.keyboard.type('a')
      await page.keyboard.press('Backspace')
      await expect(editorOf(empty)).toHaveText('')
      expect(Math.abs((await gap(empty)) - afterText)).toBeLessThanOrEqual(0.75)
    } finally {
      await ws.close()
    }
  })

  // The text runs inline with its chips, so its editor's box is only its
  // glyphs: read as its line's top, it stood the caret half the leading low,
  // 1.25px below the chip (the note of 2026-11-15, a screenshot of an
  // empty task row).
  test('the caret centres on its chip and its bullet in a tagged row, with text, empty, and a task', async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      const centre = (i: { top: number; bottom: number }) => (i.top + i.bottom) / 2
      const check = async (row: Locator, label: string) => {
        await expect(page.locator('.drawn-caret:not([data-off])')).toBeVisible()
        await page.waitForTimeout(100)
        const c = present(await page.locator('.drawn-caret').boundingBox())
        const caret = present(await inkIn(page, { x: c.x - 2, y: c.y - 3, width: c.width + 4, height: c.height + 6 }))
        // The chip's fill differs from the page by little: a low threshold.
        const b = present(await chips(row).first().boundingBox())
        const chip = present(await inkIn(page, { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 }, 12))
        const g = present(await row.locator('.outline-item-bullet > *').first().boundingBox())
        const bullet = present(await inkIn(page, { x: g.x - 1, y: g.y - 1, width: g.width + 2, height: g.height + 2 }, 30))
        expect(Math.abs(centre(caret) - centre(chip)), `${label}: caret ${centre(caret)}, chip ${centre(chip)}`).toBeLessThanOrEqual(0.75)
        expect(Math.abs(centre(caret) - centre(bullet)), `${label}: caret ${centre(caret)}, bullet ${centre(bullet)}`).toBeLessThanOrEqual(0.75)
      }
      const typed = rowOf(page, 'Weekly sales')
      await editorOf(typed).click()
      await page.keyboard.press('ControlOrMeta+ArrowRight')
      await check(typed, 'with text')

      const task = rowOf(page, 'A short task')
      await editorOf(task).click()
      await check(task, 'a task')

      const empty = page.locator('.outline-item-row', { has: page.locator('.block-tag', { hasText: 'idea' }) }).first()
      const cell = present(await empty.locator('.block-title-cell').boundingBox())
      await page.mouse.click(cell.x + cell.width - 6, cell.y + cell.height / 2)
      await expect(editorOf(empty)).toBeFocused()
      await check(empty, 'empty')
    } finally {
      await ws.close()
    }
  })
})
