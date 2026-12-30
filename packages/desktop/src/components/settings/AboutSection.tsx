import { Button } from '../buttons/Button.js'
import { Switch } from '../buttons/Switch.js'
import { appVersion, versionLine, versionStage } from '../../lib/app-version.js'
import { checkForUpdates, downloadUpdate, installUpdate, setUpdateAuto, updateLine, useUpdateSettings, useUpdateState } from '../../lib/updates.js'
import { AboutFacts } from './AboutFacts.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › About (2026-11-14): Aleph's version, 0.phase.stage until the
// first public release, which is 1.0, then this build's count of commits and
// its commit, as macOS's About panel and the phone's menu show it. The text
// can be selected, to paste into a report. Under it, Updates
// (docs/plans/test-releases.md): whether a new version downloads on its own,
// and where the last check stands. Under that, every fact Aleph has to
// show that nothing in Settings changes (`AboutFacts`, backlog #2299).

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function AboutSection() {
  const v = appVersion()
  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsRow label="Version" description={v === null ? undefined : (versionStage(v.version) ?? undefined)}>
          <span className="settings-about-version">{v === null ? 'Not built' : versionLine(v)}</span>
        </SettingsRow>
      </SettingsGroup>
      <UpdatesGroup />
      <AboutFacts />
    </SettingsPage>
  )
}

function UpdatesGroup() {
  const state = useUpdateState()
  const settings = useUpdateSettings()
  const busy = state.phase === 'checking' || state.phase === 'downloading'
  return (
    <SettingsGroup title="Updates">
      <SettingsRow
        label="Update automatically"
        description="Download a new version as soon as Aleph finds it. It installs when you restart, or the next time you quit."
      >
        <Switch checked={settings.auto} onChange={(on) => void setUpdateAuto(on)} label="Update automatically" disabled={state.phase === 'off'} />
      </SettingsRow>
      <SettingsRow label="Check for updates" description={updateLine(state, clock)}>
        {state.phase === 'ready' ? (
          <Button variant="primary" onClick={() => void installUpdate()}>
            Restart to update
          </Button>
        ) : state.phase === 'available' ? (
          <Button variant="primary" onClick={() => void downloadUpdate()}>
            Download
          </Button>
        ) : (
          <Button disabled={busy || state.phase === 'off'} onClick={() => void checkForUpdates()}>
            Check now
          </Button>
        )}
      </SettingsRow>
    </SettingsGroup>
  )
}
