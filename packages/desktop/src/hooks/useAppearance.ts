import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import { appearanceToCss } from '../lib/appearance-color.js'
import { changeWorkspaceSettings, subscribeWorkspaceSettings, workspaceSettings } from '../lib/workspace-settings.js'

// The chrome tint and the accent are the workspace's, kept in its settings
// (docs/plans/v2-self-contained-workspace.md) and read before the first
// paint, so a tinted workspace never paints the stock blue for a frame.

/** The colours the workspace keeps. */
const saved = (): AppearanceSettings => workspaceSettings().appearance

/** A draft is previewed in this window's Settings: a save elsewhere leaves the screen to it. */
let drafting = false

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
  const [appearance, setAppearance] = useState<AppearanceSettings>(saved)
  // What the workspace keeps, and the draft, as refs beside the state, so an
  // unmount-time discard (the pane closing) and Save read them without a
  // render in between.
  const kept = useRef<AppearanceSettings>(appearance)
  const draft = useRef<AppearanceSettings>(appearance)
  const [dirty, setDirty] = useState(false)

  const preview = useCallback((next: AppearanceSettings) => {
    draft.current = next
    setAppearance(next)
    const changed = !sameAppearance(next, kept.current)
    setDirty(changed)
    drafting = changed
    apply(next)
  }, [])

  const save = useCallback(() => {
    const current = draft.current
    kept.current = current
    drafting = false
    setDirty(false)
    void changeWorkspaceSettings({ appearance: current })
  }, [])

  const discard = useCallback(() => {
    draft.current = kept.current
    drafting = false
    setAppearance(kept.current)
    setDirty(false)
    apply(kept.current)
  }, [])

  // A save in another window (W1), or a sync's: it is what discard returns
  // to, and what this window draws unless a draft is being previewed here.
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => subscribeWorkspaceSettings(() => {
    const next = saved()
    if (sameAppearance(next, kept.current)) return
    kept.current = next
    if (dirtyRef.current) return
    draft.current = next
    setAppearance(next)
    apply(next)
  }), [])

  return { appearance, dirty, preview, save, discard }
}

/**
 * The colours saved in any window, or brought by a sync, reach this one at
 * once (W1, docs/plans/tabs-and-windows.md; TASKS.md, 2026-10-09), from the
 * window's store of the workspace's settings, unless a draft is previewed
 * here. Installed at boot, beside the theme's.
 */
export function followAppearanceAcrossWindows(): void {
  let shown = saved()
  subscribeWorkspaceSettings(() => {
    const next = saved()
    if (drafting || sameAppearance(next, shown)) return
    shown = next
    apply(next)
  })
}

/**
 * Apply the workspace's tint before React mounts, beside the theme's early
 * apply: without it a tinted workspace paints the stock blue for a frame at
 * launch.
 */
export function applyStoredAppearanceEarly(): void {
  apply(saved())
}
