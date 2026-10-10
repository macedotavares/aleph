import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_TEXT_SETTINGS, isTextSettings, type TextSettings } from '@aleph/shared'

// Text settings (E2, docs/plans/text-settings.md): the face of what you
// write, the text size and the page's width, from Settings › Appearance.
// Each is a step tokens.css reads from an attribute on the root; a choice
// applies at once and is kept on this machine, as the theme is.

const STORAGE_KEY = 'aleph.textSettings'

function readStored(): TextSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (isTextSettings(parsed)) return parsed
    }
  } catch {
    // A view setting: the defaults are a fine answer.
  }
  return { ...DEFAULT_TEXT_SETTINGS }
}

/** The steps as attributes on the root; a default takes its attribute off. */
function apply(s: TextSettings): void {
  const root = document.documentElement
  const set = (name: string, value: string, fallback: string) => {
    if (value === fallback) root.removeAttribute(name)
    else root.setAttribute(name, value)
  }
  set('data-text-face', s.face, DEFAULT_TEXT_SETTINGS.face)
  set('data-text-size', s.size, DEFAULT_TEXT_SETTINGS.size)
  set('data-page-width', s.width, DEFAULT_TEXT_SETTINGS.width)
}

export function useTextSettings(): { settings: TextSettings; change: (patch: Partial<TextSettings>) => void } {
  const [settings, setSettings] = useState<TextSettings>(readStored)
  // A change in another window (W1) shows here, in the pane too.
  useEffect(() => onStoredChange(() => setSettings(readStored())), [])
  const change = useCallback((patch: Partial<TextSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch }
      apply(next)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Applied already; only remembering it failed.
      }
      return next
    })
  }, [])
  return { settings, change }
}

/** Before React mounts, beside the theme's and the tint's early apply. */
export function applyStoredTextSettingsEarly(): void {
  apply(readStored())
}

/** Calls `fn` when another window of Aleph writes the stored text settings. */
function onStoredChange(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) fn() }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/**
 * The text settings changed in any window reach this one at once (W1;
 * TASKS.md, 2026-10-09): the `storage` event fires in every other window
 * of the same origin when one writes the store. Installed at boot.
 */
export function followTextSettingsAcrossWindows(): void {
  onStoredChange(() => apply(readStored()))
}
