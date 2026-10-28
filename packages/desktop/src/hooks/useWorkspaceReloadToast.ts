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

/** The toast's words for files in the folder the load leaves out (EA12a): each named, up to three. */
export function leftOutToastText(files: readonly string[]): string {
  const named = files.length <= 3 ? files.join(', ') : `${files.slice(0, 2).join(', ')} and ${files.length - 2} more`
  return `Left out of the workspace: ${named}`
}

/**
 * Says each reload from the file in the window's toast, once the window has
 * read again; and each file the load leaves out, once a session.
 */
export function useWorkspaceReloadToast(): void {
  useEffect(() => localDataService.onWorkspaceReloaded(reload => showToast(reloadToastText(reload))), [])
  useEffect(() => localDataService.onWorkspaceLeftOut(files => showToast(leftOutToastText(files))), [])
}
