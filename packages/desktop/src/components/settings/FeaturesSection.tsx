import { useState } from 'react'
import { setFeature, useFeatures } from '../../lib/features.js'
import { SETTINGS } from '../../lib/settings-catalog.js'
import { THIS_COMPUTER } from '../../lib/platform.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Features (backlog 01a1ee41, your answers of 2026-11-18): the
// Graph and the Map, each turned off or on for this computer alone. A
// section turned off leaves no trace in Aleph: no sidebar row, no Cmd+digit
// (the others close up), no palette action, no entry in a row's menu, no
// Settings of its own. The Graph off stops its upkeep as you write; turned on
// again, it is built from your notes before its switch answers, each node
// where you left it, and its row says so while it is.

export function FeaturesSection() {
  const features = useFeatures()
  const [building, setBuilding] = useState(false)
  const setGraph = async (on: boolean) => {
    if (!on) return setFeature('graph', false)
    setBuilding(true)
    try {
      await setFeature('graph', true)
    } finally {
      setBuilding(false)
    }
  }
  return (
    <SettingsPage>
      <SettingsGroup title="Sections" note={`These switches apply to ${THIS_COMPUTER} alone. Your other computers keep their own.`}>
        <SettingsRow
          label={SETTINGS.graph.label}
          setting={SETTINGS.graph.id}
          description={
            building
              ? 'Building the Graph…'
              : 'Your nodes and the links between them. Turned off, it leaves the sidebar, the shortcuts and every menu, and Aleph stops updating it as you write. Turned on again, it’s built from your notes, each node where you left it.'
          }
        >
          <Switch checked={features.graph} disabled={building} onChange={(on) => void setGraph(on)} label={SETTINGS.graph.label} />
        </SettingsRow>
        <SettingsRow
          label={SETTINGS.map.label}
          setting={SETTINGS.map.id}
          description="Your locations on a map of the world. Turned off, it leaves the sidebar, the shortcuts and every menu, and your locations stay as they are."
        >
          <Switch checked={features.map} onChange={(on) => void setFeature('map', on)} label={SETTINGS.map.label} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
