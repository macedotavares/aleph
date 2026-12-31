// A row with an icon or a task's box before its text reads as one paragraph (#2363), as a page's title does (#2221,
// page-title-wrap.spec.ts): its first line stands beside the mark, a wrapped line starts under it, and the bullet
// keeps its column. The caret walks the lines by a press, the line keys and the arrows, in the main outline and the
// side pane, and the marks still take their presses.

import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { lineEndKey, lineStartKey } from './line-keys.js'
import { centreBelow, elementInk, inkIn, textInk } from './ink.js'

const id = (n: number) => `rw000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const HOST = id(1)
const PLAIN = id(2)
const ICON = id(3)
const TASK = id(4)
const BOTH = id(5)
const TAGGED = id(6)
const CLONE = id(7)
const LONG_WORD = id(8)
const SHORT = id(9)
const SHORT_TASK = id(10)
const FORMULA = id(11)
const LINKED = id(12)
const AFTER = id(13)
const FILE = id(14)
const SOUNDINGS = `${'soundings-of-the-outer-harbour-'.repeat(4)}1931.txt`

const WORDS =
  'for the long walk round the northern headland and back, with every harbour, slipway and landing stage that the old keepers wrote down, and the tide each one can be reached on in winter and in summer'
const row = (title: string, at: string, extra = '') => `**** ${title}\n${drawer(at, extra)}`
const LAMP = ':ICON: 🏮\n'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour
${drawer(HOST)}${row(`Plain ${WORDS}`, PLAIN)}${row(`Tide tables ${WORDS}`, ICON, LAMP)}${row(`TODO Tar the hulls ${WORDS}`, TASK)}${row(`TODO Tally the nets ${WORDS}`, BOTH, LAMP)}${row(`Tidal pools ${WORDS}  :coast:winter:`, TAGGED, LAMP)}**** [[id:${CLONE}][Trawlers ${WORDS}]]
${row(`TODO ${'Photosynthesising'.repeat(12)}`, LONG_WORD, LAMP)}${row('Tides', SHORT, LAMP)}${row('TODO Tides', SHORT_TASK)}${row(`Total of the pledges gathered along the quay during the long spring campaign and the short one that followed it in the autumn of that same year =SUM(1, 2)`, FORMULA, `:KIND: formula\n${LAMP}`)}${row(`The keepers met [[id:${SHORT}][the harbour master]] ${WORDS}`, LINKED, LAMP)}${row(`[[file:assets/${SOUNDINGS}][${SOUNDINGS}]] beside the chart`, FILE, LAMP)}${row('After', AFTER)}*** Store
${drawer(id(20))}${row(`Trawlers ${WORDS}`, CLONE, LAMP)}`

const SIDEBAR = 220
const COLUMNS = [360, 880]
const MAIN = '.app-main:not(.app-main--side)'
const PANE = '.side-pane .app-main'

const WRAPPED = [
  ['icon', ICON],
  ['task', TASK],
  ['task and icon', BOTH],
  ['tagged', TAGGED],
  ['clone', CLONE],
  ['long first word', LONG_WORD],
  ['formula', FORMULA],
  ['linked', LINKED],
] as const

const rowSel = (at: string, of = MAIN) => `${of} .outline-item-row[data-row-block-id="${at}"]`

async function columnOf(ws: Workspace, column: number, height = 1600): Promise<void> {
  const to = SIDEBAR + column
  await ws.app.evaluate(
    ({ BrowserWindow }, [w, h]) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(w ?? 0, h ?? 0)
    },
    [to, height],
  )
  await expect.poll(() => ws.page.evaluate(() => window.innerWidth)).toBe(to)
  await ws.page.waitForTimeout(600)
}

async function openHost(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await page
    .locator(`${rowSel(HOST)} .outline-item-bullet`)
    .first()
    .dblclick()
  await expect(page.locator(`${MAIN} .hoist-title-wrapper`)).toHaveCount(1)
  await expect(page.locator(rowSel(AFTER))).toHaveCount(1)
  await page.waitForTimeout(800)
}

async function theme(page: Page, to: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme: to })
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, to)
  await page.waitForTimeout(300)
}

async function shoot(page: Page, name: string): Promise<void> {
  const shots = process.env['E2E_SHOTS']
  if (shots !== undefined) await page.screenshot({ path: join(shots, `row-${name}.png`) })
}

/** The lines of a row's text, and the boxes of its bullet and its marks. */
const measure = (page: Page, at: string, of = MAIN) =>
  page.evaluate(
    (selector) => {
      const el = document.querySelector<HTMLElement>(selector)
      const cell = el?.querySelector<HTMLElement>('.block-title-cell')
      const text =
        cell?.querySelector<HTMLElement>('.formula-rest') ??
        cell?.querySelector<HTMLElement>('.clone-pill') ??
        cell?.querySelector<HTMLElement>('.block-editor-input')
      if (!el || !cell || !text) throw new Error('no row')
      const box = (of: Element | null) => {
        if (of === null) return null
        const b = of.getBoundingClientRect()
        return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }
      }
      const lines: Array<{ left: number; right: number; top: number; bottom: number }> = []
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects()) {
          if (r.width === 0) continue
          const line = lines.find((l) => Math.abs(l.top - r.top) < r.height / 2)
          if (line === undefined) lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
          else Object.assign(line, { left: Math.min(line.left, r.left), right: Math.max(line.right, r.right) })
        }
      }
      return {
        lines: lines.sort((a, b) => a.top - b.top),
        bullet: box(el.querySelector('.outline-item-bullet')),
        box: box(el.querySelector('.task-checkbox')),
        icon: box(el.querySelector('.node-icon--row')),
        cell: box(cell),
        row: box(el),
      }
    },
    rowSel(at, of),
  )

type Measured = Awaited<ReturnType<typeof measure>>
const leftOf = (at: Measured): number => (at.box ?? present(at.icon)).x

/** The first line stands past the marks, every later one starts under the first of them, and the bullet stands left of both. */
async function holdFlush(page: Page, name: string, at: string, of = MAIN): Promise<void> {
  await page.locator(rowSel(at, of)).evaluate((el) => {
    el.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(80)
  const m = await measure(page, at, of)
  const left = leftOf(m)
  expect(m.lines.length, `${name}: the text wraps`).toBeGreaterThan(1)
  const first = present(m.lines[0])
  for (const mark of [m.box, m.icon]) {
    if (mark === null) continue
    expect(mark.y + mark.h / 2, `${name}: the mark is on the first line`).toBeGreaterThan(first.top)
    expect(mark.y + mark.h / 2, `${name}: the mark is on the first line`).toBeLessThan(first.bottom)
  }
  const room = first.left - present(m.icon ?? m.box).r
  expect(Math.abs(room - (m.icon === null ? 6 : 4)), `${name}: the first word follows the mark`).toBeLessThanOrEqual(0.5)
  expect(present(m.bullet).r, `${name}: the bullet keeps its column`).toBeLessThanOrEqual(left)
  for (const [i, line] of m.lines.slice(1).entries()) {
    expect(Math.abs(line.left - left), `${name}: line ${i + 2} starts under the mark`).toBeLessThanOrEqual(0.5)
    // A space at a line's end hangs past it.
    expect(line.right, `${name}: line ${i + 2} stays in the row`).toBeLessThanOrEqual(present(m.cell).r + 6)
    const ink = present(await inkIn(page, { x: left - 6, y: line.top, width: 30, height: line.bottom - line.top }))
    expect(ink.left - left, `${name}: line ${i + 2}'s first letter`).toBeGreaterThanOrEqual(-1)
    expect(ink.left - left, `${name}: line ${i + 2}'s first letter`).toBeLessThanOrEqual(2.5)
  }
}

test('a wrapped row starts its later lines under its icon or box, at two widths, in both themes, and in the side pane', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await columnOf(ws, 880)
    await openHost(page)
    for (const column of COLUMNS) {
      await columnOf(ws, column)
      const plain = present((await measure(page, PLAIN)).lines[0])
      for (const t of ['light', 'dark'] as const) {
        await theme(page, t)
        await page.mouse.move(2, 1200)
        await shoot(page, `${String(column)}-${t}`)
        for (const [name, at] of WRAPPED) {
          if ((await measure(page, at)).lines.length < 2 && column === 880) continue
          await holdFlush(page, `${String(column)} ${name} ${t}`, at)
        }
        // A one-line row: the mark stands where a plain row's text starts, and the word after it on its line.
        for (const at of [SHORT, SHORT_TASK]) {
          await page.locator(rowSel(at)).evaluate((el) => {
            el.scrollIntoView({ block: 'center' })
          })
          const m = await measure(page, at)
          expect(m.lines).toHaveLength(1)
          expect(leftOf(m) - plain.left).toBeCloseTo(at === SHORT ? 0 : 2, 0)
          expect(present(m.lines[0]).left - present(m.icon ?? m.box).r).toBeCloseTo(at === SHORT ? 4 : 6, 0)
          const mark = await elementInk(page, page.locator(`${rowSel(at)} :is(.task-checkbox, .node-icon--row)`), 0)
          const off = centreBelow(mark, await textInk(page, page.locator(`${rowSel(at)} .block-editor-input`), 'T'))
          console.log(column, t, at === SHORT ? 'icon' : 'box', 'below the capitals', off.toFixed(2))
          expect(Math.abs(off)).toBeLessThanOrEqual(process.platform === 'darwin' ? 0.75 : 2.5)
        }
      }
      await theme(page, 'light')
      // A long file's chip keeps beside the icon.
      const chip = present(await page.locator(`${rowSel(FILE)} .file-chip`).boundingBox())
      const lamp = present(await page.locator(`${rowSel(FILE)} .node-icon--row`).boundingBox())
      expect(chip.x, `${String(column)}: the chip follows the icon`).toBeGreaterThanOrEqual(lamp.x + lamp.width)
      expect(Math.abs(chip.y + chip.height / 2 - (lamp.y + lamp.height / 2)), `${String(column)}: the chip is on the icon's line`).toBeLessThan(6)
      // A clone opened for editing keeps its words where they stood.
      const rest = await measure(page, CLONE)
      const first = present(rest.lines[0])
      await page.mouse.dblclick(first.left + 60, (first.top + first.bottom) / 2)
      await expect(page.locator(`${rowSel(CLONE)} .block-editor-input`)).toBeFocused()
      await page.waitForTimeout(300)
      const edited = await measure(page, CLONE)
      expect(edited.lines).toHaveLength(rest.lines.length)
      for (const [i, line] of rest.lines.entries()) {
        expect(Math.abs(present(edited.lines[i]).left - line.left), `${String(column)}: line ${i + 1} of the clone`).toBeLessThanOrEqual(0.5)
        expect(Math.abs(present(edited.lines[i]).top - line.top), `${String(column)}: line ${i + 1} of the clone`).toBeLessThanOrEqual(0.5)
      }
      await page.locator(`${rowSel(AFTER)} .block-editor-input`).click()
    }
    await columnOf(ws, 1000)
    await page.keyboard.press('ControlOrMeta+[')
    await expect(page.locator(`${MAIN} .hoist-title-wrapper`)).toHaveCount(0)
    await page.waitForTimeout(600)
    await page
      .locator(`${rowSel(HOST)} .block-editor-input`)
      .first()
      .click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(page.locator(rowSel(ICON, PANE))).toBeVisible()
    await page.waitForTimeout(800)
    await shoot(page, 'side-pane')
    for (const [name, at] of WRAPPED) await holdFlush(page, `side pane ${name}`, at, PANE)
  } finally {
    await ws.close()
  }
})

/** Where the caret stands in the row's text, counted over all its text nodes. */
const caret = (page: Page, selector: string) =>
  page.locator(`${selector} .block-editor-input`).evaluate((el) => {
    const sel = window.getSelection()
    if (sel?.focusNode == null || !el.contains(sel.focusNode)) return -1
    const range = document.createRange()
    range.selectNodeContents(el)
    range.setEnd(sel.focusNode, sel.focusOffset)
    return range.toString().length
  })

const lineStarts = (page: Page, selector: string) =>
  page.locator(`${selector} .block-editor-input`).evaluate((el) => {
    const starts: number[] = []
    let top = -Infinity
    let at = 0
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (!(node instanceof Text)) continue
      const range = document.createRange()
      for (let i = 0; i < node.length; i++, at++) {
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const r = [...range.getClientRects()].find((b) => b.width > 0)
        if (r === undefined || r.top < top + r.height / 2) continue
        top = r.top
        starts.push(at)
      }
    }
    return { starts, length: at }
  })

test('the caret and a selection walk a wrapped row’s lines, and the marks take their presses', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await columnOf(ws, 360)
    await openHost(page)
    for (const [name, at] of [
      ['icon', ICON],
      ['task and icon', BOTH],
      ['tagged', TAGGED],
    ] as const) {
      const sel = rowSel(at)
      const editor = page.locator(`${sel} .block-editor-input`)
      const { starts, length } = await lineStarts(page, sel)
      const m = await measure(page, at)
      expect(starts).toHaveLength(m.lines.length)
      const middle = (i: number) => (present(m.lines[i]).top + present(m.lines[i]).bottom) / 2
      for (const [i, line] of m.lines.entries()) {
        const from = present(starts[i])
        const to = starts[i + 1] ?? length
        await page.mouse.click(line.left + 20, middle(i))
        await expect(editor, `${name}: line ${i + 1} takes the press`).toBeFocused()
        expect(await caret(page, sel), `${name}: the press on line ${i + 1}`).toBeGreaterThan(from)
        expect(await caret(page, sel), `${name}: the press on line ${i + 1}`).toBeLessThan(to)
        await page.keyboard.press(lineStartKey)
        expect(await caret(page, sel), `${name}: the start of line ${i + 1}`).toBe(from)
        await page.keyboard.press(lineEndKey)
        expect(await caret(page, sel), `${name}: the end of line ${i + 1}`).toBeGreaterThanOrEqual(to - 1)
        expect(await caret(page, sel), `${name}: the end of line ${i + 1}`).toBeLessThanOrEqual(to)
      }
      // Under the mark, at a later line's own start.
      await page.mouse.click(leftOf(m) + 1, middle(1))
      expect(await caret(page, sel), `${name}: a press under the mark`).toBe(present(starts[1]))
      // Left over the line's start, onto the line above, and back.
      await page.keyboard.press('ArrowLeft')
      expect(await caret(page, sel)).toBe(present(starts[1]) - 1)
      await page.keyboard.press('ArrowRight')
      expect(await caret(page, sel)).toBe(present(starts[1]))
      // Up from under the mark lands beside it, at the text's start.
      await page.keyboard.press('ArrowUp')
      await expect.poll(() => caret(page, sel), `${name}: up from under the mark`).toBe(0)
      // Left again stays there, as in any row, and right goes on into the words.
      await page.keyboard.press('ArrowLeft')
      expect(await caret(page, sel), `${name}: left beside the mark`).toBe(0)
      await page.keyboard.press('ArrowRight')
      expect(await caret(page, sel), `${name}: right from beside the mark`).toBe(1)
      for (let i = 1; i < starts.length; i++) {
        await page.keyboard.press('ArrowDown')
        await expect.poll(() => caret(page, sel), `${name}: down onto line ${i + 1}`).toBeGreaterThanOrEqual(present(starts[i]))
        expect(await caret(page, sel), `${name}: down onto line ${i + 1}`).toBeLessThanOrEqual(starts[i + 1] ?? length)
      }
      // A selection dragged from the first line to the second.
      const lines = [present(m.lines[0]), present(m.lines[1])] as const
      await page.mouse.move(lines[0].left + 20, middle(0))
      await page.mouse.down()
      await page.mouse.move(lines[1].left + 40, middle(1), { steps: 6 })
      await page.mouse.up()
      const picked = await page.evaluate(() => window.getSelection()?.toString() ?? '')
      const whole = present(await editor.textContent())
      expect(whole).toContain(picked)
      expect(whole.indexOf(picked), `${name}: the selection starts on line 1`).toBeLessThan(present(starts[1]))
      expect(whole.indexOf(picked) + picked.length, `${name}: the selection ends on line 2`).toBeGreaterThan(present(starts[1]))
      await page.keyboard.press('ArrowLeft')
    }
    // The box takes its press, though the text's cell reaches under it.
    await page.locator(`${rowSel(TASK)} .task-checkbox`).click()
    await expect(page.locator(`${rowSel(TASK)}.is-task-done`)).toHaveCount(1)
    // Emptied, the row's caret stands past its icon.
    const short = page.locator(`${rowSel(SHORT)} .block-editor-input`)
    await short.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(short).toHaveText('')
    await shoot(page, 'emptied')
    const icon = present(await page.locator(`${rowSel(SHORT)} .node-icon--row`).boundingBox())
    // The caret drawn, less the icon's right edge: the icon's 4px gap, whatever the row holds.
    const past = (at: string) =>
      page.evaluate((selector) => {
        const drawn = document.querySelector('.drawn-caret:not([data-off])')?.getBoundingClientRect()
        const mark = document.querySelector(`${selector} .node-icon--row`)?.getBoundingClientRect()
        return drawn === undefined || mark === undefined ? null : Math.round(drawn.left + drawn.width / 2 - mark.right)
      }, rowSel(at))
    await expect.poll(() => past(SHORT), 'the caret of an empty row').toBe(4)
    await page.keyboard.type('T')
    const typed = await textInk(page, short, 'T')
    expect(typed.left, 'the letter typed stands past the icon').toBeGreaterThan(icon.x + icon.width)
    // The same in a tagged row, whose text runs inline with its tags.
    const tagged = page.locator(`${rowSel(TAGGED)} .block-editor-input`)
    await tagged.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(tagged).toHaveText('')
    await expect.poll(() => past(TAGGED), 'the caret of an empty tagged row').toBe(4)
    // An icon that goes takes the caret back with the text, though the text's cell keeps its size.
    const drawnAt = () => page.evaluate(() => Math.round(document.querySelector('.drawn-caret:not([data-off])')?.getBoundingClientRect().left ?? -1))
    const before = await drawnAt()
    const lead = await page.locator(rowSel(TAGGED)).evaluate((el) => {
      const mark = el.querySelector('.node-icon--row')
      if (mark === null) throw new Error('no icon')
      const room = Math.round(mark.getBoundingClientRect().width) + 4
      mark.remove()
      return room
    })
    await expect.poll(async () => Math.abs(before - lead - (await drawnAt())), 'the caret goes with its text').toBeLessThanOrEqual(1)
  } finally {
    await ws.close()
  }
})
