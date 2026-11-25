import { useCalendarContinuous } from '../../hooks/useCalendarView.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'

// Settings › Calendar (VZ2, docs/plans/virtualization.md): how the
// Calendar shows its days. A choice applies at once, as the theme does.

export function CalendarSettingsSection() {
  const { continuous, setContinuous } = useCalendarContinuous()
  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsRow
          label={SETTINGS.continuous.label}
          setting={SETTINGS.continuous.id}
          description="Shows every day on one page, opening on today, with a week ahead above it and the days before it below. Any link to a day opens it there."
        >
          <Switch checked={continuous} onChange={setContinuous} label={SETTINGS.continuous.label} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
