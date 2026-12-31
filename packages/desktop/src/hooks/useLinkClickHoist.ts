import { useCallback } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { dateOfId } from '@aleph/shared'
import { heldBlocks } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { useOpenElsewhere } from './useOpenElsewhere.js'

// Returns a mouseDown handler that, when the event target is inside an
// `.inline-link` span, opens the linked block. A link is a jump: the page
// opens with no path, and Back returns here
// (docs/plans/library-out-of-paths.md, §1).
//
// The handler must run on mouseDown (not click) so it can preventDefault
// before onFocus fires and the editor restores raw text — that would destroy
// the span before click could fire.
//
// If `onAltClick` is supplied and the event has the Alt modifier, it is
// invoked with the link block id instead of `onNavigate`. Used to open an
// in-place portal view rather than hoist into the linked node. With Cmd, it
// opens in a new tab, with Shift in the side pane (`useOpenElsewhere`).
export function useLinkClickHoist(
  onNavigate: (blockId: string) => void,
  onAltClick?: (linkBlockId: string) => void,
) {
  const openElsewhere = useOpenElsewhere()
  return useCallback(
    async (e: ReactMouseEvent<HTMLElement>) => {
      // Primary button only. A right-click is the row menu's, which offers
      // "Edit label" on a pill; navigating on its mousedown left the row
      // before the menu could open.
      if (e.button !== 0) return
      const target = (e.target as HTMLElement).closest<HTMLElement>('.inline-link')
      if (!target) return
      const linkId = target.dataset.linkId
      // A mention of a node this workspace doesn't hold, in a shared row, goes nowhere (`SharedMarks.tsx`).
      if (!linkId || target.dataset.private !== undefined) return
      // A link to the page it sits on goes nowhere (design-system D52): the
      // press is the text's, as its cursor says.
      if (target.closest('[data-page-id]')?.getAttribute('data-page-id') === linkId) return
      e.preventDefault()
      e.stopPropagation()

      // Trashed-pill check applies to both routes — verify the target is
      // reachable before doing anything.
      try {
        // A day the Calendar hasn't made yet, which a shared row can mention, is made by the visit.
        if (dateOfId(linkId) !== null) await heldBlocks([linkId])
        // Asking for the target's ancestors is the dangling-pill check: it
        // throws for a block in the trash.
        await localDataService.getBlockAncestors(linkId)
        // Alt-click: open portal.
        if (onAltClick && e.altKey) {
          onAltClick(linkId)
          return
        }
        if (openElsewhere(linkId, e)) return
        onNavigate(linkId)
      } catch {
        // why: target block was trashed (or otherwise unreachable). Mark the
        // pill so the styling reflects its dangling state, and bail out.
        target.dataset.trashed = 'true'
      }
    },
    [onNavigate, onAltClick, openElsewhere],
  )
}
