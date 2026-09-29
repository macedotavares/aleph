// A tag's tint as CSS, and the blend of several (docs/plans/tag-colours.md).
//
// CSS does the mixing, so the theme switch and any later palette change
// need no code here: a tint is a `var()` and a blend is a `color-mix()`.

import type { TagColorName } from '@aleph/shared'

/** The `--tag-<name>` token, as a CSS colour expression. */
export function tagTintVar(name: TagColorName): string {
  return `var(--tag-${name})`
}

/**
 * One colour for a row with several tags, mixed in oklab: the lightness
 * holds, and opposed hues desaturate toward the ink ramp, so a two-tag row
 * reads as "several tags" and can't impersonate a third tag (an oklch mix
 * of red and cyan lands on violet's own hue).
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
    mixed = `color-mix(in oklab, ${mixed}${share}, ${tints[k - 1]!})`
  }
  return mixed
}
