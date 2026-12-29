import { SHARED_BLOCK_ID } from '@aleph/org'
import { ANCHOR_LABELS, HOME_BLOCK_ID, type BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'
import { searchBlockItems } from './blockItems.js'

// Stands in for today's day block until it is picked: the day is created on
// the pick, so merely opening the picker never adds a day to the calendar.
const TODAY = 'move-to:today'

const NOTEBOOK = ANCHOR_LABELS[HOME_BLOCK_ID] ?? ''

// The destinations offered before anything is typed.
const DEFAULTS: PickerItem[] = [
  { id: TODAY, label: 'Today', content: <SuggestionRow title="Today" /> },
  { id: HOME_BLOCK_ID, label: NOTEBOOK, content: <SuggestionRow title={NOTEBOOK} /> },
]

/**
 * The `move to…` picker: the shared `PickerPopover` over every block, with
 * Today and Notebook offered first, then the blocks edited most recently. A block can't go under itself, a
 * descendant, the parent it is already in, an anchor other than Notebook (the
 * Library files itself, O7, and `searchBlockItems` never offers it), or a search node, whose children are its
 * results. With several
 * blocks (a selection, O3) none of them nor anything under them is offered.
 */
export function MoveToPicker({
  anchorEl,
  blockIds,
  parentId,
  onMove,
  onClose,
}: {
  anchorEl: HTMLElement | null
  blockIds: string[]
  /** The parent all of them share, if any: it is not offered. */
  parentId: string | null
  onMove: (destinationId: string) => void
  onClose: () => void
}) {
  const moving = new Set(blockIds)
  const allowed = (h: BlockWithPlacement): boolean => {
    const id = h.block.id
    if (moving.has(id) || id === parentId) return false
    // A node goes under Shared by being shared, never by a move.
    if (h.block.kind === 'search' || id === SHARED_BLOCK_ID) return false
    return !(h.ancestors ?? []).some((a) => moving.has(a.blockId))
  }
  const load = async (query: string): Promise<PickerItem[]> => {
    const q = query.trim()
    // Nothing typed: Today and Notebook, then the blocks edited most recently
    // (Notebook is already listed).
    if (q === '') {
      const recent = await searchBlockItems('', (h) => h.block.id !== HOME_BLOCK_ID && allowed(h))
      return [...DEFAULTS.filter((d) => d.id !== parentId), ...recent]
    }
    return searchBlockItems(q, allowed)
  }

  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder="Move to…"
      emptyText="No nodes match."
      onPick={(item) => {
        onClose()
        if (item.id !== TODAY) {
          onMove(item.id)
          return
        }
        void localDataService.getOrCreateToday().then((path) => {
          onMove(path.dayId)
        })
      }}
      onClose={onClose}
    />
  )
}
