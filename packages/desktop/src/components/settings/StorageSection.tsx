import { useCallback, useEffect, useState } from 'react'
import type { AssetStorageStats } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../../services/data-version-bridge.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Storage (A3, docs/plans/attachments.md): what the workspace
// folder's assets/ holds, and the one deleter — "Clean up unused
// attachments" lists the files no block names and moves them to the OS
// trash, recomputed at action time in the main process so a stale list is
// never acted on. Other storage matters join this section as they come.

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const files = (n: number) => (n === 1 ? '1 file' : `${n} files`)

export function StorageSection() {
  const [stats, setStats] = useState<AssetStorageStats | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [cleaned, setCleaned] = useState<number | null>(null)

  const refresh = useCallback(() => {
    localDataService
      .assetStorageStats()
      .then(setStats)
      .catch(() => setStats({ files: 0, bytes: 0, unused: [] }))
  }, [])
  // Counted again after every main-process write, the way search results
  // are: the numbers follow edits made while the pane is open, and a mount
  // that races a pending autosave heals on the save's own bump.
  const writes = useTopicVersion(GRAPH_CHANGED_TOPIC)
  useEffect(refresh, [refresh, writes])

  const cleanUp = useCallback(() => {
    setConfirming(false)
    void (async () => {
      const count = await localDataService.trashUnusedAssets()
      setCleaned(count)
      refresh()
    })()
  }, [refresh])

  const unusedBytes = stats?.unused.reduce((sum, u) => sum + u.bytes, 0) ?? 0

  const unused =
    stats === null
      ? 'Counting…'
      : stats.unused.length === 0
        ? cleaned !== null && cleaned > 0
          ? `${files(cleaned)} moved to the Trash.`
          : 'Every file is named by a block.'
        : stats.unused.length === 1
          ? `1 file (${formatBytes(unusedBytes)}) is named by no block.`
          : `${stats.unused.length} files (${formatBytes(unusedBytes)}) are named by no block.`

  return (
    <SettingsPage title="Storage">
      <SettingsGroup title="Attachments">
        <SettingsRow label="In the workspace folder">
          {stats !== null && (
            <span className="settings-item-value">
              {files(stats.files)} · {formatBytes(stats.bytes)}
            </span>
          )}
        </SettingsRow>
        <SettingsRow label="Unused" description={unused}>
          {stats !== null && stats.unused.length > 0 && (
            <button type="button" className="btn" onClick={() => setConfirming(true)}>
              Clean up…
            </button>
          )}
        </SettingsRow>
      </SettingsGroup>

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
