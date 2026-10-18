import { RECENT_COUNTS, type SidebarSectionId } from '@aleph/shared'
import { useSidebarSettings } from '../../hooks/useSidebarSettings.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Sidebar (TASKS.md, Sidebar, your answers of 2026-10-18): how
// many nodes Recent lists, and which of the sidebar's lists show, in what
// order: Pinned and Recent for now. They are the workspace's, and apply at
// once, as the theme does.

const NAMES: Record<SidebarSectionId, string> = { pinned: 'Pinned', recent: 'Recent' }
// In a set order, so a press moves the choice and never the segments.
const ORDER: Array<{ id: SidebarSectionId; label: string }> = [
  { id: 'pinned', label: 'Pinned first' },
  { id: 'recent', label: 'Recent first' },
]

export function SidebarSettingsSection() {
  const { settings, loaded, update } = useSidebarSettings()
  if (!loaded) return null
  const counts = RECENT_COUNTS.map((n) => ({ id: String(n), label: String(n) }))
  const first = settings.sections[0]!.id
  const setShown = (id: SidebarSectionId, shown: boolean) =>
    update({ ...settings, sections: settings.sections.map((s) => (s.id === id ? { ...s, shown } : s)) })
  const setFirst = (id: SidebarSectionId) => {
    if (id === first) return
    update({ ...settings, sections: [...settings.sections].reverse() })
  }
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
        <SettingsRow label="Order" description="Which list comes first under the sidebar's sections.">
          <SegmentedControl
            segments={ORDER}
            value={first}
            onChange={setFirst}
            label="Order"
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
