import { useCallback, useState } from 'react'
import {
  DEFAULT_APPEARANCE,
  isAppearanceSettings,
  type AppearanceSettings,
} from '@aleph/shared'
import { appearanceToCss, clampPair } from '../lib/appearance-color.js'

const STORAGE_KEY = 'aleph.appearance'

function readStored(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (isAppearanceSettings(parsed)) return parsed
    }
  } catch {
    // A private window, cleared site data and a stale shape all land here.
    // The tint is a convenience, so the designed palette is the right answer.
  }
  return { ...DEFAULT_APPEARANCE }
}

/**
 * Write the four knobs tokens.css derives the palette from. At the defaults
 * the properties come off instead, so the stylesheet's own values rule and
 * the DOM carries no redundant style.
 */
function apply(s: AppearanceSettings): void {
  const root = document.documentElement
  const css = appearanceToCss(s)
  const isDefault = JSON.stringify(s) === JSON.stringify(DEFAULT_APPEARANCE)
  for (const [prop, value] of Object.entries(css)) {
    if (isDefault) root.style.removeProperty(prop)
    else root.style.setProperty(prop, value)
  }
}

/**
 * The chrome tint and accent, chosen in Settings → Appearance
 * (docs/plans/appearance-settings.md). One choice drives both themes; the
 * guardrails run in `setAppearance`, so every stored pair is a valid one.
 */
export function useAppearance(): {
  appearance: AppearanceSettings
  /** `edited` names the control the user moved, so the guardrail knows which side to pull. */
  setAppearance: (next: AppearanceSettings, edited: 'chrome' | 'accent') => AppearanceSettings
} {
  const [appearance, setState] = useState<AppearanceSettings>(readStored)

  const setAppearance = useCallback(
    (next: AppearanceSettings, edited: 'chrome' | 'accent'): AppearanceSettings => {
      const clamped = clampPair(next, edited)
      setState(clamped)
      apply(clamped)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(clamped))
      } catch {
        // Not remembering the tint is survivable; not applying it is not.
      }
      return clamped
    },
    [],
  )

  return { appearance, setAppearance }
}

/**
 * Apply the stored tint before React mounts, beside the theme's early apply:
 * without it a tinted workspace paints the stock blue for a frame at launch.
 */
export function applyStoredAppearanceEarly(): void {
  apply(readStored())
}
