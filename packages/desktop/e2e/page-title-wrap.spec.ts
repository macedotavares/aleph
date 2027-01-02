// A page's title with its icon or a task's box before it reads as one paragraph (#2221): a wrapped line
// starts at the title's left edge, level with the icon and the page's tags, where it used to hang past the
// icon. The caret walks the lines, the icon stays on the first line's capitals, and the title still flies
// from its row.

import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { lineEndKey, lineStartKey } from './line-keys.js'
import { centreBelow, elementInk, inkIn, textInk } from './ink.js'

const id = (n: number) => `tw000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const ICON = id(1)
const TASK = id(2)
const BOTH = id(3)
const SUM = id(4)
const SHORT = id(5)
// A first word wider than the room beside the box and the icon.
const LONG_WORD = id(6)
// Published, so its title ends in the globe.
const MARKED = id(7)

const WORDS = 'for the long walk round the northern headland and back, with every harbour, slipway and landing stage that the old keepers wrote down'
const ICON_TITLE = `Tide tables ${WORDS}`
const TASK_TITLE = `Tar the hulls ${WORDS}`
const BOTH_TITLE = `Tally the nets ${WORDS}`

const page_ = (title: string, at: string, extra = '') =>
  `*** ${title}\n${drawer(at, extra)}**** Under ${at.slice(-1)}\n${drawer(id(Number(at.slice(-1)) + 20))}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${page_(`${ICON_TITLE}  :coast:`, ICON, ':ICON: 🏮\n')}${page_(`TODO ${TASK_TITLE}  :coast:`, TASK)}${page_(`TODO ${BOTH_TITLE}  :coast:`, BOTH, ':ICON: 🏮\n')}*** 8.15
${drawer(id(30))}*** Total of the pledges gathered along the quay during the long spring campaign =SUM(ABOVE)
${drawer(SUM, ':KIND: formula\n:ICON: 🏮\n')}${page_('Tides', SHORT, ':ICON: 🏮\n')}${page_('TODO Photosynthesising seaweeds', LONG_WORD, ':ICON: 🏮\n')}${page_(`Soundings ${WORDS} 2026`, MARKED, ':ICON: 🏮\n:PUBLISHED: example.org\n')}`

const SIDEBAR = 220
const COLUMNS = [300, 880]
const MAIN = '.app-main:not(.app-main--side)'
const PANE = '.side-pane .app-main'

async function columnOf(ws: Workspace, column: number): Promise<void> {
  const to = SIDEBAR + column
  await ws.app.evaluate(({ BrowserWindow }, w) => {
    // Tall, so no page scrolls and a title flies in a page at rest.
    BrowserWindow.getAllWindows()[0]?.setContentSize(w, 1600)
  }, to)
  await expect.poll(() => ws.page.evaluate(() => window.innerWidth)).toBe(to)
  await ws.page.waitForTimeout(600)
}

/** The Notebook's own list: the section keeps its last page, so Back leaves it. */
async function top(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  const title = page.locator(`${MAIN} .hoist-title-wrapper`)
  for (let i = 0; i < 6 && (await title.count()) > 0; i++) {
    await page.keyboard.press('ControlOrMeta+[')
    await page.waitForTimeout(700)
    await gotoSection(page, 'Notebook')
  }
  await expect(title).toHaveCount(0)
  await page.waitForTimeout(600)
}

/** The page of the node `at`, walked to by its bullet from the Notebook's own list. */
async function walk(page: Page, at: string): Promise<void> {
  await top(page)
  const title = page.locator(`${MAIN} .hoist-title-wrapper`)
  await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${at}"] .outline-item-bullet`).first().dblclick()
  await expect(title).toHaveCount(1)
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
  if (shots !== undefined) await page.screenshot({ path: join(shots, `wrap-${name}.png`) })
}

/** The boxes of the title's lines and of what stands before and under them, in `of`'s column. */
const measure = (page: Page, of = MAIN) =>
  page.evaluate((selector) => {
    const wrapper = document.querySelector<HTMLElement>(`${selector} .hoist-title-wrapper`)
    const text = wrapper?.querySelector<HTMLElement>('.formula-rest') ?? wrapper?.querySelector<HTMLElement>('.hoist-title')
    if (!wrapper || !text) throw new Error('no title')
    const box = (el: Element | null) => {
      if (el === null) return null
      const b = el.getBoundingClientRect()
      // What paper leaves out has no box.
      if (b.width === 0 && b.height === 0) return null
      return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }
    }
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines: Array<{ left: number; right: number; top: number; bottom: number }> = []
    for (const r of range.getClientRects()) {
      if (r.width === 0) continue
      const line = lines.find((l) => Math.abs(l.top - r.top) < r.height / 2)
      if (line === undefined) lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
      else Object.assign(line, { left: Math.min(line.left, r.left), right: Math.max(line.right, r.right) })
    }
    return {
      wrapper: present(box(wrapper)),
      lines: lines.sort((a, b) => a.top - b.top),
      lead: box(wrapper.querySelector('.task-checkbox') ?? wrapper.querySelector('.title-icon, .title-icon-static')),
      icon: box(wrapper.querySelector('.title-icon, .title-icon-static')),
      tag: box(wrapper.querySelector('.hoist-title-tags > *')),
      below: box(wrapper.querySelector('.hoist-title-tags')),
    }
    function present<T>(v: T | null): T {
      if (v === null) throw new Error('expected a value')
      return v
    }
  }, of)

/** Every line starts at the title's left edge: the first with the box or the icon, the rest with a letter. */
async function holdFlush(page: Page, name: string, of = MAIN, pixels = true): Promise<void> {
  const at = await measure(page, of)
  const left = at.wrapper.x
  expect(at.lines.length, `${name}: the title wraps`).toBeGreaterThan(1)
  const lead = present(at.lead)
  // The box and the icon share the first line with the words, however long the first one is.
  const first = present(at.lines[0])
  for (const mark of [lead, at.icon]) {
    if (mark === null) continue
    expect(mark.y + mark.h / 2, `${name}: the lead stands in the first line`).toBeGreaterThan(first.top)
    expect(mark.y + mark.h / 2, `${name}: the lead stands in the first line`).toBeLessThan(first.bottom)
  }
  // The icon's button hangs 4px left, so the emoji inside it stands on the edge.
  expect(lead.x - left, `${name}: the first line's lead`).toBeGreaterThanOrEqual(-4.5)
  expect(lead.x - left, `${name}: the first line's lead`).toBeLessThanOrEqual(0.5)
  expect(present(at.lines[0]).left, `${name}: the words follow the lead`).toBeGreaterThanOrEqual(lead.r)
  for (const [i, line] of at.lines.slice(1).entries()) {
    expect(Math.abs(line.left - left), `${name}: line ${i + 2} starts at the edge`).toBeLessThanOrEqual(0.5)
    expect(line.right, `${name}: line ${i + 2} stays on the page`).toBeLessThanOrEqual(at.wrapper.r + 0.5)
    if (!pixels) continue
    // From the pixels, the letter's side bearing allowed.
    const ink = present(await inkIn(page, { x: left - 8, y: line.top, width: 40, height: line.bottom - line.top }))
    expect(ink.left - left, `${name}: line ${i + 2}'s first letter`).toBeGreaterThanOrEqual(-1)
    expect(ink.left - left, `${name}: line ${i + 2}'s first letter`).toBeLessThanOrEqual(3.5)
  }
  if (at.tag !== null) expect(Math.abs(at.tag.x - left), `${name}: the tag`).toBeLessThanOrEqual(0.5)
  // What follows the title stands under its last line.
  if (at.below !== null) expect(at.below.y, `${name}: the tags clear the last line`).toBeGreaterThanOrEqual(present(at.lines.at(-1)).bottom - 1)
}

test('a wrapped title starts every line at its left edge, at a narrow and a usual width, in both themes', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    for (const column of COLUMNS) {
      await columnOf(ws, column)
      for (const [name, at] of [
        ['icon', ICON],
        ['task', TASK],
        ['task and icon', BOTH],
        ['formula', SUM],
        ['long first word', LONG_WORD],
      ] as const) {
        await walk(page, at)
        for (const t of ['light', 'dark'] as const) {
          await theme(page, t)
          await page.mouse.move(2, 500)
          await shoot(page, `${column}-${name.replaceAll(' ', '-')}-${t}`)
          // These two can fit one line of the wide column.
          if (column === 880 && (name === 'formula' || name === 'long first word')) continue
          await holdFlush(page, `${column} ${name} ${t}`)
        }
        await theme(page, 'light')
      }
    }
  } finally {
    await ws.close()
  }
})

/** The offset each line of the title starts at, in its one text node, and the node’s length. */
const lineStarts = (page: Page) =>
  page.locator(`${MAIN} .hoist-title`).evaluate((el) => {
    const node = el.firstChild
    if (!(node instanceof Text)) throw new Error('no text')
    const starts: number[] = []
    let top = -Infinity
    const range = document.createRange()
    for (let i = 0; i < node.length; i++) {
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const r = [...range.getClientRects()].find((b) => b.width > 0)
      if (r === undefined || r.top < top + r.height / 2) continue
      top = r.top
      starts.push(i)
    }
    return { starts, length: node.length }
  })

const caret = (page: Page) => page.evaluate(() => window.getSelection()?.focusOffset ?? -1)

test('the caret walks a wrapped title’s lines, by click, the line keys and the arrows', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await columnOf(ws, 300)
    for (const [name, at] of [
      ['icon', ICON],
      ['task and icon', BOTH],
    ] as const) {
      await walk(page, at)
      const title = page.locator(`${MAIN} .hoist-title`)
      const { starts, length } = await lineStarts(page)
      const { lines, wrapper } = await measure(page)
      expect(starts).toHaveLength(lines.length)
      for (const [i, line] of lines.entries()) {
        const from = present(starts[i])
        const to = starts[i + 1] ?? length
        const y = (line.top + line.bottom) / 2
        await page.mouse.click(line.left + 30, y)
        await expect(title, `${name}: line ${i + 1} takes the click`).toBeFocused()
        expect(await caret(page), `${name}: the click on line ${i + 1}`).toBeGreaterThan(from)
        expect(await caret(page), `${name}: the click on line ${i + 1}`).toBeLessThan(to)
        await page.keyboard.press(lineStartKey)
        expect(await caret(page), `${name}: the start of line ${i + 1}`).toBe(from)
        await page.keyboard.press(lineEndKey)
        expect(await caret(page), `${name}: the end of line ${i + 1}`).toBeGreaterThanOrEqual(to - 1)
        expect(await caret(page), `${name}: the end of line ${i + 1}`).toBeLessThanOrEqual(to)
        // Past the words, on the title's line.
        if (wrapper.r - line.right < 12) continue
        await page.locator(`${MAIN} .hoist-title`).evaluate((el) => {
          if (el instanceof HTMLElement) el.blur()
        })
        await page.mouse.click(wrapper.r - 4, y)
        await expect(title, `${name}: a press past line ${i + 1}`).toBeFocused()
        expect(await caret(page), `${name}: a press past line ${i + 1}`).toBeGreaterThanOrEqual(to - 1)
        expect(await caret(page), `${name}: a press past line ${i + 1}`).toBeLessThanOrEqual(to)
      }
      // Down from the first line, a line at a time to the last, then out to the rows; up again from them.
      await page.mouse.click(present(lines[0]).left + 30, (present(lines[0]).top + present(lines[0]).bottom) / 2)
      for (let i = 1; i < starts.length; i++) {
        await page.keyboard.press('ArrowDown')
        await expect(title).toBeFocused()
        await expect.poll(() => caret(page), `${name}: down onto line ${i + 1}`).toBeGreaterThanOrEqual(present(starts[i]))
        expect(await caret(page), `${name}: down onto line ${i + 1}`).toBeLessThanOrEqual(starts[i + 1] ?? length)
      }
      await page.keyboard.press('ArrowDown')
      await expect(title).not.toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(title).toBeFocused()
      await expect.poll(() => caret(page), `${name}: up onto the last line`).toBeGreaterThanOrEqual(present(starts.at(-1)))
      for (let i = starts.length - 2; i >= 0; i--) {
        await page.keyboard.press('ArrowUp')
        await expect(title).toBeFocused()
        expect(await caret(page), `${name}: up onto line ${i + 1}`).toBeLessThan(present(starts[i + 1]))
      }
      // Typed on a later line, the words stay one title.
      await page.mouse.click(present(lines[1]).left + 30, (present(lines[1]).top + present(lines[1]).bottom) / 2)
      await page.keyboard.press(lineStartKey)
      await page.keyboard.type('X')
      await expect(title).toContainText(' X')
      await page.keyboard.press('ControlOrMeta+z')
    }
  } finally {
    await ws.close()
  }
})

for (const scale of [2, 1]) {
  test(`the icon and a task’s box stand on the first line’s capitals and its button opens the panel, at ${scale}×`, async () => {
    const ws = await launchWith(ORG, { env: { ALEPH_IDENTITY: '1' }, switches: [`--force-device-scale-factor=${scale}`] })
    const { page } = ws
    // Linux's Noto draws its picture lower than Apple Color Emoji's.
    const room = process.platform === 'darwin' ? 0.75 : 2.5
    try {
      await gotoSection(page, 'Notebook')
      for (const column of COLUMNS) {
        await columnOf(ws, column)
        for (const [name, at] of [
          ['icon', ICON],
          ['task', TASK],
          ['task and icon', BOTH],
          ['one line', SHORT],
        ] as const) {
          await walk(page, at)
          for (const t of ['light', 'dark'] as const) {
            await theme(page, t)
            await page.mouse.move(2, 500)
            if (at === TASK || at === BOTH) {
              const square = await elementInk(page, page.locator(`${MAIN} .hoist-title-morph > .task-checkbox`), 0)
              const beside = centreBelow(square, await textInk(page, page.locator(`${MAIN} .hoist-title`), 'T'))
              console.log(scale, column, name, t, 'box below the capitals', beside.toFixed(2))
              expect(Math.abs(beside), `${column} ${name} ${t}: the box`).toBeLessThanOrEqual(0.75)
            }
            if (at === TASK) continue
            const glyph = await elementInk(page, page.locator(`${MAIN} .node-icon--title`), 0)
            const capitals = await textInk(page, page.locator(`${MAIN} .hoist-title`), 'T')
            const off = centreBelow(glyph, capitals)
            console.log(scale, column, name, t, 'icon below the capitals', off.toFixed(2))
            expect(Math.abs(off), `${column} ${name} ${t}`).toBeLessThanOrEqual(room)
          }
        }
      }
      // The globe follows the last word, centred on that line's figures.
      for (const column of COLUMNS) {
        await columnOf(ws, column)
        await walk(page, MARKED)
        const mark = page.locator(`${MAIN} .hoist-title-morph > .published-mark`)
        for (const t of ['light', 'dark'] as const) {
          await theme(page, t)
          await page.mouse.move(2, 500)
          await shoot(page, `${column}-marked-${t}-${scale}x`)
          const at = await measure(page)
          const last = present(at.lines.at(-1))
          const box = present(await mark.boundingBox())
          expect(box.y + box.height / 2, `${column} ${t}: the mark is on the last line`).toBeGreaterThan(last.top)
          expect(box.y + box.height / 2, `${column} ${t}: the mark is on the last line`).toBeLessThan(last.bottom)
          expect(box.x + box.width, `${column} ${t}: the mark stays on the page`).toBeLessThanOrEqual(at.wrapper.r + 0.5)
          const globe = await elementInk(page, mark, 0)
          const figures = await textInk(page, page.locator(`${MAIN} .hoist-title`), '2026')
          const off = centreBelow(globe, figures)
          console.log(scale, column, t, 'mark below the figures', off.toFixed(2))
          expect(Math.abs(off), `${column} ${t}: the mark on the figures`).toBeLessThanOrEqual(0.75)
        }
        await theme(page, 'light')
      }
      await walk(page, ICON)
      await page.locator(`${MAIN} .title-icon`).click()
      await expect(page.locator('.emoji-panel.is-drawn')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
}

test('the side pane, a past version and print keep the lines flush, and the title flies from its row', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await columnOf(ws, 880)
    await gotoSection(page, 'Notebook')
    // The flight: the first frame's first letter stands on the row's, and the last frame's where it rests.
    for (const [name, at] of [
      ['icon', ICON],
      ['task and icon', BOTH],
    ] as const) {
      await columnOf(ws, 300)
      await top(page)
      const row = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${at}"]`).first()
      const from = await row
        .locator('.block-editor-input')
        .first()
        .evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          const r = range.getClientRects()[0]
          return { x: r?.x ?? 0, y: r?.y ?? 0 }
        })
      const sampled = page.evaluate(
        () =>
          new Promise<Array<{ x: number; y: number }>>((done) => {
            const frames: Array<{ x: number; y: number }> = []
            const tick = () => {
              const title = document.querySelector('.app-main:not(.app-main--side) .hoist-title')
              if (title) {
                const range = document.createRange()
                range.selectNodeContents(title)
                const r = range.getClientRects()[0]
                if (r) frames.push({ x: r.x, y: r.y })
              }
              if (frames.length < 90) requestAnimationFrame(tick)
              else done(frames)
            }
            requestAnimationFrame(tick)
          }),
      )
      await row.locator('.outline-item-bullet').first().dblclick()
      const frames = await sampled
      await page.waitForTimeout(600)
      const rest = present((await measure(page)).lines[0])
      const first = present(frames[0])
      const last = present(frames.at(-1))
      console.log(name, 'row', JSON.stringify(from), 'first', JSON.stringify(first), 'last', JSON.stringify(last), 'rest', rest.left, rest.top)
      // The first frame the sampler sees may be the spring's first step: a tenth of the way at most.
      const step = Math.max(8, Math.hypot(rest.left - from.x, rest.top - from.y) / 10)
      expect(Math.hypot(first.x - from.x, first.y - from.y), `${name}: it starts on its row’s words`).toBeLessThan(step)
      expect(Math.abs(last.x - rest.left), `${name}: it lands`).toBeLessThan(1)
      expect(Math.abs(last.y - rest.top), `${name}: it lands`).toBeLessThan(1)
    }

    // On paper.
    await walk(page, BOTH)
    await page.emulateMedia({ media: 'print' })
    await page.waitForTimeout(300)
    await holdFlush(page, 'print', MAIN, false)
    await shoot(page, 'print')
    await page.emulateMedia({ media: 'screen' })

    // In the side pane.
    await columnOf(ws, 880)
    await top(page)
    await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${BOTH}"] .block-editor-input`).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(page.locator(`${PANE} .hoist-title`)).toBeVisible()
    await page.waitForTimeout(800)
    await shoot(page, 'side-pane')
    await holdFlush(page, 'side pane', PANE)
    await page.locator('.side-pane').getByLabel('Close the side pane').click()

    // In a past version, where the icon is no button.
    await columnOf(ws, 300)
    await walk(page, ICON)
    const last = present((await measure(page)).lines.at(-1))
    await page.mouse.click(last.left + 30, (last.top + last.bottom) / 2)
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' again')
    await page.waitForTimeout(1500)
    await page.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
    await expect(page.locator('.history-bar')).toBeVisible()
    await expect(page.locator(`${MAIN} .title-icon-static`)).toBeVisible()
    await page.waitForTimeout(800)
    await shoot(page, 'past')
    await holdFlush(page, 'a past version')
  } finally {
    await ws.close()
  }
})
