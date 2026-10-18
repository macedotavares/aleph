import { RECENT_COUNTS, type SidebarSectionId } from '@aleph/shared'
import { useSidebarSettings } from '../../hooks/useSidebarSettings.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Sidebar (TASKS.md, Sidebar, your answers of 2026-10-18): how
// many nodes Recent lists, and which of the sidebar's lists show: Pinned
// and Recent for now, more to come. Their order is set on the sidebar
// itself, by dragging (TASKS.md, Sidebar, 2026-10-19). They are the
// workspace's, and apply at once, as the theme does.

const NAMES: Record<SidebarSectionId, string> = { pinned: 'Pinned', recent: 'Recent' }

export function SidebarSettingsSection() {
  const { settings, loaded, update } = useSidebarSettings()
  if (!loaded) return null
  const counts = RECENT_COUNTS.map((n) => ({ id: String(n), label: String(n) }))
  const setShown = (id: SidebarSectionId, shown: boolean) =>
    update({ ...settings, sections: settings.sections.map((s) => (s.id === id ? { ...s, shown } : s)) })
  return (
    <SettingsPage>
      <SettingsGroup title="Recent">
        <SettingsRow label="Nodes" description="How many of the nodes you opened last Recent lists, the page in view included.">
          <SegmentedControl
            segments={counts}
            value={String(settings.recentCount)}
            onChange={(n) => update({ ...settings, recentCount: Number(n) })}
            label="Nodes in Recent"
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Lists">
        {settings.sections.map((s) => (
          <SettingsRow key={s.id} label={NAMES[s.id]}>
            <Switch checked={s.shown} onChange={(on) => setShown(s.id, on)} label={`Show ${NAMES[s.id]}`} />
          </SettingsRow>
        ))}
      </SettingsGroup>
    </SettingsPage>
  )
}
