import { useCallback, useEffect, useState } from 'react'
import type { AssetStorageStats, TrashedAssets } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { FILE_LINKS_TOPIC } from '../../services/data-version-bridge.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { Switch } from '../buttons/Switch.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'
import { setRecordActivity, useRecordActivity } from '../../lib/record-activity.js'
import { FILE_MANAGER, REVEAL_IN_FILES, SYSTEM_NAME } from '../../lib/platform.js'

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
// Below them, Record activity: the activity log's switch, on by default, an
// app preference the main process keeps. Recent reads the log.

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const files = (n: number) => (n === 1 ? '1 file' : `${n} files`)

/** The files the system refused, among the unused the row counts: "them" when they are all of it. */
const refusedWhom = (refused: number, unused: number): string =>
  refused === unused ? (refused === 1 ? 'it' : 'them') : refused === 1 ? 'one of them' : `${refused} of them`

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
      .catch(() => setStats({ files: 0, bytes: 0, unused: [] }))
  }, [])
  // Counted again when a file link comes or goes anywhere (EA6): the numbers
  // follow edits made while the pane is open, and a mount that races a
  // pending autosave heals on the save's own change set.
  const writes = useTopicVersion(FILE_LINKS_TOPIC)
  useEffect(refresh, [refresh, writes])

  const cleanUp = useCallback(() => {
    setConfirming(false)
    setCleaned(null)
    setMoving(stats?.unused.length ?? 0)
    void (async () => {
      try {
        setCleaned(await localDataService.trashUnusedAssets())
      } catch (err) {
        setCleaned({ moved: 0, failed: [{ name: '', relPath: '', reason: err instanceof Error ? err.message : String(err) }] })
      } finally {
        setMoving(null)
        refresh()
      }
    })()
  }, [refresh, stats])

  const unusedBytes = stats?.unused.reduce((sum, u) => sum + u.bytes, 0) ?? 0

  // The files the system kept Aleph from moving, while they are still
  // there and still unused; a failed call names no file, only its error.
  const unusedNames = new Set(stats?.unused.map((u) => u.name) ?? [])
  const refused = cleaned?.failed.filter((f) => f.name !== '' && unusedNames.has(f.name)) ?? []
  const callError = cleaned?.failed.find((f) => f.name === '')?.reason ?? null
  const refusedNames = new Set(refused.map((f) => f.name))
  const cleanable = stats?.unused.filter((u) => !refusedNames.has(u.name)).length ?? 0

  // What the last cleanup did, in Aleph's words: the files it couldn't move
  // right after the count that holds them, then the ones it moved.
  const outcome =
    cleaned === null
      ? ''
      : [
          refused.length > 0
            ? `${SYSTEM_NAME} kept Aleph from moving ${refusedWhom(refused.length, stats?.unused.length ?? 0)}; ${FILE_MANAGER} can.`
            : '',
          cleaned.moved > 0
            ? refused.length > 0
              ? `${cleaned.moved === 1 ? '1 other' : `${cleaned.moved} others`} moved to the Trash.`
              : `${files(cleaned.moved)} moved to the Trash.`
            : '',
          callError ?? '',
        ].filter((part) => part !== '').join(' ')

  const unused =
    moving !== null
      ? `Moving ${files(moving)} to the Trash…`
      : stats === null
        ? 'Counting…'
        : stats.unused.length === 0
          ? outcome !== ''
            ? outcome
            : 'Every file is named by a block.'
          : [
              stats.unused.length === 1
                ? `1 file (${formatBytes(unusedBytes)}) is named by no block.`
                : `${stats.unused.length} files (${formatBytes(unusedBytes)}) are named by no block.`,
              outcome,
            ].filter((part) => part !== '').join(' ')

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
            <button type="button" className="btn" onClick={() => void localDataService.revealAssets(refused.map((f) => f.relPath))}>
              {REVEAL_IN_FILES}
            </button>
          )}
          {stats !== null && cleanable > 0 && (
            <button type="button" className="btn" disabled={moving !== null} onClick={() => setConfirming(true)}>
              Clean up…
            </button>
          )}
        </SettingsRow>
      </SettingsGroup>

      {recording !== null && (
        <SettingsGroup title="Activity">
          <SettingsRow
            label={SETTINGS.recordActivity.label}
            setting={SETTINGS.recordActivity.id}
            description="Aleph keeps where you go and what you do there for 14 days, on this computer only, and Recent reads it. Nothing reaches the workspace file."
          >
            <Switch checked={recording} onChange={record} label={SETTINGS.recordActivity.label} />
          </SettingsRow>
        </SettingsGroup>
      )}

      {confirming && stats !== null && (
        <ConfirmDialog
          title="Clean up unused attachments"
          body={
            <>
              <p>
                Move <strong>{files(stats.unused.length)}</strong>{' '}
                ({formatBytes(unusedBytes)}) to the Trash? No block names them, and they stay
                recoverable there.
              </p>
            </>
          }
          confirmLabel="Move to Trash"
          destructive
          onConfirm={cleanUp}
          onCancel={() => setConfirming(false)}
        />
      )}
    </SettingsPage>
  )
}
