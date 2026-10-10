// Spellcheck in what you write (Miguel's design of 2026-10-08, TASKS.md,
// Outliner): off by default, a switch in Settings › Appearance; the
// system's text replacements apply either way. Kept on this machine, as
// the text settings are, and read by every content editor (a row, a note,
// a hoisted title, a file's name) through `useSpellcheck`; the search boxes,
// the pickers and code stay unchecked.

import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'aleph.spellcheck'

let current: boolean | null = null
const listeners = new Set<() => void>()

function read(): boolean {
  if (current === null) {
    try {
      current = localStorage.getItem(STORAGE_KEY) === 'on'
    } catch {
      current = false
    }
  }
  return current
}

export function getSpellcheck(): boolean {
  return read()
}

export function setSpellcheck(on: boolean): void {
  current = on
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
  } catch {
    // Applied already; only remembering it failed.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Whether the content editors check spelling; re-renders on a change. */
export function useSpellcheck(): boolean {
  return useSyncExternalStore(subscribe, read, read)
}

/**
 * The switch set in any window reaches this one at once (W1): the `storage`
 * event fires in every other window of the same origin when one writes the
 * store. Installed at boot.
 */
export function followSpellcheckAcrossWindows(): void {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return
    current = null
    read()
    for (const l of listeners) l()
  })
}
