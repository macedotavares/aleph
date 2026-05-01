import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { localDataService } from '../services/local-data-service.js'

// Returns a mouseDown handler that, when the event target is inside an
// `.inline-link` span, navigates to the linked block by its absolute path.
//
// The handler must run on mouseDown (not click) so it can preventDefault
// before onFocus fires and the editor restores raw text — that would destroy
// the span before click could fire.
export function useLinkClickHoist(
  onNavigate: (blockId: string, fullPath: string[]) => void,
) {
  return useCallback(
    async (e: ReactMouseEvent<HTMLElement>) => {
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()
      let fullPath: string[]
      try {
        fullPath = await localDataService.getBlockAncestors(linkId)
      } catch {
        // Target block was trashed (or otherwise unreachable). Mark the
        // pill so the styling reflects its dangling state, and bail out
        // without navigating.
        target.dataset.trashed = 'true'
        return
      }
      onNavigate(linkId, fullPath)
    },
    [onNavigate],
  )
}
