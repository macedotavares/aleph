import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { localDataService } from '../services/local-data-service.js'

// Returns a mouseDown handler that, when the event target is inside an
// `.inline-link` span, navigates to the linked block by its absolute path.
//
// The handler must run on mouseDown (not click) so it can preventDefault
// before onFocus fires and the editor restores raw text — that would destroy
// the span before click could fire.
//
// If `onAltClick` is supplied and the event has the Alt modifier, it is
// invoked with the link block id instead of `onNavigate`. Used to open an
// in-place portal view rather than hoist into the linked node.
export function useLinkClickHoist(
  onNavigate: (blockId: string, fullPath: string[]) => void,
  onAltClick?: (linkBlockId: string) => void,
) {
  return useCallback(
    async (e: ReactMouseEvent<HTMLElement>) => {
      // Primary button only. A right-click is the row menu's, which offers
      // "Edit label" on a pill; navigating on its mousedown left the row
      // before the menu could open.
      if (e.button !== 0) return
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()

      // Trashed-pill check applies to both routes — verify the target is
      // reachable before doing anything.
      try {
        // Alt-click: open portal. We don't need the full ancestor path for
        // the portal (it works against the canonical block id) but we still
        // resolve ancestors to inherit the same dangling-pill detection.
        if (onAltClick && e.altKey) {
          await localDataService.getBlockAncestors(linkId)
          onAltClick(linkId)
          return
        }
        const fullPath = await localDataService.getBlockAncestors(linkId)
        onNavigate(linkId, fullPath)
      } catch {
        // Target block was trashed (or otherwise unreachable). Mark the
        // pill so the styling reflects its dangling state, and bail out.
        target.dataset.trashed = 'true'
      }
    },
    [onNavigate, onAltClick],
  )
}
