// The drawn caret stands where the native caret would
// (docs/plans/u3c-drawn-caret.md). Each check paints the native caret red,
// hides the drawn one's paint (its box stays), finds the red pixels in a
// screenshot and compares centres: within a pixel and a half across, two
// down. The native caret is the glyph box tall and the drawn one its line,
// so their centres meet and their ends don't; the last test holds the drawn
// one to the selection band's height.
//
// The hard case is a soft wrap, where a line's end and the next line's
// start are one offset. Chromium puts the caret on the upper line after a
// click there, after Cmd+→, and after ↑/↓ land on that line's end; on the
// next line after anything else. The first test walks each of those.

import { expect, test } from '@playwright/test'
import { CLONE_ROW, gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

// Short words fill the first line; the long word can't fit on the second,
// so the second line ends short and its end is a wrap the arrows can land on.
const WORDS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'
const LONG = `${WORDS} ab cd ${'x'.repeat(48)} ${WORDS} ${WORDS}`
const ANT = 'aa000000-0000-4000-a000-0000000000a1'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${LONG}
*** Talk to [[id:${ANT}][António]] about it
*** António
${drawer(ANT)}*** Ideas
**** first idea
*** run ~npm install~ now
***
${drawer('00000000-0000-0000-0000-0000000000c2', ':KIND: code\n')}#+begin_src python
def greet(name):
    return name
#+end_src
*** Weekly sales 2026  :meeting:
`

async function paintNativeRed(page: Page) {
  await page.addStyleTag({
    content: `[data-caret-drawn] { caret-color: rgb(255, 0, 0) !important; caret-animation: manual !important; }
      .drawn-caret { visibility: hidden !important; }`,
  })
}

interface Bar { cx: number; cy: number }

async function drawnCaret(page: Page): Promise<Bar | null> {
  return page.evaluate(() => {
    const c = document.querySelector<HTMLElement>('.drawn-caret')
    if (!c || getComputedStyle(c).display === 'none') return null
    const r = c.getBoundingClientRect()
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
  })
}

/** The native caret's red pixels around the focused element. */
async function nativeCaret(page: Page): Promise<Bar | null> {
  const area = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    // The nearest box around it: a page's title stands in a run with no box
    // of its own (`.hoist-title-run`, display: contents, 2026-12-22), whose
    // rect is all zeros and sent the screenshot to the window's corner.
    let box: HTMLElement = el.parentElement ?? el
    while (box !== el && getComputedStyle(box).display === 'contents') box = box.parentElement ?? el
    const r = box.getBoundingClientRect()
    return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 4), width: r.width + 40, height: r.height + 8 }
  })
  // The native caret paints on the next frame; give it a few.
  for (let i = 0; i < 8; i++) {
    const png = await page.screenshot({ clip: area, caret: 'initial', scale: 'css' })
    const bar = await page.evaluate(async ({ b64, area }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const g = inPage(canvas.getContext('2d'))
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, img.width, img.height).data
      let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const k = (y * img.width + x) * 4
          if (inPage(d[k]) > 150 && inPage(d[k]) - inPage(d[k + 1]) > 40 && inPage(d[k]) - inPage(d[k + 2]) > 40) {
            x0 = Math.min(x0, x)
            x1 = Math.max(x1, x)
            y0 = Math.min(y0, y)
            y1 = Math.max(y1, y)
          }
        }
      }
      return x1 < 0 ? null : { cx: area.x + (x0 + x1 + 1) / 2, cy: area.y + (y0 + y1 + 1) / 2 }
    }, { b64: png.toString('base64'), area })
    if (bar) return bar
    await page.waitForTimeout(100)
  }
  return null
}

/** The drawn caret once it has held still for a moment. */
async function settledCaret(page: Page): Promise<Bar | null> {
  let drawn = await drawnCaret(page)
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(80)
    const now = await drawnCaret(page)
    const still = drawn !== null && now !== null && drawn.cx === now.cx && drawn.cy === now.cy
    drawn = now
    if (still) break
  }
  return drawn
}

async function expectAligned(page: Page, label: string) {
  // Rows may still be springing into place (a row that left closes its
  // space), so the drawn caret is read before the screenshot and after it,
  // and the pair counts only if the text stood still in between.
  let drawn: Bar | null = null
  let native: Bar | null = null
  for (let i = 0; i < 5; i++) {
    drawn = await settledCaret(page)
    native = await nativeCaret(page)
    const after = await drawnCaret(page)
    if (drawn && after && Math.abs(after.cx - drawn.cx) < 0.5 && Math.abs(after.cy - drawn.cy) < 0.5) break
  }
  expect(drawn, `${label}: a drawn caret`).not.toBeNull()
  expect(native, `${label}: a native caret`).not.toBeNull()
  expect(Math.abs(present(drawn).cx - present(native).cx), `${label}: across (drawn ${present(drawn).cx}, native ${present(native).cx})`).toBeLessThanOrEqual(1.5)
  expect(Math.abs(present(drawn).cy - present(native).cy), `${label}: down (drawn ${present(drawn).cy}, native ${present(native).cy})`).toBeLessThanOrEqual(2)
}

const editor = (page: Page, text: RegExp) => page.locator('.block-editor-input', { hasText: text }).first()

/** Put the caret at `offset` in the long row's text, as a program would. */
async function collapseAt(page: Page, offset: number) {
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage(document.querySelector<HTMLElement>('.block-editor-input'))
    el.focus()
    inPage(getSelection()).collapse(inPage(el.firstChild), offset)
  }, offset)
}

/** The long row's visual lines: each one's first offset, top and right edge. */
function linesOf(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage(document.querySelector<HTMLElement>('.block-editor-input'))
    const text = el.firstChild as Text
    const r = document.createRange()
    const lines: Array<{ start: number; top: number; right: number }> = []
    for (let i = 0; i < text.length; i++) {
      r.setStart(text, i)
      r.setEnd(text, i + 1)
      const b = inPage([...r.getClientRects()].find((q) => q.height > 0))
      const line = lines[lines.length - 1]
      if (!line || Math.abs(b.top - line.top) > 2) lines.push({ start: i, top: b.top, right: b.right })
      else line.right = b.right
    }
    return { lines, right: el.getBoundingClientRect().right }
  })
}

/**
 * The drawn caret's ends, then the selection band's over one character
 * beside it: selection painted green (code is coloured, some of it red),
 * its green rows found in a screenshot.
 */
async function caretAndBand(page: Page) {
  const caret = await settledCaret(page)
  expect(caret, 'a drawn caret').not.toBeNull()
  const box = await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const r = inPage(document.querySelector<HTMLElement>('.drawn-caret')).getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, cx: r.left + r.width / 2 }
  })
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const at = el.selectionEnd ?? 0
      if (at < el.value.length) el.setSelectionRange(at, at + 1)
      else el.setSelectionRange(at - 1, at)
    } else {
      const sel = inPage(getSelection())
      sel.modify('extend', 'forward', 'character')
      if (sel.isCollapsed) sel.modify('extend', 'backward', 'character')
    }
  })
  const area = { x: Math.max(0, box.cx - 14), y: Math.max(0, box.top - 14), width: 28, height: box.bottom - box.top + 28 }
  await page.waitForTimeout(100)
  const png = await page.screenshot({ clip: area, scale: 'css' })
  const band = await page.evaluate(async ({ b64, area }) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, img.width, img.height).data
    let y0 = Infinity, y1 = -1
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const k = (y * img.width + x) * 4
        if (inPage(d[k + 1]) > 200 && inPage(d[k]) < 60 && inPage(d[k + 2]) < 60) {
          y0 = Math.min(y0, y)
          y1 = Math.max(y1, y)
        }
      }
    }
    return y1 < 0 ? null : { top: area.y + y0, bottom: area.y + y1 + 1 }
  }, { b64: png.toString('base64'), area })
  return { caret: box, band }
}

async function expectBandTall(page: Page, label: string) {
  const { caret, band } = await caretAndBand(page)
  expect(band, `${label}: a selection band`).not.toBeNull()
  expect(Math.abs(caret.top - present(band).top), `${label}: top (caret ${caret.top}, band ${present(band).top})`).toBeLessThanOrEqual(1)
  expect(Math.abs(caret.bottom - present(band).bottom), `${label}: bottom (caret ${caret.bottom}, band ${present(band).bottom})`).toBeLessThanOrEqual(1)
}

test.describe('the drawn caret', () => {
  test('takes the native caret’s line at a soft wrap, gesture by gesture', async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, /^one two/).click()
      await paintNativeRed(page)
      const { lines, right } = await linesOf(page)
      expect(lines.length).toBeGreaterThanOrEqual(3)
      const [first, second, third] = lines as [typeof lines[0], typeof lines[0], typeof lines[0]]
      // The second line ends short, so ↓ from the first line's end lands on it.
      expect(second.right).toBeLessThan(first.right - 100)
      const wrap = second.start
      const endOfLine = (line: { top: number }) => page.mouse.click(right - 3, line.top + 9)

      await collapseAt(page, 5)
      await expectAligned(page, 'mid-line')
      await collapseAt(page, wrap)
      await expectAligned(page, 'placed at the wrap: the next line')
      await endOfLine(first)
      await expectAligned(page, 'a click past the line’s end: that line')
      await collapseAt(page, 5)
      await page.keyboard.press('ControlOrMeta+ArrowRight')
      await expectAligned(page, 'Cmd+→: the line’s end')
      await page.keyboard.press('ArrowRight')
      await expectAligned(page, '→ from the line’s end')
      await collapseAt(page, wrap - 1)
      await page.keyboard.press('ArrowRight')
      await expectAligned(page, '→ onto the wrap: the next line')
      await endOfLine(first)
      await page.keyboard.press('ArrowDown')
      await expectAligned(page, '↓ onto a short line’s end')
      await endOfLine(third)
      await page.keyboard.press('ArrowUp')
      await expectAligned(page, '↑ onto a short line’s end')
      await collapseAt(page, second.start + 2)
      await page.keyboard.press('ControlOrMeta+ArrowLeft')
      await expectAligned(page, 'Cmd+←: the line’s start')
      await page.keyboard.type('Hey')
      await expectAligned(page, 'typing')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Alt+ArrowLeft')
      await expectAligned(page, 'Opt+←')

      // A dead key's accent, as the Portuguese layout types é.
      const cdp = await page.context().newCDPSession(page)
      await collapseAt(page, 3)
      await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
      await expectAligned(page, 'during a composition')
      await cdp.send('Input.insertText', { text: 'é' })
      await expectAligned(page, 'after it')

      // A text selection shows no caret, as on the Mac.
      await page.keyboard.press('Shift+ArrowLeft')
      await expect.poll(() => drawnCaret(page)).toBeNull()
    } finally {
      await ws.close()
    }
  })

  test('stands where the native caret would beside a pill, in an empty row, the title, a note and fields', async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, /^Talk to/).click()
      await paintNativeRed(page)

      // Either side of an inline pill: no text node there to measure by.
      for (const side of [0, 1]) {
        await page.evaluate((side) => {
          const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
          const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith('Talk to')))
          inPage(getSelection()).collapse(el, [...el.childNodes].indexOf(inPage(el.querySelector('.inline-link'))) + side)
        }, side)
        await expectAligned(page, side === 0 ? 'before an inline pill' : 'after an inline pill')
      }

      // A note: a textarea, measured in a mirror.
      await editor(page, /^Ideas$/).click()
      await page.keyboard.press('Alt+Enter')
      await page.keyboard.type('a short note')
      await expectAligned(page, 'a note')

      // The hoisted title, at the title's size.
      await page.locator('.outline-item-row', { has: editor(page, /^Ideas$/) }).locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText('Ideas')
      await page.waitForTimeout(400)
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const t = inPage(document.querySelector<HTMLElement>('.hoist-title'))
        t.focus()
        inPage(getSelection()).collapse(inPage(t.firstChild), 2)
      })
      await expectAligned(page, 'the hoisted title')

      // Fields: the search box, the tag input and a picker's search.
      await page.keyboard.press('ControlOrMeta+f')
      await expect(page.locator('.global-search-input')).toBeFocused()
      await page.keyboard.type('coisas')
      await page.keyboard.press('ArrowLeft')
      await expectAligned(page, 'the search box')
      await page.keyboard.press('Escape')

      await editor(page, /^first idea$/).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Add tag' }).click()
      await expect(page.locator('.block-tag-input')).toBeFocused()
      await page.keyboard.type('tri')
      await expectAligned(page, 'the tag input')
      await page.keyboard.press('Escape')

      await editor(page, /^first idea$/).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
      await expect(page.locator('.picker-search')).toBeFocused()
      await page.keyboard.type('Ide')
      await expectAligned(page, 'a picker’s search')
      await page.keyboard.press('Escape')

      // An empty row has no text to measure at all.
      await editor(page, /^first idea$/).click()
      await page.keyboard.press('ControlOrMeta+ArrowRight')
      await page.keyboard.press('Enter')
      await expectAligned(page, 'an empty row')
    } finally {
      await ws.close()
    }
  })

  test('a pill’s caret stands in its slot, clear of the pill', async () => {
    const ws = await launchWith(CLONE_ROW)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, /^mais coisas$/).click()
      await page.keyboard.press('ArrowUp')
      const widget = page.locator('.pill-widget').first()
      await expect(widget).toBeFocused()

      const geometry = () =>
        page.evaluate(() => {
          const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
          const w = document.activeElement as HTMLElement
          const pill = inPage(w.querySelector('.clone-pill')).getBoundingClientRect()
          const c = inPage(document.querySelector<HTMLElement>('.drawn-caret')).getBoundingClientRect()
          return { slot: w.dataset.slot, caretLeft: c.left, caretRight: c.right, pillLeft: pill.left, pillRight: pill.right }
        })

      // The slot changes a frame before the caret is drawn there, hidden
      // meanwhile (never at the window's corner), so both are waited for.
      await expect.poll(async () => (await geometry()).slot).toBe('caretRight')
      await expect.poll(async () => {
        const g = await geometry()
        return g.caretRight > 0 && g.caretLeft > g.pillRight + 1
      }).toBe(true)

      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowLeft')
      await expect.poll(async () => (await geometry()).slot).toBe('caretLeft')
      await expect.poll(async () => {
        const g = await geometry()
        return g.caretRight > 0 && g.caretRight < g.pillLeft - 1
      }).toBe(true)

      // Selected, the pill is the selection, and no caret shows.
      await page.keyboard.press('ArrowRight')
      await expect(page.locator('.drawn-caret')).toBeHidden()
    } finally {
      await ws.close()
    }
  })

  test('never shows at a row’s start on its way to the column ↑/↓ land on', async () => {
    // A row reached by ↑/↓ takes focus with the selection at its start, and
    // its caret is placed a frame later (a recording, 2026-10-05).
    const ws = await launchWith(`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** Row one\n*** Row two\n*** Row three\n`)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, /^Row two$/).click()
      await page.keyboard.press('ControlOrMeta+ArrowRight')
      await page.waitForTimeout(300)

      // After each paint, read where the caret was drawn.
      await page.evaluate(() => {
        const w = window as unknown as { painted: Array<{ atStart: boolean }> }
        w.painted = []
        const channel = new MessageChannel()
        channel.port1.onmessage = () => {
          const c = document.querySelector<HTMLElement>('.drawn-caret')
          const el = document.activeElement as HTMLElement | null
          if (!c || !el?.isContentEditable || getComputedStyle(c).display === 'none') return
          const caret = c.getBoundingClientRect()
          const r = document.createRange()
          r.selectNodeContents(el)
          const text = r.getBoundingClientRect()
          w.painted.push({ atStart: Math.abs(caret.left + caret.width / 2 - text.left) < 2 })
        }
        const tick = () => {
          channel.port2.postMessage(0)
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press(i % 2 === 0 ? 'ArrowUp' : 'ArrowDown')
        await page.waitForTimeout(120)
      }
      const painted = await page.evaluate(() => (window as unknown as { painted: Array<{ atStart: boolean }> }).painted)
      expect(painted.length).toBeGreaterThan(30)
      expect(painted.filter((f) => f.atStart)).toHaveLength(0)
    } finally {
      await ws.close()
    }
  })

  test('rides its row through Tab’s slide and through a scroll', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => `*** Row number ${i + 1}\n`).join('')
    const ws = await launchWith(`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, /^Row number 3$/).click()
      await page.waitForTimeout(300)

      // Each frame: the caret's centre against the selection's box.
      const sample = (ms: number) =>
        page.evaluate((ms) => new Promise<Array<{ dx: number; dy: number; top: number }>>((resolve) => {
          const out: Array<{ dx: number; dy: number; top: number }> = []
          const t0 = performance.now()
          const tick = () => {
            const c = document.querySelector<HTMLElement>('.drawn-caret')
            const sel = getSelection()
            if (c && sel?.focusNode && sel.isCollapsed) {
              const r = document.createRange()
              r.setStart(sel.focusNode, sel.focusOffset)
              r.collapse(true)
              const b = [...r.getClientRects()].filter((q) => q.height > 0).pop()
              const cr = c.getBoundingClientRect()
              if (b) out.push({ dx: cr.left + cr.width / 2 - b.left, dy: cr.top + cr.height / 2 - (b.top + b.height / 2), top: b.top })
            }
            if (performance.now() - t0 < ms) requestAnimationFrame(tick)
            else resolve(out)
          }
          requestAnimationFrame(tick)
        }), ms)

      const tab = sample(600)
      await page.keyboard.press('Tab')
      const slid = await tab
      expect(slid.length).toBeGreaterThan(10)
      for (const f of slid) {
        expect(Math.abs(f.dx)).toBeLessThanOrEqual(1)
        expect(Math.abs(f.dy)).toBeLessThanOrEqual(1)
      }

      const scroll = sample(700)
      for (let i = 0; i < 6; i++) {
        await page.mouse.wheel(0, 60)
        await page.waitForTimeout(60)
      }
      const scrolled = await scroll
      expect(new Set(scrolled.map((f) => Math.round(f.top))).size).toBeGreaterThan(1)
      for (const f of scrolled) {
        expect(Math.abs(f.dx)).toBeLessThanOrEqual(1)
        expect(Math.abs(f.dy)).toBeLessThanOrEqual(1)
      }
    } finally {
      await ws.close()
    }
  })

  test('is as tall as the selection band, on a row, beside a pill, in code, a note, the title and a field', async () => {
    const ws = await launchWith(ORG)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await page.addStyleTag({ content: '::selection { background: rgb(0, 255, 0) !important; }' })

      // The long row's second line.
      await editor(page, /^one two/).click()
      const { lines } = await linesOf(page)
      await collapseAt(page, present(lines[1]).start + 4)
      await expectBandTall(page, 'a wrapped row')

      // Just after an inline pill.
      await editor(page, /^Talk to/).click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith('Talk to')))
        inPage(getSelection()).collapse(el, [...el.childNodes].indexOf(inPage(el.querySelector('.inline-link'))) + 1)
      })
      await expectBandTall(page, 'after an inline pill')

      // A tagged row, whose text runs inline with its chips.
      await editor(page, /^Weekly sales/).click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith('Weekly sales')))
        inPage(getSelection()).collapse(inPage(el.firstChild), 3)
      })
      await expectBandTall(page, 'a tagged row')

      // Inside inline code, set in another face on the row's lines.
      await editor(page, /^run /).click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const code = inPage(document.querySelector('code.inline-code'))
        const text = inPage([...code.childNodes].find((n) => n.nodeType === Node.TEXT_NODE))
        inPage(getSelection()).collapse(text, 2)
      })
      await expectBandTall(page, 'inline code')

      // A code block's second line, at its own line height.
      await page.locator('.block-editor-input[data-code]').click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const el = inPage(document.querySelector<HTMLElement>('.block-editor-input[data-code]'))
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let text: Node | null
        while ((text = walk.nextNode()) && !inPage(text.textContent).includes('return'));
        inPage(getSelection()).collapse(inPage(text), inPage(inPage(text).textContent).indexOf('return') + 8)
      })
      await expectBandTall(page, 'a code block')

      // A note.
      await editor(page, /^Ideas$/).click()
      await page.keyboard.press('Alt+Enter')
      await page.keyboard.type('a short note')
      await page.keyboard.press('ArrowLeft')
      await expectBandTall(page, 'a note')

      // The hoisted title.
      await page.locator('.outline-item-row', { has: editor(page, /^Ideas$/) }).locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText('Ideas')
      await page.waitForTimeout(400)
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const t = inPage(document.querySelector<HTMLElement>('.hoist-title'))
        t.focus()
        inPage(getSelection()).collapse(inPage(t.firstChild), 2)
      })
      await expectBandTall(page, 'the hoisted title')

      // The search box.
      await page.keyboard.press('ControlOrMeta+f')
      await expect(page.locator('.global-search-input')).toBeFocused()
      await page.keyboard.type('coisas')
      await page.keyboard.press('ArrowLeft')
      await expectBandTall(page, 'the search box')
    } finally {
      await ws.close()
    }
  })
})

// A link picked from the @ menu at a row's end leaves an empty text node
// after it, and the caret past the link stands after that node, on the
// editor itself. Measured by that neighbour alone it had no box, and was
// drawn at the row's start; the arrows then seemed to do nothing, and so
// did a click right of the link (TASKS.md, CRITICAL, 2026-10-11).
test('the caret after a link picked at a row\'s end stands after the link', async () => {
  const CLARA = 'aa000000-0000-4000-a000-0000000000b1'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Clara
${drawer(CLARA)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Calendar')
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.type('text @Clara', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item').first()).toContainText('Clara')
    await page.keyboard.press('Enter')
    const editor = page.locator('.block-editor-input', { hasText: /^text/ }).first()
    const link = editor.locator('.inline-link')
    await expect(link).toHaveText('Clara')
    const stands = async () => {
      const bar = await drawnCaret(page)
      const box = present(await link.boundingBox())
      return bar !== null && Math.abs(bar.cx - (box.x + box.width)) < 3
    }
    // Right after the pick, and after walking to it from the row's start.
    await expect.poll(stands).toBe(true)
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
    await expect.poll(stands).toBe(true)
    // A click right of the link puts it there too.
    const box = present(await editor.boundingBox())
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2)
    await expect.poll(stands).toBe(true)
  } finally {
    await ws.close()
  }
})
