// A Properties table answers to its own width (backlog #1557,
// docs/plans/nested-properties-width.md, option F). A field's name takes 40% of
// its table, at most 16em; a table narrower than 27em stacks each field, the
// name on a line and the value under it. Each table decides from its own
// width, so a value opened inside a value (four tables deep) stays readable at
// every window width and at every depth of the row that holds it.
//
// Widths and depths named here: the window at 1,200, 900 and 700 px; a row at
// depth 0 and a row at depth 4 (four rows above it); four tables a row, each
// opened from the value above.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { centreBelow, inkIn, textInk, type Ink } from './ink.js'
import { present } from '@aleph/shared'
import { heading } from '../test-support/org-headings.js'

const id = (n: number) => `pw000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const ROW0 = id(10)
const ROW4 = id(14)
const INITIATIVE = id(20)
const PROJECT = id(21)
const STATUS = id(22)
const CLIENT = id(23)
const CONTACT = id(24)
const SPRING = id(30)
const WEBSITE = id(31)
const ROOMS = id(32)
const UNDERWAY = id(33)
const DESK = id(34)

const OUTLINE = ':PROPERTIES:\n:KIND: properties\n:END:\n'
/** A node's Properties outline: each field's name as one link line, each value placed elsewhere as one link line under it. */
const fields = (level: number, pairs: ReadonlyArray<readonly [string, string, string, string]>) =>
  `${'*'.repeat(level)} Properties\n${OUTLINE}` +
  pairs
    .map(
      ([key, keyTitle, value, valueTitle]) => `${'*'.repeat(level + 1)} [[id:${key}][${keyTitle}]]\n${'*'.repeat(level + 2)} [[id:${value}][${valueTitle}]]\n`,
    )
    .join('')

/**
 * Invented rows. Two rows, one with no rows above it and one under four; each
 * holds Initiative = Spring 2027, whose own fields hold a value with fields of
 * its own, down to four tables.
 */
const TREE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Plan the reading room', ROW0) +
  fields(4, [[INITIATIVE, 'Initiative', SPRING, 'Spring 2027']]) +
  heading(3, 'Level one', id(11)) +
  heading(4, 'Level two', id(12)) +
  heading(5, 'Level three', id(13)) +
  heading(6, 'Level four', id(15)) +
  heading(7, 'Plan the east wing', ROW4) +
  fields(8, [[INITIATIVE, 'Initiative', SPRING, 'Spring 2027']]) +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'Spring 2027', SPRING) +
  fields(4, [
    [PROJECT, 'Project', WEBSITE, 'Harbour Library - Website'],
    [STATUS, 'Status', UNDERWAY, 'Underway'],
  ]) +
  heading(3, 'Harbour Library - Website', WEBSITE) +
  fields(4, [[CLIENT, 'Client', ROOMS, 'Harbour Library reading rooms']]) +
  heading(3, 'Harbour Library reading rooms', ROOMS) +
  fields(4, [[CONTACT, 'Contact', DESK, 'Front desk of the east wing']]) +
  heading(3, 'Underway', UNDERWAY) +
  heading(3, 'Front desk of the east wing', DESK) +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  [INITIATIVE, PROJECT, STATUS, CLIENT, CONTACT].map((at, i) => heading(3, ['Initiative', 'Project', 'Status', 'Client', 'Contact'][i] ?? '', at)).join('')

/** The values the three presses open, in order, by the words their words read. */
const OPENED = ['Spring 2027', 'Harbour Library - Website', 'Harbour Library reading rooms']
const WIDTHS = [1200, 900, 700] as const
/**
 * The least room a value's words get, in px, and the fewest characters a line
 * of them holds when they wrap. The narrowest case measured is a window of
 * 700 px, a row four rows deep and the fourth table: 87 px, nine characters a
 * line. Before the change that table was 16 px wide, a letter a line.
 */
const ROOM = 80
const CHARS_A_LINE = 8
const THEMES = ['light', 'dark'] as const

/** A row on the page, by its block. */
const rowOf = (page: Page, blockId: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${blockId}"]`).first()
/** Every table under a row's own item, outermost first. */
const tablesOf = (page: Page, blockId: string) =>
  rowOf(page, blockId).locator('xpath=ancestor::*[contains(@class, "outline-item")][1]').locator('.property-table')

/** The row's chain of tables opened to four: the row, then the value each table holds, three times. */
async function openChain(page: Page, blockId: string): Promise<void> {
  const tables = tablesOf(page, blockId)
  if ((await tables.count()) === 0) await rowOf(page, blockId).locator('.outline-item-bullet').first().click()
  await expect(tables).toHaveCount(1)
  for (const [i, words] of OPENED.entries()) {
    if ((await tables.count()) > i + 1) continue
    const value = tables
      .nth(i)
      .locator('.outline-item-row[data-property-value-id]')
      .filter({ has: page.locator('.clone-pill, .block-editor-input', { hasText: words }) })
      .first()
    await value.locator('.outline-item-bullet').first().click()
    await expect.poll(() => tables.count()).toBeGreaterThanOrEqual(i + 2)
  }
  await expect(tables).toHaveCount(OPENED.length + 1)
}

/** The ink of a bullet's glyph, its box and a pixel around it. Below a threshold of 40 the thread under a bullet that has fields counts as the bullet's. */
async function glyphInk(page: Page, glyph: Locator): Promise<Ink> {
  const b = present(await glyph.boundingBox())
  const ink = await inkIn(page, { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 }, 40)
  if (ink === null) throw new Error('the glyph draws nothing')
  return ink
}

/** The ancestors of the deep row opened, so it is on the page. */
async function revealRow4(page: Page): Promise<void> {
  for (const ancestor of [id(11), id(12), id(13), id(15)]) {
    if ((await rowOf(page, ROW4).count()) > 0) return
    await rowOf(page, ancestor).locator('.outline-item-bullet').first().click()
  }
  await expect(rowOf(page, ROW4)).toBeVisible()
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
  width: number
}
interface WordsMeasure {
  width: number
  chars: number
  lines: number
}
interface TableMeasure {
  /** The table's `clientWidth`, and its font size. */
  cw: number
  fontSize: number
  fields: Array<{ key: Box; values: Box; words: WordsMeasure[] }>
}

/** Every table of a row, outermost first: its width, each field's two cells and each value's words as lines. */
function measure(page: Page, blockId: string): Promise<TableMeasure[]> {
  return page.evaluate((blockId) => {
    const inPage = <T>(v: T | null | undefined): T => {
      if (v === null || v === undefined) throw new Error('expected a value')
      return v
    }
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width }
    }
    const row = inPage(document.querySelector(`.app-main .outline-item-row[data-row-block-id="${blockId}"]`))
    const item = inPage(row.closest('.outline-item'))
    const linesOf = (el: Element): number => {
      const tops: number[] = []
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        const text = inPage(n.textContent)
        for (let i = 0; i < text.length; i++) {
          if (text[i] === '\u200B') continue
          range.setStart(n, i)
          range.setEnd(n, i + 1)
          const r = [...range.getClientRects()].find((q) => q.height > 0)
          if (r === undefined) continue
          if (!tops.some((t) => Math.abs(t - r.top) <= 2)) tops.push(r.top)
        }
      }
      return tops.length
    }
    return [...item.querySelectorAll<HTMLElement>('.property-table')].map((table) => ({
      cw: table.clientWidth,
      fontSize: parseFloat(getComputedStyle(table).fontSize),
      fields: [...table.querySelectorAll(':scope > .property-table-row')].map((field) => {
        const values = inPage(field.querySelector(':scope > .property-table-values'))
        return {
          key: box(inPage(field.querySelector(':scope > .property-table-key'))),
          values: box(values),
          words: [...values.querySelectorAll<HTMLElement>('.clone-pill, .block-editor-input')]
            .filter((e) => e.closest('.property-table') === table)
            .map((e) => ({
              width: (e.closest('.block-title-cell') ?? e).getBoundingClientRect().width,
              chars: inPage(e.textContent).replace(/\u200B/g, '').length,
              lines: linesOf(e),
            })),
        }
      }),
    }))
  }, blockId)
}

/** The app in one theme: the attribute its stylesheet reads. */
async function setTheme(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
}

/** The window resized, then two animation frames for the layout to settle. */
async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 })
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done()
          })
        })
      }),
  )
}

async function withTree(run: (page: Page) => Promise<void>): Promise<void> {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await run(ws.page)
  } finally {
    await ws.close()
  }
}

test('every table gives its values room, at three window widths and two depths', async () => {
  await withTree(async (page) => {
    await resize(page, 1200)
    await openChain(page, ROW0)
    await revealRow4(page)
    await openChain(page, ROW4)
    for (const width of WIDTHS) {
      await resize(page, width)
      for (const [depth, blockId] of [
        [0, ROW0],
        [4, ROW4],
      ] as const) {
        const tables = await measure(page, blockId)
        expect.soft(tables).toHaveLength(4)
        const widths: string[] = []
        for (const [n, table] of tables.entries()) {
          const at = `window ${width}, depth ${depth}, table ${n + 1}`
          const smallest = Math.min(...table.fields.flatMap((f) => f.words.map((e) => e.width)))
          const stacked = table.cw < 27 * table.fontSize
          const keyWidths = table.fields.map((f) => f.key.width.toFixed(1)).join('/')
          widths.push(`${table.cw}${stacked ? 's' : ''}:key ${keyWidths}:min words ${smallest.toFixed(0)}`)
          expect.soft(table.fontSize, `${at}: the em numbers hold at the default text size`).toBe(15)
          expect.soft(table.fields.length, at).toBeGreaterThan(0)
          for (const field of table.fields) {
            if (!stacked) {
              expect.soft(Math.abs(field.key.width - Math.min(0.4 * table.cw, 16 * table.fontSize)), `${at}: the name's width`).toBeLessThanOrEqual(1)
              expect.soft(Math.abs(field.key.top - field.values.top), `${at}: name and value on one line`).toBeLessThanOrEqual(1)
            } else {
              expect.soft(field.values.top, `${at}: the value under the name`).toBeGreaterThanOrEqual(field.key.bottom - 1)
              expect.soft(Math.abs(field.values.left - field.key.left), `${at}: flush with the name`).toBeLessThanOrEqual(1)
              expect.soft(Math.abs(field.values.width - table.cw), `${at}: across the table`).toBeLessThanOrEqual(1)
            }
            for (const e of field.words) {
              expect.soft(e.width, `${at}: the room for a value's words`).toBeGreaterThanOrEqual(ROOM)
              expect.soft(e.lines === 1 || e.chars / e.lines >= CHARS_A_LINE, `${at}: ${e.chars} characters over ${e.lines} lines`).toBe(true)
            }
          }
        }
        console.log(`window ${width}, depth ${depth}: tables ${widths.join(' | ')}`)
      }
    }
  })
})

test('stacked, the value’s bullet stands under the name’s glyph, in both themes', async () => {
  await withTree(async (page) => {
    await resize(page, 700)
    await openChain(page, ROW0)
    const table = tablesOf(page, ROW0).first()
    expect((await measure(page, ROW0))[0]?.cw ?? 0).toBeLessThan(27 * 15)
    const field = table.locator(':scope > .property-table-row').first()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.waitForTimeout(300)
      const name = field.locator(':scope > .property-table-key')
      const value = field.locator('.property-table-values .outline-item-row[data-property-value-id]').first()
      const nameBullet = await glyphInk(page, name.locator('.outline-item-bullet svg').first())
      const valueBullet = await glyphInk(page, value.locator('.outline-item-bullet svg').first())
      const dx = (nameBullet.left + nameBullet.right) / 2 - (valueBullet.left + valueBullet.right) / 2
      console.log(`stacked bullets, ${theme}: dx ${dx.toFixed(2)} px`)
      expect(Math.abs(dx), `${theme}: the two bullets' centres, ${dx.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
      const nameText = await textInk(page, name, 'Initiative')
      const valueText = await textInk(page, value, 'Spring 2027')
      expect(nameText.bottom, `${theme}: the name above the value`).toBeLessThan(valueText.top)
    }
  })
})

test('two columns keep the name and the value on one line, in both themes', async () => {
  await withTree(async (page) => {
    await resize(page, 1200)
    await openChain(page, ROW0)
    expect((await measure(page, ROW0))[0]?.cw ?? 0).toBeGreaterThanOrEqual(27 * 15)
    const field = tablesOf(page, ROW0).first().locator(':scope > .property-table-row').first()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.waitForTimeout(300)
      const nameBullet = await glyphInk(page, field.locator('.property-table-key .outline-item-bullet svg').first())
      const valueBullet = await glyphInk(page, field.locator('.property-table-values .outline-item-bullet svg').first())
      const dy = centreBelow(nameBullet, valueBullet)
      console.log(`two-column bullets, ${theme}: dy ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: the bullets' centres, ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
  })
})

test('the switch between two columns and the stacked form has no motion', async () => {
  await withTree(async (page) => {
    await resize(page, 1200)
    await openChain(page, ROW0)
    const cells = tablesOf(page, ROW0).locator('.property-table-row, .property-table-key, .property-table-values')
    const durations = await cells.evaluateAll((els) => els.map((el) => getComputedStyle(el).transitionDuration))
    expect(durations.length).toBeGreaterThan(0)
    for (const d of durations)
      expect(
        d
          .split(',')
          .map((s) => s.trim())
          .every((s) => s === '0s'),
      ).toBe(true)
    await resize(page, 700)
    const transforms = await tablesOf(page, ROW0)
      .locator('.property-table-row')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).transform))
    expect(transforms.length).toBeGreaterThan(0)
    for (const t of transforms) expect(t).toBe('none')
  })
})
