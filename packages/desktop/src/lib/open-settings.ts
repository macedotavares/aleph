// Open Settings at a page from anywhere in the window: the Map's card with no
// places opens Places (docs/plans/map-section.md, part 2). App listens, and
// opens it as Cmd+K's settings actions do.

import type { SettingsSectionId } from './settings-catalog.js'

export const OPEN_SETTINGS_EVENT = 'aleph:open-settings-at'

export interface OpenSettingsDetail {
  section: SettingsSectionId
  /** A row to bring into view, by its setting's id; '' for the page's top. */
  row: string
}

export function openSettingsAt(section: SettingsSectionId, row: string): void {
  window.dispatchEvent(new CustomEvent<OpenSettingsDetail>(OPEN_SETTINGS_EVENT, { detail: { section, row } }))
}
