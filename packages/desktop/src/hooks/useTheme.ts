import { useCallback, useEffect, useState } from 'react'
import { isThemePreference, type ThemePreference } from '@aleph/shared'
import { beginTheme, onThemeChanged, setNativeTheme } from '../lib/ipc.js'

export { type ThemePreference } from '@aleph/shared'

const STORAGE_KEY = 'aleph.theme'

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

/** The switch on its way, if one is: a second ask for its theme is the same switch. */
let switching: { pref: ThemePreference } | null = null

/**
 * Write the preference to the document root, and hand it to the main process.
 *
 * "System" removes the attribute rather than resolving it to a value, which is
 * what lets the `prefers-color-scheme` block in tokens.css take over. Were it
 * resolved here instead, the app would stop following the OS the moment it
 * changed underneath a running window.
 *
 * The same value goes to `nativeTheme`, because CSS reaches only what the
 * renderer paints: the sidebar's material, scrollbars and the popup of a
 * native `<select>` are drawn by the platform and would otherwise stay on
 * the desktop's own setting.
 */
function apply(pref: ThemePreference, animate = false): void {
  const root = document.documentElement
  const next = pref === 'system' ? null : pref
  if (switching?.pref === pref) return
  const startViewTransition = (
    document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> } }
  ).startViewTransition
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // Launch, and a window following the theme with nothing to change, set it
  // at once; so does reduced motion, telling the other windows first.
  if (!animate || (switching === null && next === root.getAttribute('data-theme')) || reduced || !startViewTransition) {
    if (animate) void beginTheme(pref)
    if (next === null) root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', next)
    void setNativeTheme(pref)
    return
  }
  // A chosen switch is one cross-fade of the whole window (your Inbox of
  // 2026-11-13: at once, over at least 200 ms, every part together): the
  // root pictured before and after, the pictures dissolving over `slow`
  // (the View Transitions API). Nothing runs a transition of its own
  // meanwhile (`.theme-switching`), so a chip or a button can't lag behind
  // the picture. The sidebar's native material can't be pictured, and
  // changes when the system is told: under the new picture it is covered
  // by its own colour (`.theme-cover`, `--sidebar-material`), the system is
  // told once the fade is over, and the cover then gives way to the glass.
  // Auto paints the system's scheme by name until then, since the page's
  // media query follows the native theme.
  const run = { pref }
  switching = run
  root.classList.add('theme-switching')
  const transition = startViewTransition.call(document, async () => {
    const { scheme, material } = await beginTheme(pref)
    root.setAttribute('data-theme', scheme)
    if (material) root.classList.add('theme-cover')
  })
  void transition.finished
    .catch(() => {})
    .then(() => setNativeTheme(pref))
    .then(() => {
      if (switching !== run) return
      switching = null
      if (next === null) root.removeAttribute('data-theme')
      // The cover eases back to the glass over `quick` (`.theme-settling`).
      root.classList.add('theme-settling')
      root.classList.remove('theme-switching', 'theme-cover')
      window.setTimeout(() => {
        if (switching === null) root.classList.remove('theme-settling')
      }, 400)
    })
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
