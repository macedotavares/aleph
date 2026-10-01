/**
 * The user's chrome tint and accent, chosen in Settings → Appearance
 * (docs/plans/appearance-settings.md).
 *
 * Hues are degrees on the OKLCH wheel. Saturations are normalized 0–1 over
 * each control's own range: the renderer maps them to chroma (and clamps the
 * accent's to the sRGB gamut at its fixed lightness), so a stored value never
 * goes stale when the mapping is tuned. One choice drives both themes —
 * Aleph sets every lightness.
 */
export interface AppearanceSettings {
  chromeHue: number
  chromeSat: number
  accentHue: number
  accentSat: number
}

/** Today's chrome and accent, measured from the pre-settings palette. */
export const DEFAULT_APPEARANCE: AppearanceSettings = {
  chromeHue: 282,
  chromeSat: 0.25,
  accentHue: 272,
  accentSat: 0.8929,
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
  return isHue(v.chromeHue) && isUnitRange(v.chromeSat) && isHue(v.accentHue) && isUnitRange(v.accentSat)
}
