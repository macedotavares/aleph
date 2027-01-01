// A tag's tint as CSS, and the blend of several (docs/plans/tag-colours.md), for the app and
// for a published node's page.
//
// CSS does the mixing, so the theme switch and any later palette change
// need no code here: a tint is a `var()` and a blend is a `color-mix()`. A colour is one of
// the palette's names or a hand-mixed `#` and six hex digits. The caller has checked which.

/** Where a colour of your own sits in each theme: text on the surface at about 4.5:1, as the palette's names do. */
export const CUSTOM_LIGHTNESS = { light: 0.5, dark: 0.74 }
/** The strongest a colour of your own draws, the palette's own top. */
export const CUSTOM_CHROMA = 0.2

/**
 * A tag's colour as a CSS colour expression: one of the twelve, its
 * `--tag-<name>` token; one of your own, its hue and strength at the
 * lightness the tint takes on each theme's ground, the strength held where
 * the palette's is, so a chip's name and a bullet read as the palette's do
 * (your answers of 2026-11-13). The picked colour is the hue, not a shade.
 */
export function tagTintVar(color: string): string {
  if (!color.startsWith('#')) return `var(--tag-${color})`
  return `light-dark(oklch(from ${color} ${CUSTOM_LIGHTNESS.light} min(c, ${CUSTOM_CHROMA}) h), oklch(from ${color} ${CUSTOM_LIGHTNESS.dark} min(c, ${CUSTOM_CHROMA}) h))`
}

/**
 * The ink a tag's chip draws its name in: the swatch's own, one of the twelve's
 * `--tag-<name>-ink`, the lightness at which the name holds 4.5:1 on every
 * ground a chip sits on (backlog #1807); one of your own, its hue and strength
 * at the lightness the names take, which Increase Contrast moves
 * (`--tag-own-ink-l-*`, `tokens.css`). The tint stays for the glyph, the
 * bullet and the wash.
 */
export function tagInkVar(color: string): string {
  if (!color.startsWith('#')) return `var(--tag-${color}-ink)`
  return `light-dark(oklch(from ${color} var(--tag-own-ink-l-light) min(c, ${CUSTOM_CHROMA}) h), oklch(from ${color} var(--tag-own-ink-l-dark) min(c, ${CUSTOM_CHROMA}) h))`
}

/**
 * One colour for a row with several tags, their mix in oklch: the lightness
 * and the strength hold, and the hue lands between theirs, the shorter way
 * round, so the mix reads as a colour: a yellow tag and a blue one make a green
 * (your answer of 2026-11-13). In oklab, opposed hues cancel toward grey, and
 * the mix read as a dim grey-blue.
 *
 * Nested mixes with weights that give each tag an equal share: the
 * accumulated mix of k-1 tags takes (k-1)/k against the k-th, so
 * `mix(mix(a, b) 66.67%, c)` for three. One tint comes back as it is; no
 * tints give null.
 */
export function blendTagTints(tints: readonly string[]): string | null {
  const [first, ...rest] = tints
  if (first === undefined) return null
  return rest.reduce((mixed, tint, at) => {
    const share = at === 0 ? '' : ` ${Number((((at + 1) / (at + 2)) * 100).toFixed(2))}%`
    return `color-mix(in oklch, ${mixed}${share}, ${tint})`
  }, first)
}

/**
 * The fill of a bullet's halo for a row with several tags (the backlog's
 * 01a1fe5d-4, your spec): a conic gradient through the tags' colours, in the
 * order they stand on the row, evenly spaced from 12 o'clock, the first
 * colour repeated as the last stop so the circle closes with no seam, and
 * blended in oklab, where far-apart hues keep an even brightness. Each stop
 * is the tint at the halo's step (`--halo-l`, the bullet's ladder,
 * `outline.css`), as the glyph takes it, so one tag's halo and a mix's are
 * the same weight. Null for fewer than two tints: one tag's halo is a solid
 * disc in its colour, which the glyph's own colour already draws.
 */
export function haloGradient(tints: readonly string[]): string | null {
  const [first, ...rest] = tints
  if (first === undefined || rest.length === 0) return null
  const stop = (tint: string) => `oklch(from ${tint} var(--halo-l) c h)`
  return `conic-gradient(in oklab from 0deg, ${[...tints, first].map(stop).join(', ')})`
}
