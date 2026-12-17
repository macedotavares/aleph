// A selection's band over a formula's text, read from its pixels (backlog
// #1653, design-system D56 and D166): the band is even when every column of
// each line, text and chips alike, shows it from the line's top to its
// bottom, and nothing above the first line.

import type { Locator, Page } from 'playwright'
import { colourDistance, pixelsIn, type Rgb } from './ink.js'
import { present } from '@aleph/shared'

/** A column where the band misses its line: at its top, at its bottom, or drawn above the first line. */
export interface BandGap {
  line: number
  x: number
  where: 'top' | 'bottom' | 'above'
}

export interface BandReading {
  lineHeight: number
  lines: number
  columns: number
  gaps: BandGap[]
}

/** Where a formula row's text lies: its line height, its first line's top, its cell, and each line's extent. */
interface TextLines {
  lineHeight: number
  firstTop: number
  cell: { x: number; y: number; width: number; height: number }
  lines: Array<{ left: number; right: number }>
}

function textLines(editor: Locator): Promise<TextLines> {
  return editor.evaluate((el) => {
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight)
    const cellEl = el.closest('.block-title-cell')
    if (cellEl === null) throw new Error('the editor sits in no title cell')
    const c = cellEl.getBoundingClientRect()
    const firstTop = c.top + parseFloat(getComputedStyle(cellEl).paddingTop)
    const range = document.createRange()
    range.selectNodeContents(el)
    const byLine = new Map<number, { left: number; right: number }>()
    for (const rect of range.getClientRects()) {
      if (rect.width === 0) continue
      const line = Math.floor((rect.top + rect.height / 2 - firstTop) / lineHeight)
      const had = byLine.get(line)
      byLine.set(
        line,
        had === undefined ? { left: rect.left, right: rect.right } : { left: Math.min(had.left, rect.left), right: Math.max(had.right, rect.right) },
      )
    }
    const lines = Array.from({ length: Math.max(0, ...byLine.keys()) + 1 }, (_, i) => byLine.get(i) ?? { left: 0, right: 0 })
    return { lineHeight, firstTop, cell: { x: c.x, y: c.y, width: c.width, height: c.height }, lines }
  })
}

const BAND = 0.08
const CLEAR = 0.03

/**
 * Each column of a formula row's text where a selection's band fails to
 * cover its line: a CSS px column, from each line's first character to its
 * last, must show the band 0.5 px inside the line's top and its bottom, and
 * nothing above the first line. A pixel is the band when it stands 0.08
 * OKLab or more from the row's ground: an uncovered chip's ground stands
 * 0.05, the band 0.115 (light) and 0.21 (dark).
 */
export async function bandGaps(page: Page, editor: Locator): Promise<BandReading> {
  const { lineHeight, firstTop, cell, lines } = await textLines(editor)
  const px = await pixelsIn(page, { x: cell.x, y: cell.y - 2, width: cell.width, height: cell.height + 4 })
  const ground = px.at(cell.x + cell.width - 4, firstTop + lineHeight / 2)
  const isBand = (x: number, y: number) => colourDistance(px.at(x, y), ground) >= BAND
  const gaps: BandGap[] = []
  let columns = 0
  for (const [line, { left, right }] of lines.entries()) {
    const top = firstTop + line * lineHeight
    for (let x = Math.ceil(left) + 0.5; x <= right - 0.5; x++) {
      columns++
      if (!isBand(x, top + 0.5)) gaps.push({ line, x, where: 'top' })
      if (!isBand(x, top + lineHeight - 0.5)) gaps.push({ line, x, where: 'bottom' })
      if (line === 0 && colourDistance(px.at(x, top - 0.5), ground) >= CLEAR) gaps.push({ line, x, where: 'above' })
    }
  }
  return { lineHeight, lines: lines.length, columns, gaps }
}

/**
 * The band's top, from the first line's top, and its height, in the column
 * `x` of the first line: the run of pixels standing 0.08 OKLab or more from
 * the row's ground, read at the device's scale.
 */
export async function bandAt(page: Page, editor: Locator, x: number): Promise<{ top: number; height: number }> {
  const { lineHeight, firstTop, cell } = await textLines(editor)
  const px = await pixelsIn(page, { x: cell.x, y: firstTop - 4, width: cell.width, height: lineHeight + 8 })
  const ground: Rgb = px.at(cell.x + cell.width - 4, firstTop + lineHeight / 2)
  const step = 1 / px.scale
  let first: number | null = null
  let last: number | null = null
  for (let y = firstTop - 3; y < firstTop + lineHeight + 3; y += step) {
    if (colourDistance(px.at(x, y + step / 2), ground) < BAND) continue
    first ??= y
    last = y + step
  }
  const top = present(first)
  return { top: top - firstTop, height: present(last) - top }
}

/** The gaps as runs of neighbouring columns, one line each, for a readable failure: `line 0, top: 460.5 to 532.5`. */
export function gapRuns(gaps: BandGap[]): string[] {
  const runs: Array<{ line: number; where: BandGap['where']; from: number; to: number }> = []
  for (const gap of [...gaps].sort((a, b) => a.line - b.line || a.where.localeCompare(b.where) || a.x - b.x)) {
    const last = runs.at(-1)
    if (last?.line === gap.line && last.where === gap.where && gap.x - last.to <= 1) last.to = gap.x
    else runs.push({ line: gap.line, where: gap.where, from: gap.x, to: gap.x })
  }
  return runs.map((r) => `line ${r.line}, ${r.where}: ${r.from} to ${r.to}`)
}
