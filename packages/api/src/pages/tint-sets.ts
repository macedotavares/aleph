// The colours a page's rows, chips and links take from their tags, as sets named in a class and
// written as CSS by the app's own rules (`@aleph/look/tints`). Kept free of Node: the page that
// unlocks a link gathers and writes them in the browser.

import { blendTagTints, haloGradient, tagInkVar, tagTintVar } from '@aleph/look/tints'
import { isCustomTagColor, isTagColorName, type PublishedBlock } from '@aleph/shared'

/** The most sets of colours a page's sheet holds, and the most colours in a set. What is past them is drawn with no colour. */
export const MOST_SETS = 64
export const MOST_COLORS = 8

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
export function ruleOf(key: string): string {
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

export interface Tints {
  /** What an element drawn in `colors` adds to its class, with the space before it; empty for no colours, and past a page's bounds. */
  of(colors: readonly string[]): string
  /** Every set asked for, in one order whatever the order they were asked in. */
  sets(): string[]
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
    sets: () => [...keys].sort(),
  }
}
