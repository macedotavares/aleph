import { numbersFor, RECENT_COUNTS } from '@aleph/shared'
import { setFeature, useFeatures } from '../lib/features.js'
import { useProvideActions } from '../lib/action-registry.js'
import type { PaletteAction } from '../lib/actions.js'
import { addPreviewsAutomatically, answerPreviewSite, usePreviews } from '../lib/preview-sites.js'
import { setRecordActivity, useRecordActivity } from '../lib/record-activity.js'
import {
  SETTINGS,
  choiceActions,
  instanceSetting,
  previewSiteSetting,
  sidebarListSetting,
  switchActions,
  valueAction,
  type SettingsSectionId,
} from '../lib/settings-catalog.js'
import { setSpellcheck, useSpellcheck } from '../lib/spellcheck.js'
import { identityAvailable } from '../services/identity-service.js'
import { useCalendarContinuous } from './useCalendarView.js'
import { allowInstance, useRemoteView } from './useRemoteNode.js'
import { useSidebarSettings } from './useSidebarSettings.js'
import { useTextSettings } from './useTextSettings.js'
import { useTheme } from './useTheme.js'
import { useWorkspaceSettings } from './useWorkspaceSettings.js'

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
  const previews = usePreviews()
  const reading = useRemoteView()
  const recording = useRecordActivity()
  const sidebar = useSidebarSettings()
  const features = useFeatures()
  const workspace = useWorkspaceSettings()
  const numbers = workspace.settings.numbers
  useProvideActions('settings', (): PaletteAction[] => [
    ...switchActions(SETTINGS.graph, features.graph, (on) => void setFeature('graph', on)),
    ...switchActions(SETTINGS.map, features.map, (on) => void setFeature('map', on)),
    ...choiceActions(SETTINGS.theme, preference, setPreference),
    ...choiceActions(SETTINGS.size, text.settings.size, (size) => { text.change({ size }) }),
    ...choiceActions(SETTINGS.width, text.settings.width, (width) => { text.change({ width }) }),
    ...switchActions(SETTINGS.spellcheck, spellcheck, setSpellcheck),
    valueAction(SETTINGS.chromeHue, openAt),
    valueAction(SETTINGS.chromeVividness, openAt),
    valueAction(SETTINGS.chromeDepth, openAt),
    valueAction(SETTINGS.accentHue, openAt),
    valueAction(SETTINGS.accentVividness, openAt),
    ...switchActions(SETTINGS.continuous, continuous, setContinuous),
    valueAction(SETTINGS.calendarYearTag, openAt),
    valueAction(SETTINGS.calendarMonthTag, openAt),
    valueAction(SETTINGS.calendarDayTag, openAt),
    valueAction(SETTINGS.clippingsTag, openAt),
    ...switchActions(SETTINGS.previews, previews.on, (on) => void addPreviewsAutomatically(on)),
    // Each site's switch, while previews are added automatically (your answer, 2026-11-17).
    ...(previews.on ? Object.keys(previews.sites).sort() : []).flatMap((site) =>
      switchActions(previewSiteSetting(site), previews.sites[site] === true, (show) => void answerPreviewSite(site, show))),
    // Each instance's switch, while reading other people's published nodes is on.
    ...(reading.on ? Object.keys(reading.instances).sort() : []).flatMap((domain) =>
      switchActions(instanceSetting(domain), reading.instances[domain] === true, (yes) => { allowInstance(domain, yes) })),
    ...(RECENT_COUNTS.length > 0 ? [valueAction(SETTINGS.recentCount, openAt)] : []),
    ...sidebar.settings.sections.flatMap((s) =>
      switchActions(sidebarListSetting(s.id, LIST_NAMES[s.id] ?? s.id), s.shown, (shown) =>
        { sidebar.update({ ...sidebar.settings, sections: sidebar.settings.sections.map((x) => (x.id === s.id ? { ...x, shown } : x)) }) })),
    ...switchActions(SETTINGS.recordActivity, recording, setRecordActivity),
    valueAction(SETTINGS.workspaceName, openAt),
    // Settings › Sharing is there where identity is on alone.
    ...(identityAvailable() ? [valueAction(SETTINGS.relay, openAt), valueAction(SETTINGS.claimInstance, openAt)] : []),
    // The Numbers group once an open has recorded it; the separator's with a point mark only, as its row (FX2).
    ...(numbers === null
      ? []
      : choiceActions(SETTINGS.decimalMark, numbers.decimalMark, (mark) => void workspace.update({ numbers: numbersFor(mark, numbers.separator) }))),
    ...(numbers?.decimalMark !== '.'
      ? []
      : choiceActions(SETTINGS.separator, numbers.separator, (sep) => void workspace.update({ numbers: numbersFor('.', sep) }))),
  ])
}
