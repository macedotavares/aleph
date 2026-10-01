import { useCallback, useEffect, useState } from 'react'
import { isThemePreference, type ThemePreference } from '@aleph/shared'
import { setNativeTheme } from '../lib/ipc.js'

export { type ThemePreference } from '@aleph/shared'

const STORAGE_KEY = 'aleph.theme'

export const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'Match system',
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

  const setPreference = useCallback((next: ThemePreference) => {
    setPref(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Not being able to remember the choice is survivable; not applying it
      // is not, so the state update above already happened.
    }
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
