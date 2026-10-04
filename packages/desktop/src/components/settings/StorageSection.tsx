import { useCallback, useEffect, useState } from 'react'
import type { AssetStorageStats } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../../services/data-version-bridge.js'
import { ConfirmDialog } from '../ConfirmDialog.js'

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

  return (
    <>
      <div className="settings-pane-section-title">Storage</div>

      <div className="settings-field">
        <div className="settings-field-label">
          Attachments
          {stats !== null && (
            <span className="settings-field-value">
              {stats.files === 1 ? '1 file' : `${stats.files} files`} · {formatBytes(stats.bytes)}
            </span>
          )}
        </div>
        <div className="settings-storage-row">
          {stats === null ? (
            <span className="settings-storage-note">Counting…</span>
          ) : stats.unused.length === 0 ? (
            <span className="settings-storage-note">
              {cleaned !== null && cleaned > 0
                ? `${cleaned === 1 ? '1 file' : `${cleaned} files`} moved to the Trash.`
                : 'Every file is named by a block.'}
            </span>
          ) : (
            <>
              <span className="settings-storage-note">
                {stats.unused.length === 1
                  ? `1 file (${formatBytes(unusedBytes)}) is named by no block.`
                  : `${stats.unused.length} files (${formatBytes(unusedBytes)}) are named by no block.`}
              </span>
              <button type="button" className="btn" onClick={() => setConfirming(true)}>
                Clean up…
              </button>
            </>
          )}
        </div>
      </div>

      {confirming && stats !== null && (
        <ConfirmDialog
          title="Clean up unused attachments"
          body={
            <>
              <p>
                Move <strong>{stats.unused.length === 1 ? '1 file' : `${stats.unused.length} files`}</strong>{' '}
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
    </>
  )
}
