import { ACTION_CATALOG } from '@aleph/shared'
import { useAssetStorageStats } from '../../hooks/useAssetStorageStats.js'
import { locationWords, useLocationState } from '../../hooks/usePlaceReadings.js'
import { publishingAvailable, usePublishedView } from '../../hooks/usePublished.js'
import { useWorkspaceDevices } from '../../hooks/useWorkspaceDevices.js'
import { useWorkspaceSettings } from '../../hooks/useWorkspaceSettings.js'
import { formatKeys } from '../../lib/actions.js'
import { formatBytes } from '../../lib/byte-size.js'
import { deviceLine } from '../../lib/device-line.js'
import { effectiveKeys } from '../../lib/keymap.js'
import { YOUR_COMPUTER } from '../../lib/platform.js'
import { SETTINGS_WORDS, handleLine } from '../../lib/published-words.js'
import { files } from '../../lib/storage-words.js'
import { SemanticIndexGroup } from './SemanticIndexGroup.js'
import { SettingsGroup, SettingsRow } from './SettingsLayout.js'

// The facts Settings › About shows under Updates: what Aleph knows that no
// row here lets you change (backlog #2299). Every other page holds only rows
// you can act on, so a new read-only row goes here
// (`settings-layout.test.ts`). Each group's text changes in place as what it
// reads does, with no motion, and a group with nothing to show isn't drawn.

/**
 * The devices that share the workspace (EA13c, docs/plans/ea13-devices-in-sync.md,
 * What you see, question 7): a row a device, read-only, this computer
 * first. Each row's text changes in place as its device's file does.
 */
function DevicesGroup() {
  const read = useWorkspaceDevices()
  if (read === null) return null
  return (
    <SettingsGroup title="Devices" note="The computers and phones that share this workspace through its synced folder.">
      {read.list.devices.map((d) => (
        <SettingsRow key={d.id} label={d.name} description={deviceLine(d, read.list.thisComputer, read.now)} />
      ))}
    </SettingsGroup>
  )
}

/**
 * The zone every time in the files is written in (docs/plans/home-time-zone.md):
 * the open records it, and changing it rewrites every file (a parked item of
 * its own).
 */
function TimeZoneGroup() {
  const { settings } = useWorkspaceSettings()
  if (settings.timeZone === null) return null
  return (
    <SettingsGroup title="Time zone">
      <SettingsRow label="Zone of the files" description={`Every time in this workspace’s files is written in this zone, wherever ${YOUR_COMPUTER} is.`}>
        <span className="settings-item-value" data-testid="workspace-time-zone">
          {settings.timeZone}
        </span>
      </SettingsRow>
    </SettingsGroup>
  )
}

/** How many files the workspace folder's `assets/` holds, and their size. Storage cleans up the unused ones. */
function AttachmentsGroup() {
  const { stats } = useAssetStorageStats()
  return (
    <SettingsGroup title="Attachments">
      <SettingsRow label="In the workspace folder">
        {stats !== null && (
          <span className="settings-item-value">
            {files(stats.files)} · {formatBytes(stats.bytes)}
          </span>
        )}
      </SettingsRow>
    </SettingsGroup>
  )
}

/** The handle and instance of each account, which sharing uses too: the group is named Publishing only where publishing is offered. */
function PublishingAccountsGroup() {
  const view = usePublishedView()
  if (!view.on || view.accounts.length === 0) return null
  return (
    <SettingsGroup {...(publishingAvailable() ? { title: SETTINGS_WORDS.group } : {})}>
      {view.accounts.flatMap(({ domain, handle }) => [
        <SettingsRow key={`${domain}-handle`} label={SETTINGS_WORDS.handle}>
          <span className="settings-item-value">{handleLine(handle, domain)}</span>
        </SettingsRow>,
        <SettingsRow key={`${domain}-instance`} label={SETTINGS_WORDS.instance}>
          <span className="settings-item-value">{domain}</span>
        </SettingsRow>,
      ])}
    </SettingsGroup>
  )
}

/**
 * How close Aleph's reading of where you are is, while Settings › Places
 * records it. When the system keeps your location from Aleph, Places shows
 * that instead, with the button that opens the system's settings.
 */
function LocationGroup() {
  const location = useLocationState()
  if (location.kind !== 'found' && location.kind !== 'reading') return null
  return (
    <SettingsGroup title="Places">
      <SettingsRow label="Where you are" description={locationWords(location)} />
    </SettingsGroup>
  )
}

/** The keys the app menu sets, which Settings › Shortcuts can't change and so doesn't list. */
function FixedShortcutsGroup() {
  return (
    <SettingsGroup title="Fixed shortcuts" note="The app menu sets these keys, so they can’t change.">
      {ACTION_CATALOG.filter((a) => a.fixed === true).map((a) => {
        const keys = effectiveKeys(a.id)
        return (
          <SettingsRow key={a.id} label={a.name}>
            {keys !== undefined && <span className="settings-item-value">{formatKeys(keys)}</span>}
          </SettingsRow>
        )
      })}
    </SettingsGroup>
  )
}

export function AboutFacts() {
  return (
    <>
      <DevicesGroup />
      <TimeZoneGroup />
      <SemanticIndexGroup />
      <AttachmentsGroup />
      <PublishingAccountsGroup />
      <LocationGroup />
      <FixedShortcutsGroup />
    </>
  )
}
