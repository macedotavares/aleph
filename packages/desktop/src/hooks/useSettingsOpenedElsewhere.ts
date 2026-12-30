// Settings opened by something other than App's own keys and buttons: a
// request from anywhere in the window (lib/open-settings.ts, the Map's card
// with no places), and the window that comes back from a rename of its folder,
// which opens Settings › Workspace again, where the rename was typed, to say
// what it changed (#2216).

import { useEffect } from 'react'
import { OPEN_SETTINGS_EVENT, type OpenSettingsDetail } from '../lib/open-settings.js'
import { cameBackRenamed } from '../lib/renamed-folder.js'
import type { SettingsSectionId } from '../lib/settings-catalog.js'

export function useSettingsOpenedElsewhere(openAt: (section: SettingsSectionId, row: string) => void): void {
  useEffect(() => {
    const open = (e: Event) => {
      const { section, row } = (e as CustomEvent<OpenSettingsDetail>).detail
      openAt(section, row)
    }
    window.addEventListener(OPEN_SETTINGS_EVENT, open)
    return () => {
      window.removeEventListener(OPEN_SETTINGS_EVENT, open)
    }
  }, [openAt])
  useEffect(() => {
    void cameBackRenamed().then((renamed) => {
      if (renamed) openAt('workspace', '')
    })
  }, [openAt])
}
