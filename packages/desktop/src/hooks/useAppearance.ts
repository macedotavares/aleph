import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_APPEARANCE,
  isAppearanceSettings,
  type AppearanceSettings,
} from '@aleph/shared'
import { appearanceToCss } from '../lib/appearance-color.js'

const STORAGE_KEY = 'aleph.appearance'

function readStored(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      // A key the record was saved without takes its default: the depth
      // came after the first records (2026-10-19).
      const merged: unknown = typeof parsed === 'object' && parsed !== null ? { ...DEFAULT_APPEARANCE, ...parsed } : parsed
      if (isAppearanceSettings(merged)) return merged
    }
  } catch {
    // A private window, cleared site data and a stale shape all land here.
    // The tint is a convenience, so the designed palette is the right answer.
  }
  return { ...DEFAULT_APPEARANCE }
}

/**
 * Write the knobs tokens.css derives the palette from. At the defaults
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

export function sameAppearance(a: AppearanceSettings, b: AppearanceSettings): boolean {
  return (
    a.chromeHue === b.chromeHue &&
    a.chromeSat === b.chromeSat &&
    a.chromeDepth === b.chromeDepth &&
    a.accentHue === b.accentHue &&
    a.accentSat === b.accentSat
  )
}

/**
 * The chrome tint and accent, chosen in Settings → Appearance
 * (docs/plans/appearance-settings.md). Edits PREVIEW on the live chrome and
 * persist only on Save; closing the pane without saving discards them.
 * Every point of each strip is valid with every point of the others
 * (lib/appearance-color.ts), so nothing here clamps.
 */
export function useAppearance(): {
  /** What the window is drawing right now — the draft. */
  appearance: AppearanceSettings
  /** True once the draft differs from what is saved. */
  dirty: boolean
  /** Apply to the live chrome, without persisting. */
  preview: (next: AppearanceSettings) => void
  /** Persist the draft; it becomes what discard returns to. */
  save: () => void
  /** Back to the last saved values, on screen too. */
  discard: () => void
} {
  const [appearance, setAppearance] = useState<AppearanceSettings>(readStored)
  // What localStorage holds. A ref beside the state, so an unmount-time
  // discard (the pane closing) reads it without a render in between.
  const saved = useRef<AppearanceSettings>(appearance)
  const [dirty, setDirty] = useState(false)

  const preview = useCallback((next: AppearanceSettings) => {
    setAppearance(next)
    setDirty(!sameAppearance(next, saved.current))
    apply(next)
  }, [])

  const save = useCallback(() => {
    setAppearance(current => {
      saved.current = current
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
      } catch {
        // Not remembering the tint is survivable; it is already applied.
      }
      return current
    })
    setDirty(false)
  }, [])

  const discard = useCallback(() => {
    setAppearance(saved.current)
    setDirty(false)
    apply(saved.current)
  }, [])

  // A save in another window (W1): it is what discard returns to, and what
  // this window draws unless a draft is being previewed here.
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => onStoredChange(() => {
    const next = readStored()
    saved.current = next
    if (dirtyRef.current) return
    setAppearance(next)
    apply(next)
  }), [])

  return { appearance, dirty, preview, save, discard }
}

/** Calls `fn` when another window of Aleph writes the stored appearance. */
function onStoredChange(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) fn() }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/**
 * The appearance saved in any window reaches this one at once (W1,
 * docs/plans/tabs-and-windows.md; TASKS.md, 2026-10-09): every window shares
 * the store, and the `storage` event fires in every other window of the
 * same origin when one writes it. Installed at boot, beside the theme's.
 */
export function followAppearanceAcrossWindows(): void {
  onStoredChange(() => apply(readStored()))
}

/**
 * Apply the stored tint before React mounts, beside the theme's early apply:
 * without it a tinted workspace paints the stock blue for a frame at launch.
 */
export function applyStoredAppearanceEarly(): void {
  apply(readStored())
}
