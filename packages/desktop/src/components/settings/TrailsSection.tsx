import { useEffect, useState } from 'react'
import { localDataService } from '../../services/local-data-service.js'
import { chooseTrailTag } from '../../services/trail.js'
import { Switch } from '../buttons/Switch.js'
import { DefaultTagRow } from './DefaultTagRow.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Trails (TR1, docs/plans/trails.md): the workspace's trail tag,
// one tag or none, which every trail takes. Your word, 2026-10-07: a
// setting here, not a row in every tag's settings for the one or two that
// will be chosen. The choice is one undo step in the outline
// (`chooseTrailTag`).
//
// Below it, Record walks (TR2): the walk log's switch, on by default, an
// app preference the main process keeps.

const readTrailTag = () => localDataService.getTrailTag()

export function TrailsSection() {
  const [recording, setRecording] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .getRecordWalks()
      .then((on) => { if (!cancelled) setRecording(on) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const record = (on: boolean) => {
    setRecording(on)
    void localDataService.setRecordWalks(on).catch(() => {})
  }

  return (
    <SettingsPage>
      <SettingsGroup>
        <DefaultTagRow
          label="Default tag"
          description="Every trail takes this tag: the trails you have when you choose it, and each one you make after."
          read={readTrailTag}
          choose={chooseTrailTag}
        />
        {recording !== null && (
          <SettingsRow
            label="Record walks"
            description="Aleph keeps where you go and what you do there for 14 days, on this computer only. Nothing reaches the workspace file."
          >
            <Switch checked={recording} onChange={record} label="Record walks" />
          </SettingsRow>
        )}
      </SettingsGroup>
    </SettingsPage>
  )
}
