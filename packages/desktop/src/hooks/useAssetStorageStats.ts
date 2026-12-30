import { useCallback, useEffect, useState } from 'react'
import type { AssetStorageStats } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { FILE_LINKS_TOPIC } from '../services/data-version-bridge.js'

/**
 * What the workspace folder's `assets/` holds, for Settings › About's count
 * and Settings › Storage's clean-up. Null while it's counted, and `refresh`
 * counts again after a clean-up.
 */
export function useAssetStorageStats(): { stats: AssetStorageStats | null; refresh: () => void } {
  const [stats, setStats] = useState<AssetStorageStats | null>(null)
  const refresh = useCallback(() => {
    localDataService
      .assetStorageStats()
      .then(setStats)
      .catch(() => {
        setStats({ files: 0, bytes: 0, unused: [], held: null })
      })
  }, [])
  // Counted again when a file link comes or goes anywhere (EA6): the numbers
  // follow edits made while the pane is open, and a mount that races a
  // pending autosave heals on the save's own change set.
  const writes = useTopicVersion(FILE_LINKS_TOPIC)
  useEffect(refresh, [refresh, writes])
  return { stats, refresh }
}
