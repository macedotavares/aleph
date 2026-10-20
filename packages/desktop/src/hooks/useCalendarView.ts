import { useCallback } from 'react'
import { changeWorkspaceSettings, useWorkspaceSetting, workspaceSettings } from '../lib/workspace-settings.js'

// Settings › Calendar › Continuous scrolling (VZ2,
// docs/plans/virtualization.md): the days in one list, newest first, in
// place of a page per day. The workspace's, kept in its settings
// (docs/plans/v2-self-contained-workspace.md), and followed across windows
// through the window's store of them.

/** The Calendar shows its days as one continuous list. */
export function readCalendarContinuous(): boolean {
  return workspaceSettings().calendar.continuous
}

export function useCalendarContinuous(): { continuous: boolean; setContinuous: (on: boolean) => void } {
  // A change in another window (W1), or in Settings while the Calendar shows.
  const { continuous } = useWorkspaceSetting('calendar')
  const setContinuous = useCallback((on: boolean) => {
    void changeWorkspaceSettings({ calendar: { ...workspaceSettings().calendar, continuous: on } })
  }, [])
  return { continuous, setContinuous }
}
