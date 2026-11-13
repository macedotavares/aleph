// A tag's tint as CSS, and the blend of several (docs/plans/tag-colours.md).
//
// CSS does the mixing, so the theme switch and any later palette change
// need no code here: a tint is a `var()` and a blend is a `color-mix()`.

import { isCustomTagColor, type TagColorValue } from '@aleph/shared'

/**
 * A tag's colour as a CSS colour expression: one of the twelve, its
 * `--tag-<name>` token; one of your own, its hue and strength at the
 * lightness the tint takes on each theme's ground, the strength held where
 * the palette's is, so a chip's name and a bullet read as the palette's do
 * (your answers of 2026-11-13). The picked colour is the hue, not a shade.
 */
export function tagTintVar(color: TagColorValue): string {
  if (!isCustomTagColor(color)) return `var(--tag-${color})`
  return `light-dark(oklch(from ${color} ${CUSTOM_LIGHTNESS.light} min(c, ${CUSTOM_CHROMA}) h), oklch(from ${color} ${CUSTOM_LIGHTNESS.dark} min(c, ${CUSTOM_CHROMA}) h))`
}

/** Where a colour of your own sits in each theme: text on the surface at about 4.5:1, as the palette's names do. */
const CUSTOM_LIGHTNESS = { light: 0.5, dark: 0.74 }
/** The strongest a colour of your own draws, the palette's own top. */
const CUSTOM_CHROMA = 0.2

/**
 * One colour for a row with several tags, their mix in oklch: the lightness
 * and the strength hold, and the hue lands between theirs, the shorter way
 * round, so the mix reads as a colour (your answer of 2026-11-13: "a green
 * one and a blue one would render the node's bullet green"; XPTO's yellow
 * #iniciativa and blue #reunião make a green). Until then the mix was in
 * oklab, where opposed hues cancel toward grey, so a two-tag row couldn't
 * pass for a third tag; it read as a dim grey-blue instead.
 *
 * Nested mixes with weights that give each tag an equal share: the
 * accumulated mix of k-1 tags takes (k-1)/k against the k-th, so
 * `mix(mix(a, b) 66.67%, c)` for three. One tint comes back as it is; no
 * tints give null.
 */
export function blendTagTints(tints: readonly string[]): string | null {
  if (tints.length === 0) return null
  let mixed = tints[0]!
  for (let k = 2; k <= tints.length; k++) {
    const share = k === 2 ? '' : ` ${Number((((k - 1) / k) * 100).toFixed(2))}%`
    mixed = `color-mix(in oklch, ${mixed}${share}, ${tints[k - 1]!})`
  }
  return mixed
}
