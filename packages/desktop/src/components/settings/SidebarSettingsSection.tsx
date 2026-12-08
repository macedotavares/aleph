import { Fragment } from 'react'
import { RECENT_COUNTS, type SidebarSectionId } from '@aleph/shared'
import { useSidebarSettings } from '../../hooks/useSidebarSettings.js'
import { CollapsibleBody } from '../CollapsibleBody.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS, sidebarListSetting } from '../../lib/settings-catalog.js'

// Settings › Sidebar (TASKS.md, Sidebar, your answers of 2026-10-18): how
// many nodes Recent lists, and which of the sidebar's lists show: Pinned
// and Recent for now, more to come. Their order is set on the sidebar
// itself, by dragging (TASKS.md, Sidebar, 2026-10-19). They are the
// workspace's, kept in its settings, and apply at once in every window.
// Recent's count sits right under Recent's switch, only while it's on (your
// word of 2026-11-16): it grows in and out as a fold does (CollapsibleBody,
// design-system's Motion), and while it's hidden, Cmd+K's "Nodes in Recent"
// lands on Recent's switch.

const NAMES: Record<SidebarSectionId, string> = { pinned: 'Pinned', recent: 'Recent' }

export function SidebarSettingsSection() {
  const { settings, update } = useSidebarSettings()
  const counts = RECENT_COUNTS.map((n) => ({ id: String(n), label: String(n) }))
  const setShown = (id: SidebarSectionId, shown: boolean) =>
    { update({ ...settings, sections: settings.sections.map((s) => (s.id === id ? { ...s, shown } : s)) }) }
  return (
    <SettingsPage>
      <SettingsGroup title="Lists">
        {settings.sections.map((s) => (
          <Fragment key={s.id}>
            <SettingsRow
              label={NAMES[s.id]}
              setting={sidebarListSetting(s.id, NAMES[s.id]).id}
              standsInFor={s.id === 'recent' && !s.shown ? SETTINGS.recentCount.id : undefined}
            >
              <Switch checked={s.shown} onChange={(on) => { setShown(s.id, on) }} label={`Show ${NAMES[s.id]}`} />
            </SettingsRow>
            {s.id === 'recent' && (
              <CollapsibleBody open={s.shown} className="settings-item-fold">
                <SettingsRow label={SETTINGS.recentCount.label} setting={SETTINGS.recentCount.id} description="How many nodes Recent lists: the ones you opened last, the page in view among them.">
                  <SegmentedControl
                    segments={counts}
                    value={String(settings.recentCount)}
                    onChange={(n) => { update({ ...settings, recentCount: Number(n) }) }}
                    label={SETTINGS.recentCount.palette}
                  />
                </SettingsRow>
              </CollapsibleBody>
            )}
          </Fragment>
        ))}
      </SettingsGroup>
    </SettingsPage>
  )
}
