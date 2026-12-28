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

/** A drawer value that is one of the twelve. */
export function isTagColorName(value: unknown): value is TagColorName {
  return typeof value === 'string' && (TAG_COLOR_NAMES as readonly string[]).includes(value)
}

/**
 * A colour of your own (your answers of 2026-11-13: one colour picker, and a
 * Random option), kept as the colour picked, `:COLOR: #3a7bd5`, lowercase.
 * Each theme takes its hue and strength at a lightness that reads on its
 * ground (`tagTintVar`); the picked colour itself is shown in neither.
 */
export type CustomTagColor = `#${string}`

/** A drawer value that is a colour of your own, `#` and six hex digits. */
export function isCustomTagColor(value: unknown): value is CustomTagColor {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value)
}

/** A tag's colour: one of the twelve, or one of your own. */
export type TagColorValue = TagColorName | CustomTagColor

/** A drawer value that is a tag's colour, one of the twelve or one of your own. Anything else reads as unset. */
export function isTagColorValue(value: unknown): value is TagColorValue {
  return isTagColorName(value) || isCustomTagColor(value)
}

/** A colour typed or picked, as the drawer keeps it: a name as it is, a hex in lowercase; null for anything else. */
export function normalTagColor(value: string): TagColorValue | null {
  const v = value.trim()
  if (isTagColorName(v)) return v
  const hex = v.toLowerCase()
  return isCustomTagColor(hex) ? hex : null
}

/** One live tag's colour, as `list_tag_colors` returns it. */
export interface TagColor {
  /** The tag block's id, what the colour is keyed by: a rename moves nothing. */
  tagId: string
  /** The tag's name in Org form, what a tagged row's chip is looked up by. */
  tag: string
  color: TagColorValue
  /**
   * A formula builds the text of the rows the tag tags (`:TEXT_BY: formula`,
   * backlog #31, docs/plans/built-text.md D1). Present only then. Read with
   * the colours, since the outline needs it at first paint: the tag's formula
   * row is drawn under its Text setting, never among its rows.
   */
  textFormula?: true
  /** The emoji its nodes with no icon of their own draw (docs/plans/tag-icons.md): its own, or its nearest parent's. */
  icon?: string
  /** The tag above it the icon comes from, by name; absent when it is its own. */
  iconFrom?: string
}

/**
 * The icon a node's tags give it: the first by name with one, the order a row
 * shows its tags in (docs/plans/tag-icons.md, decision 4). A node's own icon
 * wins over it, which the caller asks first.
 */
export function iconOfTags(tags: readonly string[], iconByTag: ReadonlyMap<string, string>): string | undefined {
  if (iconByTag.size === 0) return undefined
  const first = tags.filter((tag) => iconByTag.has(tag)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0]
  return first === undefined ? undefined : iconByTag.get(first)
}
