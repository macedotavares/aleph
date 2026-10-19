import { useEffect } from 'react'
import type { WorkspaceReload } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { showToast } from '../lib/toast.js'

/** The toast's words for a reload from the file (LR1, docs/plans/live-reload.md). */
export function reloadToastText(reload: WorkspaceReload): string {
  const { headings, conflicts } = reload
  const updated = headings === 0 ? 'Updated from the file' : `Updated from the file: ${headings} heading${headings === 1 ? '' : 's'}`
  return conflicts === 0 ? updated : `${updated}, ${conflicts} kept beside yours`
}

/** Says each reload from the file in the window's toast, once the window has read again. */
export function useWorkspaceReloadToast(): void {
  useEffect(() => localDataService.onWorkspaceReloaded(reload => showToast(reloadToastText(reload))), [])
}
