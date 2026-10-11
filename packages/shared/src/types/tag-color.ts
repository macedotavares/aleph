/**
 * A tag's colour: one of twelve names, kept on the tag block's drawer as
 * `:COLOR: teal` (docs/plans/tag-colours.md).
 *
 * The palette is IBM Carbon's categorical palette, entries 01–12, adopted
 * 2026-10-01 for mutual distinctness: the first OKLCH wheel (twelve hues at
 * one lightness) made cyan, blue and indigo hard to tell apart in small
 * areas. Carbon separates same-hue entries by lightness grade instead, so
 * teal and aqua, cyan and navy, magenta and pink, red and maroon are pairs
 * a glance can split. The hex values live in `tokens.css`, one set per
 * theme (Carbon's light and dark categorical sets).
 *
 * Since 2026-10-11 the first entry is a neutral of Aleph's own in place of
 * Carbon 12 (navy): a slate at the chrome's hue, harmonised with the app's
 * chrome, which a new tag takes first (your answer of 2026-10-09, TASKS.md,
 * Styling). The picker shows the order as-is. The assignment walks it: a
 * tag with no colour takes the least-used one, ties broken by the next name
 * after the last colour seen, so the first tag of a file takes the neutral
 * and the first twelve are all distinct.
 *
 * The names describe the light rendering where the themes disagree (maroon
 * renders as a muted tint in the dark theme), and they are written into the
 * user's file for good. Nobody "fixes" the names later.
 */
export const TAG_COLOR_NAMES = [
  'neutral', // Aleph's own, the chrome's hue at a low chroma (2026-10-11)
  'purple', // Carbon 01 — Purple 70 / Purple 60
  'cyan', // Carbon 02 — Cyan 50 / Cyan 40
  'teal', // Carbon 03 — Teal 70 / Teal 60
  'magenta', // Carbon 04 — Magenta 70 / Magenta 40
  'red', // Carbon 05 — Red 50 / Red 50
  'maroon', // Carbon 06 — Red 90 / Red 10
  'green', // Carbon 07 — Green 60 / Green 30
  'blue', // Carbon 08 — Blue 80 / Blue 50
  'pink', // Carbon 09 — Magenta 50 / Magenta 60
  'yellow', // Carbon 10 — Yellow 50 / Yellow 40
  'aqua', // Carbon 11 — Teal 50 / Teal 40
] as const

export type TagColorName = (typeof TAG_COLOR_NAMES)[number]

/** A drawer value that is one of the twelve. Anything else reads as unset. */
export function isTagColorName(value: unknown): value is TagColorName {
  return typeof value === 'string' && (TAG_COLOR_NAMES as readonly string[]).includes(value)
}

/**
 * Retired names, each mapped to the entry that replaced it. The first
 * palette's six (before 2026-10-01) went to the Carbon entry nearest each
 * old hue, a bijection onto the names that palette didn't have; navy
 * (Carbon 12, retired 2026-10-11) is read as the neutral that took its
 * place, and so is indigo, which was read as navy. The loader reads them
 * through `normalizeTagColorName`, and the session's first save, which
 * renders the whole file, writes the current name.
 */
export const LEGACY_TAG_COLOR_NAMES: Readonly<Record<string, TagColorName>> = {
  orange: 'maroon',
  amber: 'yellow',
  lime: 'aqua',
  indigo: 'neutral',
  violet: 'purple',
  rose: 'pink',
  navy: 'neutral',
}

/** A drawer value as a current name: the name itself, a retired name's
 *  replacement, or null for anything else. */
export function normalizeTagColorName(value: unknown): TagColorName | null {
  if (isTagColorName(value)) return value
  if (typeof value === 'string' && value in LEGACY_TAG_COLOR_NAMES) return LEGACY_TAG_COLOR_NAMES[value]!
  return null
}

/**
 * A live block's tags, as `list_tagged_blocks` returns them: what a link to
 * the block is tinted by (docs/plans/clones-pills-links.md).
 */
export interface TaggedBlock {
  blockId: string
  /** Tag names in Org form, in the order the block carries them. */
  tags: string[]
}

/** One live tag's colour, as `list_tag_colors` returns it. */
export interface TagColor {
  /** The tag block's id, what the colour is keyed by: a rename moves nothing. */
  tagId: string
  /** The tag's name in Org form, what a tagged row's chip is looked up by. */
  tag: string
  color: TagColorName
}
