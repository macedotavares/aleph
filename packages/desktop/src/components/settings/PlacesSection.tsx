import { useEffect, useState } from 'react'
import { getNamedPlaces, getPlaces, namePlaceHere, setPlaceQuiet, setPlaces, type PlacesSettings } from '../../lib/ipc.js'
import { showToast } from '../../lib/toast.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Places (docs/plans/where-made.md): whether each node records
// where it was made, off until you turn it on, this Mac's; how finely; and
// the places you name where you stand (Home, Work), each linking the notes
// made inside it or recording nothing. Turning it on agrees to the lookup
// that names a place, OpenStreetMap's, which your location reaches then.

const PRECISIONS = [
  { id: 'address', label: 'Address' },
  { id: 'neighbourhood', label: 'Neighbourhood' },
  { id: 'city', label: 'City' },
] as const

export function PlacesSection() {
  const [settings, setSettings] = useState<PlacesSettings | null>(null)
  const [named, setNamed] = useState<Array<{ id: string; name: string; radius: number; quiet: boolean }>>([])
  const [naming, setNaming] = useState<string | null>(null)
  const refresh = () => void getNamedPlaces().then(setNamed, () => setNamed([]))
  useEffect(() => {
    void getPlaces().then(setSettings)
    refresh()
  }, [])
  if (settings === null) return null
  const set = async (patch: Partial<PlacesSettings>) => {
    setSettings(await setPlaces(patch))
    window.dispatchEvent(new Event('aleph:places-changed'))
  }
  const name = async () => {
    const text = naming?.trim() ?? ''
    if (text === '') return
    try {
      await namePlaceHere(text)
      setNaming(null)
      refresh()
    } catch (err) {
      showToast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'The place couldn’t be named.')
    }
  }
  return (
    <SettingsPage>
      <SettingsGroup note="Only where a note was made, never where it's edited. Turned on, your location goes to OpenStreetMap to name the place, and macOS asks once whether Aleph may read it.">
        <SettingsRow label="Record where notes are made" description="Each new row links to the place it was made in, shown on its page.">
          <Switch checked={settings.on} onChange={(on) => void set({ on })} label="Record where notes are made" />
        </SettingsRow>
        <SettingsRow label="How finely" description="Neighbourhood is about a kilometre; address about fifty metres; city about ten.">
          <SegmentedControl segments={PRECISIONS} value={settings.precision} onChange={(precision) => void set({ precision })} label="How finely" />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="Your places"
        note="A note made inside one of your places links to it ahead of the neighbourhood, or records nothing."
        actions={
          naming === null ? (
            <button type="button" className="btn" disabled={!settings.on} onClick={() => setNaming('')}>
              Name where you are…
            </button>
          ) : (
            <>
              <input className="input" autoFocus aria-label="The place's name" placeholder="Home" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void name()} />
              <button type="button" className="btn" onClick={() => void name()}>
                Name it
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setNaming(null)}>
                Cancel
              </button>
            </>
          )
        }
      >
        {named.length === 0 && <SettingsEmpty>None yet.</SettingsEmpty>}
        {named.map((p) => (
          <SettingsRow key={p.id} label={p.name} description={p.quiet ? 'Notes made here record nothing.' : 'Notes made here link to it.'}>
            <Switch
              checked={!p.quiet}
              onChange={(on) => void setPlaceQuiet(p.id, !on).then(refresh)}
              label={`Link notes made at ${p.name}`}
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
    </SettingsPage>
  )
}
