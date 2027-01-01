// The colours of tags on a page (docs/plans/published-colours-and-days.md). A page's policy
// allows no inline style, so the page links a second stylesheet whose address says which
// colours it holds, and the instance writes the sheet from that address alone. The CSS of a
// colour is the app's own (`@aleph/look/tints`).

import { createHash } from 'node:crypto'
import { blendTagTints, haloGradient, tagInkVar, tagTintVar } from '@aleph/look/tints'
import { isCustomTagColor, isTagColorName, TAG_COLOR_NAMES, type PublishedBlock } from '@aleph/shared'
import type { PageAnswer } from '../http/respond.js'
import { KEPT } from './assets.js'

/** The most sets of colours a page's sheet holds, and the most colours in a set. What is past them is drawn with no colour. */
const MOST_SETS = 64
const MOST_COLORS = 8
/** The longest address that is read. One that holds the most of both is shorter. */
const MOST_CHARS = 5000

/** A block whose colours nobody judged: an instance from before the format named `tag_colors` stored whatever it held. */
type Unjudged = Pick<PublishedBlock, 'tags'> & { tag_colors?: unknown }

/** The colour of each tag of `block` that has one this version knows. */
export function colorsByTag(block: Unjudged): ReadonlyMap<string, string> {
  const colors = new Map<string, string>()
  const entries = block.tag_colors
  if (!Array.isArray(entries)) return colors
  for (const entry of entries as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const { name, color } = entry as Record<string, unknown>
    if (typeof name === 'string' && !colors.has(name) && (isTagColorName(color) || isCustomTagColor(color))) colors.set(name, color)
  }
  return colors
}

/** The colours of a row's tags, in the order of its tags. */
export function rowColors(block: Unjudged): string[] {
  const colors = colorsByTag(block)
  return (block.tags ?? []).flatMap((tag) => colors.get(tag) ?? [])
}

/** One set's rule: its blend, and a lone colour's ink or the folded disc's gradient of several. */
function ruleOf(key: string): string {
  const colors = key.split('-').map((word) => (isTagColorName(word) ? word : `#${word}`))
  const tints = colors.map(tagTintVar)
  const held: Array<[string, string | null]> = [
    ['--tag-tint', blendTagTints(tints)],
    ['--tag-ink', colors.length === 1 ? colors.map(tagInkVar).join('') : null],
    ['--halo-fill', haloGradient(tints)],
  ]
  const declared = held.flatMap(([name, value]) => (value === null ? [] : [`${name}:${value}`]))
  return `.tint-${key}{${declared.join(';')}}`
}

/** A fingerprint of how a colour is written, so a browser that keeps a sheet for good never keeps one from an earlier way. */
const FORM = createHash('sha256')
  .update([...TAG_COLOR_NAMES, '808080', 'green-purple'].map(ruleOf).join(''))
  .digest('hex')
  .slice(0, 8)
const START = `/assets/tints-${FORM}/`
const END = '.css'

export interface Tints {
  /** What an element drawn in `colors` adds to its class, with the space before it; empty for no colours, and past a page's bounds. */
  of(colors: readonly string[]): string
  /** The address of the sheet that holds every set asked for, or null when none was. */
  address(): string | null
}

/** The colours of one page, gathered as it is drawn. */
export function makeTints(): Tints {
  const keys = new Set<string>()
  return {
    of(colors) {
      if (colors.length === 0) return ''
      const key = colors
        .slice(0, MOST_COLORS)
        .map((color) => color.replace('#', ''))
        .join('-')
      if (!keys.has(key) && keys.size >= MOST_SETS) return ''
      keys.add(key)
      return ` tint-${key}`
    },
    address: () => (keys.size === 0 ? null : `${START}${[...keys].sort().join()}${END}`),
  }
}

const isSet = (key: string): boolean => {
  const words = key.split('-')
  return words.length <= MOST_COLORS && words.every((word) => isTagColorName(word) || isCustomTagColor(`#${word}`))
}

/** The sheet at an address, or null for an address `makeTints` can't give. */
export function tintsAt(path: string): PageAnswer | null {
  if (path.length > MOST_CHARS || !path.startsWith(START) || !path.endsWith(END)) return null
  const keys = path.slice(START.length, -END.length).split(',')
  if (keys.length > MOST_SETS || !keys.every(isSet)) return null
  return { status: 200, headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': KEPT }, body: keys.map(ruleOf).join('') }
}
