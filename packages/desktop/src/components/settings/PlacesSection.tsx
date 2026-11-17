import { useEffect, useState } from 'react'
import { readPlaceNow, useLocationState, type LocationState } from '../../hooks/usePlaceReadings.js'
import { errorWords } from '../../lib/error-words.js'
import { getNamedPlaces, getPlaces, namePlaceHere, openLocationSettings, setPlaceQuiet, setPlaces, type PlacesSettings } from '../../lib/ipc.js'
import { LOCATION_SETTINGS, SYSTEM_NAME } from '../../lib/platform.js'
import { showToast } from '../../lib/toast.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsEmpty, SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { CollapsibleBody } from '../CollapsibleBody.js'

// Settings › Places (docs/plans/where-made.md): whether each node records
// where it was made, off until you turn it on, this Mac's; how finely; and
// the places you name where you stand (Home, Work), each linking the notes
// made inside it or recording nothing. Turning it on agrees to the lookup
// that names a place, OpenStreetMap's, which your location reaches then.
// While it's on, a row says what the window knows of where you are: when
// the system keeps your location from Aleph, it says where to allow it,
// with a button to that pane. Its words change in place, with no motion.

const PRECISIONS = [
  { id: 'address', label: 'Address' },
  { id: 'neighbourhood', label: 'Neighbourhood' },
  { id: 'city', label: 'City' },
] as const

/** What the location row says for each state: the system's settings named where it can open them. */
function locationWords(state: LocationState): string {
  const where = LOCATION_SETTINGS === null ? 'in your system’s location settings' : `under ${LOCATION_SETTINGS}`
  switch (state.kind) {
    case 'found':
      return `Aleph knows where you are, to within about ${Math.max(10, Math.round(state.accuracy / 10) * 10)} metres.`
    case 'denied':
      return `${SYSTEM_NAME} doesn’t let Aleph read your location. Allow Aleph ${where}.`
    case 'unavailable':
      return `${SYSTEM_NAME} couldn’t tell where you are. Check that location services are on ${where}.`
    default:
      return 'Reading where you are…'
  }
}

export function PlacesSection() {
  const [settings, setSettings] = useState<PlacesSettings | null>(null)
  const [named, setNamed] = useState<Array<{ id: string; name: string; radius: number; quiet: boolean }>>([])
  const [naming, setNaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const location = useLocationState()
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
  // A place named where you stand waits for a fresh reading: the last one may be gone or stale.
  const name = async () => {
    const text = naming?.trim() ?? ''
    if (text === '' || busy) return
    setBusy(true)
    try {
      const where = await readPlaceNow()
      if (where.kind !== 'found') {
        showToast(locationWords(where))
      } else {
        await namePlaceHere(text)
        setNaming(null)
        refresh()
      }
    } catch (err) {
      showToast(errorWords(err, 'The place couldn’t be named.'))
    } finally {
      setBusy(false)
    }
  }
  const blocked = location.kind === 'denied' || location.kind === 'unavailable'
  return (
    <SettingsPage>
      <SettingsGroup note={`Only where a note was made, never where it's edited. Turned on, your location goes to OpenStreetMap to name the place, and ${SYSTEM_NAME} asks once whether Aleph may read it.`}>
        <SettingsRow label="Record where notes are made" description="Each new row links to the place it was made in, shown on its page and in its bullet's tooltip.">
          <Switch checked={settings.on} onChange={(on) => void set({ on })} label="Record where notes are made" />
        </SettingsRow>
        {/* What's under the switch, only while it's on, growing in and out as a fold does (your Inbox of 2026-11-17, as Recent's count). */}
        <CollapsibleBody open={settings.on} className="settings-item-fold">
          {/* The system keeping your location from Aleph is a warning (your Inbox of 2026-11-17). */}
          <SettingsRow label="Where you are" description={locationWords(location)} warning={blocked}>
            {blocked && LOCATION_SETTINGS !== null && (
              <button type="button" className="btn" onClick={() => void openLocationSettings()}>
                Open location settings
              </button>
            )}
          </SettingsRow>
          <SettingsRow label="How finely" description="Neighbourhood is about a kilometre; address about fifty metres; city about ten.">
            <SegmentedControl segments={PRECISIONS} value={settings.precision} onChange={(precision) => void set({ precision })} label="How finely" />
          </SettingsRow>
        </CollapsibleBody>
      </SettingsGroup>
      <CollapsibleBody open={settings.on} className="settings-group-fold">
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
              <button type="button" className="btn" disabled={busy} onClick={() => void name()}>
                {busy ? 'Reading where you are…' : 'Name it'}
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
      </CollapsibleBody>
    </SettingsPage>
  )
}
