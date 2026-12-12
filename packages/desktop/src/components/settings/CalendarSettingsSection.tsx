import { CALENDAR_LEVELS, type CalendarLevel } from '@aleph/shared'
import { useCalendarContinuous, useCalendarLevelTag } from '../../hooks/useCalendarView.js'
import { Switch } from '../buttons/Switch.js'
import { DefaultTagRow } from './DefaultTagRow.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'

// Settings › Calendar (VZ2, docs/plans/virtualization.md): how the
// Calendar shows its days. A choice applies at once, as the theme does.
//
// Its Tags group (backlog #59, docs/plans/calendar-tags.md): one tag for
// every year, one for every month and one for every day, each the row the
// PDFs' default tag uses. A choice is the workspace's setting, kept by the
// tag's id, and takes no undo step, as no setting does: choosing again puts
// it back. States: none chosen, a tag chosen (its chip), and a tag in the
// Trash, which reads None until it is restored. No motion of its own: the
// chip changes in place and a day on screen redraws in place.

const LEVEL_ROWS: Record<CalendarLevel, { setting: (typeof SETTINGS)['calendarDayTag']; description: string }> = {
  year: { setting: SETTINGS.calendarYearTag, description: 'Every year carries this tag and shows its properties.' },
  month: { setting: SETTINGS.calendarMonthTag, description: 'Every month carries this tag and shows its properties.' },
  day: { setting: SETTINGS.calendarDayTag, description: 'Every day carries this tag and shows its properties, past days included.' },
}

function LevelTagRow({ level }: { level: CalendarLevel }) {
  const { read, choose } = useCalendarLevelTag(level)
  const row = LEVEL_ROWS[level]
  return <DefaultTagRow label={row.setting.label} setting={row.setting.id} description={row.description} read={read} choose={choose} />
}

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
      <SettingsGroup
        title="Tags"
        note="The Calendar shows these tags’ properties without the tags’ names beside each date. Choose None to remove a tag. The values you filled in stay."
      >
        {CALENDAR_LEVELS.map((level) => (
          <LevelTagRow key={level} level={level} />
        ))}
      </SettingsGroup>
    </SettingsPage>
  )
}
