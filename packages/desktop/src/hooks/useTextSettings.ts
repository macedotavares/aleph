import { useCallback } from 'react'
import { DEFAULT_TEXT_SETTINGS, type TextSettings } from '@aleph/shared'
import {
  changeWorkspaceSettings,
  subscribeWorkspaceSettings,
  useWorkspaceSetting,
  workspaceSettings,
} from '../lib/workspace-settings.js'

// Text settings (E2, docs/plans/text-settings.md): the face of what you
// write, the text size and the page's width, from Settings › Appearance.
// Each is a step tokens.css reads from an attribute on the root; a choice
// applies at once and is the workspace's, kept in its settings
// (docs/plans/v2-self-contained-workspace.md).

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
  // A change in another window (W1) shows here, in the pane too.
  const settings = useWorkspaceSetting('text')
  const change = useCallback((patch: Partial<TextSettings>) => {
    const next = { ...workspaceSettings().text, ...patch }
    apply(next)
    void changeWorkspaceSettings({ text: next })
  }, [])
  return { settings, change }
}

/** Before React mounts, beside the theme's and the tint's early apply. */
export function applyStoredTextSettingsEarly(): void {
  apply(workspaceSettings().text)
}

/**
 * The text settings changed in any window, or by a sync, reach this one at
 * once (W1; TASKS.md, 2026-10-09), from the window's store of the
 * workspace's settings. Installed at boot.
 */
export function followTextSettingsAcrossWindows(): void {
  let shown = workspaceSettings().text
  subscribeWorkspaceSettings(() => {
    const next = workspaceSettings().text
    if (next === shown) return
    shown = next
    apply(next)
  })
}
