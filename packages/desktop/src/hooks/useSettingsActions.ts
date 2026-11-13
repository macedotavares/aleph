import { RECENT_COUNTS } from '@aleph/shared'
import { useProvideActions } from '../lib/action-registry.js'
import type { PaletteAction } from '../lib/actions.js'
import { answerPreviewSite, readPagesFirst, usePreviewReadAhead, usePreviewSites } from '../lib/preview-sites.js'
import { setRecordActivity, useRecordActivity } from '../lib/record-activity.js'
import {
  SETTINGS,
  choiceActions,
  previewSiteSetting,
  sidebarListSetting,
  switchActions,
  valueAction,
  type SettingsSectionId,
} from '../lib/settings-catalog.js'
import { setSpellcheck, useSpellcheck } from '../lib/spellcheck.js'
import { useCalendarContinuous } from './useCalendarView.js'
import { useSidebarSettings } from './useSidebarSettings.js'
import { useTextSettings } from './useTextSettings.js'
import { useTheme } from './useTheme.js'

/** The sidebar's lists by name, as Settings › Sidebar names them. */
const LIST_NAMES: Record<string, string> = { pinned: 'Pinned', recent: 'Recent' }

/**
 * Cmd+K offers every setting (TASKS.md, App & settings, your answer of
 * 2026-11-13): each switch and choice in Settings an action that sets it at
 * once, one per state it can take but the one it holds; each value typed or
 * slid an action that opens Settings at its row (`openAt`). Read from the
 * same hooks Settings' rows read, with the words of `lib/settings-catalog.ts`.
 */
export function useSettingsActions(openAt: (section: SettingsSectionId, row: string) => void): void {
  const { preference, setPreference } = useTheme()
  const text = useTextSettings()
  const spellcheck = useSpellcheck()
  const { continuous, setContinuous } = useCalendarContinuous()
  const readAhead = usePreviewReadAhead()
  const sites = usePreviewSites()
  const recording = useRecordActivity()
  const sidebar = useSidebarSettings()
  useProvideActions('settings', (): PaletteAction[] => [
    ...choiceActions(SETTINGS.theme, preference, setPreference),
    ...choiceActions(SETTINGS.face, text.settings.face, (face) => text.change({ face })),
    ...choiceActions(SETTINGS.size, text.settings.size, (size) => text.change({ size })),
    ...choiceActions(SETTINGS.width, text.settings.width, (width) => text.change({ width })),
    ...switchActions(SETTINGS.spellcheck, spellcheck, setSpellcheck),
    valueAction(SETTINGS.chromeHue, openAt),
    valueAction(SETTINGS.chromeVividness, openAt),
    valueAction(SETTINGS.chromeDepth, openAt),
    valueAction(SETTINGS.accentHue, openAt),
    valueAction(SETTINGS.accentVividness, openAt),
    ...switchActions(SETTINGS.continuous, continuous, setContinuous),
    valueAction(SETTINGS.clippingsTag, openAt),
    ...switchActions(SETTINGS.readAhead, readAhead, (on) => void readPagesFirst(on)),
    ...Object.keys(sites).sort().flatMap((site) =>
      switchActions(previewSiteSetting(site), sites[site] === true, (show) => void answerPreviewSite(site, show))),
    ...(RECENT_COUNTS.length > 0 ? [valueAction(SETTINGS.recentCount, openAt)] : []),
    ...sidebar.settings.sections.flatMap((s) =>
      switchActions(sidebarListSetting(s.id, LIST_NAMES[s.id] ?? s.id), s.shown, (shown) =>
        sidebar.update({ ...sidebar.settings, sections: sidebar.settings.sections.map((x) => (x.id === s.id ? { ...x, shown } : x)) }))),
    ...switchActions(SETTINGS.recordActivity, recording, setRecordActivity),
    valueAction(SETTINGS.workspaceName, openAt),
  ])
}
