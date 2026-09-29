/**
 * A tag's colour: one of twelve names, kept on the tag block's drawer as
 * `:COLOR: teal` (docs/plans/tag-colours.md).
 *
 * Palette order. The assignment walks it: a tag with no colour takes the
 * least-used one, ties broken by the next name after the last colour seen,
 * so the first twelve tags in a file are all distinct.
 *
 * The names are hue labels, chosen from the dark rendering, and are written
 * into the user's file for good: in the light theme amber renders ochre,
 * lime olive and blue a teal-blue. Nobody "fixes" the names later.
 */
export const TAG_COLOR_NAMES = [
  'red',
  'orange',
  'amber',
  'lime',
  'green',
  'teal',
  'cyan',
  'blue',
  'indigo',
  'violet',
  'magenta',
  'rose',
] as const

export type TagColorName = (typeof TAG_COLOR_NAMES)[number]

/** A drawer value that is one of the twelve. Anything else reads as unset. */
export function isTagColorName(value: unknown): value is TagColorName {
  return typeof value === 'string' && (TAG_COLOR_NAMES as readonly string[]).includes(value)
}

/**
 * The OKLCH hue each name is drawn at (`tokens.css`, the `--tag-<name>`
 * tokens). Thirty degrees apart, offset so none sits on the accent (h 272
 * light, 278 dark; indigo and violet are 12° and 18° off it).
 */
export const TAG_COLOR_HUES: Readonly<Record<TagColorName, number>> = {
  red: 20,
  orange: 50,
  amber: 80,
  lime: 110,
  green: 140,
  teal: 170,
  cyan: 200,
  blue: 230,
  indigo: 260,
  violet: 290,
  magenta: 320,
  rose: 350,
}

/** One live tag's colour, as `list_tag_colors` returns it. */
export interface TagColor {
  /** The tag block's id, what the colour is keyed by: a rename moves nothing. */
  tagId: string
  /** The tag's name in Org form, what a tagged row's chip is looked up by. */
  tag: string
  color: TagColorName
}
