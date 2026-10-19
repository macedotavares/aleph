/**
 * The user's chrome and accent, chosen in Settings → Appearance
 * (docs/plans/appearance-settings.md, Five strips).
 *
 * Hues are degrees on the OKLCH wheel. `chromeSat` and `accentSat` are the
 * vividnesses, and `chromeDepth` how far the chrome steps from white (and,
 * in dark, how deep its greys go), each normalized 0–1 over its strip's own
 * range: the renderer maps them to chroma and lightness within the AA
 * floors, so a stored value never goes stale when the mapping is tuned. One
 * choice drives both themes.
 */
export interface AppearanceSettings {
  chromeHue: number
  chromeSat: number
  chromeDepth: number
  accentHue: number
  accentSat: number
}

/**
 * The designed chrome and accent: the accent's vividness is where its
 * strip gives the designed lapis (C 0.189 at 272°, `appearance-color.ts`).
 */
export const DEFAULT_APPEARANCE: AppearanceSettings = {
  chromeHue: 282,
  chromeSat: 0.25,
  chromeDepth: 0,
  accentHue: 272,
  accentSat: 0.5517,
}

function isUnitRange(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

function isHue(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 360
}

export function isAppearanceSettings(value: unknown): value is AppearanceSettings {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    isHue(v.chromeHue) &&
    isUnitRange(v.chromeSat) &&
    isUnitRange(v.chromeDepth) &&
    isHue(v.accentHue) &&
    isUnitRange(v.accentSat)
  )
}

/**
 * Text settings (E2, docs/plans/text-settings.md): the face of what you
 * write, the text size and the page's width, each a step, each a token.
 * View state, kept on this machine.
 */
export type TextFace = 'default' | 'serif' | 'mono'
export type TextSize = 'small' | 'default' | 'large'
export type PageWidth = 'standard' | 'wide' | 'full'

export interface TextSettings {
  face: TextFace
  size: TextSize
  width: PageWidth
}

export const DEFAULT_TEXT_SETTINGS: TextSettings = { face: 'default', size: 'default', width: 'standard' }

export function isTextSettings(v: unknown): v is TextSettings {
  if (v === null || typeof v !== 'object') return false
  const s = v as Record<string, unknown>
  return (
    (s['face'] === 'default' || s['face'] === 'serif' || s['face'] === 'mono') &&
    (s['size'] === 'small' || s['size'] === 'default' || s['size'] === 'large') &&
    (s['width'] === 'standard' || s['width'] === 'wide' || s['width'] === 'full')
  )
}
