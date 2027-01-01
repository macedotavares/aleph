// A tag colour of your own, between the picker's two strips and the drawer
// (docs/plans/tag-colour-picker.md). Its CSS is `tints.ts` in packages/look.

import { CUSTOM_CHROMA, CUSTOM_LIGHTNESS } from '@aleph/look/tints'
import { normalTagColor, type TagColorValue } from '@aleph/shared'
import { maxChroma, oklchToRgb, rgbToOklch } from './appearance-color.js'

const hex = ([r, g, b]: [number, number, number]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`

/**
 * A colour of your own from the picker's two strips
 * (docs/plans/tag-colour-picker.md): its hue in degrees, and its strength,
 * 0 to 1 of the palette's top; written as the drawer keeps it, at a
 * lightness between the themes' (each theme sets its own as it draws).
 */
export function ownTagColor(hue: number, strength: number): TagColorValue {
  const l = (CUSTOM_LIGHTNESS.light + CUSTOM_LIGHTNESS.dark) / 2
  return normalTagColor(hex(oklchToRgb(l, Math.min(strength * CUSTOM_CHROMA, maxChroma(l, hue)), hue))) ?? 'neutral'
}

/** A colour of your own read back onto the strips: its hue, and its strength of the palette's top. */
export function ownTagHueStrength(color: string): { hue: number; strength: number } {
  const n = Number.parseInt(color.replace('#', ''), 16)
  const { c, h } = rgbToOklch((n >> 16) & 255, (n >> 8) & 255, n & 255)
  return { hue: h, strength: Math.min(1, c / CUSTOM_CHROMA) }
}

/** The ink a colour of your own draws in `theme`, sRGB 0–255: what the picker's strips paint. */
export function ownTagInk(hue: number, strength: number, theme: 'light' | 'dark'): [number, number, number] {
  const l = CUSTOM_LIGHTNESS[theme]
  return oklchToRgb(l, Math.min(strength * CUSTOM_CHROMA, maxChroma(l, hue)), hue)
}
