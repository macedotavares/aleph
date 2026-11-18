import { TRAIL_CONFIG } from '@aleph/shared'
import { SEARCH_ALL_LIMIT } from '../../hooks/useSearchAll.js'
import { localDataService } from '../../services/local-data-service.js'
import { PickerPopover } from './PickerPopover.js'
import { searchBlockItems } from './blockItems.js'

/**
 * Connect…'s picker (TQ1, docs/plans/trail-queries.md, Asking): the shared
 * `PickerPopover` for Y, the other end of "connect X to Y". It offers only
 * the blocks a question from X finds a path to by what you wrote, so no pick
 * leads nowhere (What Connect… offers, your answers of 2026-10-20): with
 * nothing typed, those edited last; typing searches them as Cmd+F searches
 * the workspace (TQ4), the blocks named from what is typed, then the text
 * search and the meaning index as one list. X itself and structure aren't
 * offered (an anchor, a year, month or day, a tag node, a container): it is
 * never a stop in the middle either, and the main process leaves it out, as
 * it leaves out what X holds one place down, a path to it the single step
 * "holds".
 */
export function ConnectPicker({
  anchorEl,
  fromId,
  onPick,
  onClose,
}: {
  anchorEl: HTMLElement | null
  fromId: string
  onPick: (toId: string) => void
  onClose: () => void
}) {
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={(query) => searchBlockItems(query, undefined, (q) => localDataService.connectCandidates(fromId, q, SEARCH_ALL_LIMIT))}
      placeholder="Connect to…"
      emptyText={(query) =>
        query.trim() === ''
          ? `Nothing connects to it within ${TRAIL_CONFIG.maxHops} hops.`
          : 'No connected blocks match.'}
      onPick={(item) => {
        onClose()
        onPick(item.id)
      }}
      onClose={onClose}
    />
  )
}
