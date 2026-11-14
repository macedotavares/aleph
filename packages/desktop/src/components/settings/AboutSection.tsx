import { appVersion, versionLine, versionStage } from '../../lib/app-version.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › About (2026-11-14): Aleph's version, 0.phase.stage until the
// first public release, which is 1.0, then this build's count of commits and
// its commit, as macOS's About panel and the phone's menu show it. The text
// can be selected, to paste into a report.

export function AboutSection() {
  const v = appVersion()
  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsRow label="Version" description={v === null ? undefined : (versionStage(v.version) ?? undefined)}>
          <span className="settings-about-version">{v === null ? 'Not built' : versionLine(v)}</span>
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
