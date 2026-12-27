import { useCallback, useEffect, useState } from 'react'
import type { AssetStorageStats, TrashedAssets } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { FILE_LINKS_TOPIC } from '../../services/data-version-bridge.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'
import { setRecordActivity, useRecordActivity } from '../../lib/record-activity.js'
import { REVEAL_IN_FILES, THIS_COMPUTER } from '../../lib/platform.js'
import { formatBytes } from '../../lib/byte-size.js'
import { files, heldOf, unusedLine } from '../../lib/storage-words.js'
import { Button } from '../buttons/Button.js'
import { CleanUpDialog } from './CleanUpDialog.js'

// Settings › Storage (A3, docs/plans/attachments.md): what the workspace
// folder's assets/ holds, and the one deleter — "Clean up unused
// attachments" lists the files no block names and moves them to the OS
// trash, recomputed at action time in the main process so a stale list is
// never acted on. While it runs the row says so; after it, the folder is
// counted again, whatever happened, and the row says how many went (your
// Inbox, 2026-11-16: a refused file stopped the run, the error went nowhere,
// and the row kept its number).
//
// A file the system kept Aleph from moving is named in Aleph's words, with a
// button that shows those files in the file manager, selected, which can
// move them (your answer, 2026-11-16). macOS lists on each file in a folder
// it guards (iCloud Drive, Desktop, Documents) the apps it lets change it,
// and an ad-hoc signed build can come to be another app to it: the files
// the builds of 12 to 21 October brought in can't be moved by today's.
// Remove the button once R1 signs Aleph and a cleanup has taken the files
// from before it (docs/roadmap.md, R1). Other storage matters join this
// section as they come.
//
// Clean up… opens the dialog with each cleanable file listed (preview, name,
// size, a tick box ticked by default) and Select all and Clear selection;
// only the ticked files are sent, and the main process still skips any that
// became used meanwhile (backlog #1354).
//
// Below them, Record activity: the activity log's switch, on by default, an
// app preference the main process keeps. Recent reads the log.

export function StorageSection() {
  const [stats, setStats] = useState<AssetStorageStats | null>(null)
  const [confirming, setConfirming] = useState(false)
  // The files being moved while a cleanup runs, then what it did.
  const [moving, setMoving] = useState<number | null>(null)
  const [cleaned, setCleaned] = useState<TrashedAssets | null>(null)
  // Held once for the window, which Cmd+K's action sets too.
  const recording = useRecordActivity()
  const record = setRecordActivity

  const refresh = useCallback(() => {
    localDataService
      .assetStorageStats()
      .then(setStats)
      .catch(() => { setStats({ files: 0, bytes: 0, unused: [], held: null }) })
  }, [])
  // Counted again when a file link comes or goes anywhere (EA6): the numbers
  // follow edits made while the pane is open, and a mount that races a
  // pending autosave heals on the save's own change set.
  const writes = useTopicVersion(FILE_LINKS_TOPIC)
  useEffect(refresh, [refresh, writes])

  // The files the system kept Aleph from moving, while they are still
  // there and still unused; a failed call names no file, only its error.
  const unusedNames = new Set(stats?.unused.map((u) => u.name) ?? [])
  const refused = cleaned?.failed.filter((f) => f.name !== '' && unusedNames.has(f.name)) ?? []
  const refusedNames = new Set(refused.map((f) => f.name))
  const cleanFiles = stats?.unused.filter((u) => !refusedNames.has(u.name)) ?? []
  const cleanable = cleanFiles.length

  // The files all went, or the list is otherwise empty: the dialog has nothing to show.
  useEffect(() => {
    if (confirming && stats !== null && cleanable === 0) setConfirming(false)
  }, [confirming, stats, cleanable])

  const cleanUp = useCallback((names: string[]) => {
    setConfirming(false)
    setCleaned(null)
    setMoving(names.length)
    void (async () => {
      try {
        setCleaned(await localDataService.trashUnusedAssets(names))
      } catch (err) {
        // The call failed whole: the row says so in its own words, the reason to the log.
        console.error('[storage] the clean-up failed:', err)
        setCleaned({ moved: 0, failed: [{ name: '', relPath: '', reason: err instanceof Error ? err.message : String(err) }], held: null })
      } finally {
        setMoving(null)
        refresh()
      }
    })()
  }, [refresh])

  // What the last cleanup did, in Aleph's words (`lib/storage-words.ts`):
  // the files it couldn't move right after the count that holds them, then
  // the ones it moved.
  const unused = unusedLine({
    moving,
    unused: stats?.unused ?? null,
    held: heldOf(stats),
    cleaned: cleaned === null ? null : { refused: refused.length, moved: cleaned.moved, failed: cleaned.failed.some((f) => f.name === '') },
  })

  return (
    <SettingsPage>
      <SettingsGroup title="Attachments">
        <SettingsRow label="In the workspace folder">
          {stats !== null && (
            <span className="settings-item-value">
              {files(stats.files)} · {formatBytes(stats.bytes)}
            </span>
          )}
        </SettingsRow>
        <SettingsRow label="Unused" description={unused}>
          {refused.length > 0 && moving === null && (
            <Button onClick={() => void localDataService.revealAssets(refused.map((f) => f.relPath))}>
              {REVEAL_IN_FILES}
            </Button>
          )}
          {stats !== null && cleanable > 0 && (
            <Button disabled={moving !== null} onClick={() => { setConfirming(true) }}>
              Clean up…
            </Button>
          )}
        </SettingsRow>
      </SettingsGroup>

      {recording !== null && (
        <SettingsGroup title="Activity">
          <SettingsRow
            label={SETTINGS.recordActivity.label}
            setting={SETTINGS.recordActivity.id}
            description={`Aleph keeps a record of where you go in it and what you do there, for 14 days, on ${THIS_COMPUTER} only. Recent is built from it. None of it goes into the workspace’s files.`}
          >
            <Switch checked={recording} onChange={record} label={SETTINGS.recordActivity.label} />
          </SettingsRow>
        </SettingsGroup>
      )}

      {confirming && cleanable > 0 && (
        <CleanUpDialog files={cleanFiles} onConfirm={cleanUp} onCancel={() => { setConfirming(false) }} />
      )}
    </SettingsPage>
  )
}
