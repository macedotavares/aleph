import { useCallback, useEffect, useState } from 'react'
import { isThemePreference, type ThemePreference } from '@aleph/shared'
import { onThemeChanged, setNativeTheme } from '../lib/ipc.js'

export { type ThemePreference } from '@aleph/shared'

const STORAGE_KEY = 'aleph.theme'

export const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'Auto',
  light: 'Light',
  dark: 'Dark',
}

function readStored(): ThemePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (isThemePreference(raw)) return raw
  } catch {
    // A private window and cleared site data both throw here. The preference
    // is a convenience, so falling back to the system setting is correct.
  }
  return 'system'
}

/**
 * Write the preference to the document root, and hand it to the main process.
 *
 * "System" removes the attribute rather than resolving it to a value, which is
 * what lets the `prefers-color-scheme` block in tokens.css take over. Were it
 * resolved here instead, the app would stop following the OS the moment it
 * changed underneath a running window.
 *
 * The same value goes to `nativeTheme`, because CSS reaches only what the
 * renderer paints: scrollbars and the popup of a native `<select>` are drawn
 * by the platform and would otherwise stay on the desktop's own setting.
 */
function apply(pref: ThemePreference, animate = false): void {
  const root = document.documentElement
  const next = pref === 'system' ? null : pref
  const flip = () => {
    if (next === null) root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', next)
    void setNativeTheme(pref)
  }
  // A chosen switch cross-fades: the whole window at once, as one
  // compositor cross-fade of two snapshots (the View Transitions API), so
  // no element carries a transition of its own — a `transition` on every
  // row is the per-element fade the graph's hover already paid for.
  // Launch, a no-op change and reduced motion all skip it.
  const startViewTransition = (
    document as Document & { startViewTransition?: (cb: () => void) => void }
  ).startViewTransition
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  if (!animate || next === root.getAttribute('data-theme') || reduced || !startViewTransition) {
    flip()
    return
  }
  startViewTransition.call(document, flip)
}

function store(pref: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    // Not being able to remember the choice is survivable; not applying it
    // is not, so the caller applied it already.
  }
}

// The hooks mounted in this window (a Settings pane's), told of a theme
// that arrived from another window so their control follows.
const mounted = new Set<(pref: ThemePreference) => void>()

/**
 * Hear the theme set in any window (W1, your answer of 2026-10-09: every
 * window takes the new theme at once, sidebar and page). Installed once
 * per window at launch, so a window with no Settings open takes it too;
 * it applies the theme as this window's own switch would, cross-fade and
 * all, and the same value sent back as it applies ends the round in the
 * main process. Returns the unsubscribe.
 */
export function followThemeAcrossWindows(): () => void {
  return onThemeChanged((next) => {
    if (!isThemePreference(next)) return
    store(next)
    apply(next, true)
    for (const tell of mounted) tell(next)
  })
}

export function useTheme(): {
  preference: ThemePreference
  setPreference: (next: ThemePreference) => void
} {
  const [preference, setPref] = useState<ThemePreference>(readStored)

  useEffect(() => {
    // At mount the early apply already set the attribute, so this no-ops
    // synchronously; a change of preference afterwards is a user's switch
    // and cross-fades.
    apply(preference, true)
  }, [preference])

  useEffect(() => {
    mounted.add(setPref)
    return () => {
      mounted.delete(setPref)
    }
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    setPref(next)
    store(next)
  }, [])

  return { preference, setPreference }
}

/**
 * Apply the stored preference before React mounts.
 *
 * Without this the window paints light for a frame and then flips, which on a
 * dark desktop is a white flash in the face at every launch.
 */
export function applyStoredThemeEarly(): void {
  apply(readStored())
}
