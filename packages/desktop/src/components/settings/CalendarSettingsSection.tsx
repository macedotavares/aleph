import { useCalendarContinuous } from '../../hooks/useCalendarView.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Calendar (VZ2, docs/plans/virtualization.md): how the
// Calendar shows its days. A choice applies at once, as the theme does.

export function CalendarSettingsSection() {
  const { continuous, setContinuous } = useCalendarContinuous()
  return (
    <SettingsPage title="Calendar">
      <SettingsGroup>
        <SettingsRow
          label="Continuous scrolling"
          description="Every day in one page, newest first, opening on today: the days before it below, two weeks ahead above. Every way to a day, a link or a crumb, opens it here."
        >
          <Switch checked={continuous} onChange={setContinuous} label="Continuous scrolling" />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
