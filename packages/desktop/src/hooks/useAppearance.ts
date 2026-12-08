import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import { appearanceToCss } from '../lib/appearance-color.js'
import { changeWorkspaceSettings, subscribeWorkspaceSettings, workspaceSettings } from '../lib/workspace-settings.js'

// The chrome tint and the accent are the workspace's, kept in its settings
// (docs/plans/v2-self-contained-workspace.md) and read before the first
// paint, so a tinted workspace never paints the stock blue for a frame.

/** The colours the workspace keeps. */
const saved = (): AppearanceSettings => workspaceSettings().appearance

/** A change of this window's Settings waits to be kept: a save elsewhere leaves the screen to it. */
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
 * (docs/plans/appearance-settings.md). A change applies on the live chrome
 * at once and stays (your Inbox, 2026-10-24, where it waited for Save): a
 * strip keeps it when its press, drag or key step ends, so a drag writes the
 * settings once, and Use defaults and Revert keep theirs at once. Revert
 * takes the colours back to what they were when the pane opened. Every
 * point of each strip is valid with every point of the others
 * (lib/appearance-color.ts), so nothing here clamps.
 */
export function useAppearance(): {
  /** What the window is drawing right now. */
  appearance: AppearanceSettings
  /** True once the colours differ from what they were when the pane opened. */
  changed: boolean
  /** Apply on the live chrome, kept by `keep`. */
  show: (next: AppearanceSettings) => void
  /** Keep what `show` applied: a strip's press, drag or key step ended. */
  keep: () => void
  /** Apply and keep. */
  set: (next: AppearanceSettings) => void
  /** Back to what the colours were when the pane opened, kept. */
  revert: () => void
} {
  const [appearance, setAppearance] = useState<AppearanceSettings>(saved)
  // What the colours were when the pane opened, what the window draws, and
  // a change shown but not yet kept, as refs, so a strip's release keeps it
  // without a render between.
  const opened = useRef<AppearanceSettings>(appearance)
  const drawn = useRef<AppearanceSettings>(appearance)
  const shown = useRef<AppearanceSettings | null>(null)

  const show = useCallback((next: AppearanceSettings) => {
    drawn.current = next
    setAppearance(next)
    apply(next)
    // Until it is kept, a save from another window leaves the screen to it.
    drafting = true
    shown.current = next
  }, [])

  const keep = useCallback(() => {
    const next = shown.current
    if (next === null) return
    shown.current = null
    drafting = false
    void changeWorkspaceSettings({ appearance: next })
  }, [])

  const set = useCallback((next: AppearanceSettings) => {
    show(next)
    keep()
  }, [show, keep])

  const revert = useCallback(() => { set(opened.current) }, [set])

  // The pane closing mid-drag keeps what the drag reached.
  useEffect(() => keep, [keep])

  // A change in another window (W1), or a sync's: this window draws it,
  // unless a drag here has yet to keep its own.
  useEffect(() => subscribeWorkspaceSettings(() => {
    const next = saved()
    if (shown.current !== null || sameAppearance(next, drawn.current)) return
    drawn.current = next
    setAppearance(next)
    apply(next)
  }), [])

  return { appearance, changed: !sameAppearance(appearance, opened.current), show, keep, set, revert }
}

/**
 * The colours saved in any window, or brought by a sync, reach this one at
 * once (W1, docs/plans/tabs-and-windows.md; TASKS.md, 2026-10-09), from the
 * window's store of the workspace's settings, unless a drag here has yet
 * to keep its own. Installed at boot, beside the theme's.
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
