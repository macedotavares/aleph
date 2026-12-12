import { useCallback } from 'react'
import type { CalendarLevel, NamedTag } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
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

/**
 * The tag Settings › Calendar gives every year, month or day (backlog #59,
 * docs/plans/calendar-tags.md): `read` names it, none for a level with no
 * tag and for one whose tag is in the Trash, and is made again when the
 * choice changes, in this window or another; `choose` keeps the choice in
 * the workspace's settings by the tag's id, with no undo step.
 */
export function useCalendarLevelTag(level: CalendarLevel): {
  read: () => Promise<NamedTag | null>
  choose: (tag: NamedTag | null) => Promise<void>
} {
  const tagId = useWorkspaceSetting('calendarTags')[level]
  const read = useCallback(async (): Promise<NamedTag | null> => {
    if (tagId === null) return null
    return (await localDataService.getCalendarTags())[level]
  }, [level, tagId])
  const choose = useCallback(
    async (tag: NamedTag | null) => {
      await changeWorkspaceSettings({ calendarTags: { ...workspaceSettings().calendarTags, [level]: tag?.tagId ?? null } })
    },
    [level],
  )
  return { read, choose }
}
