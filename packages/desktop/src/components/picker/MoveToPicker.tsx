import { ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { formatBlockLabel } from '../../lib/calendar.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'

// Stands in for today's day block until it is picked: the day is created on
// the pick, so merely opening the picker never adds a day to the calendar.
const TODAY = 'move-to:today'

// The destinations offered before anything is typed.
const DEFAULTS: PickerItem[] = [
  { id: TODAY, label: 'Today', content: <SuggestionRow title="Today" /> },
  { id: LIBRARY_BLOCK_ID, label: 'Library', content: <SuggestionRow title="Library" /> },
]

/**
 * The `move to…` picker: the shared `PickerPopover` over every block, with
 * Today and the Library offered first. A block can't go under itself, a
 * descendant, the parent it is already in, an anchor other than the
 * Library, or a search node, whose children are its results.
 */
export function MoveToPicker({
  anchorEl,
  blockId,
  parentId,
  onMove,
  onClose,
}: {
  anchorEl: HTMLElement | null
  blockId: string
  parentId: string | null
  onMove: (destinationId: string) => void
  onClose: () => void
}) {
  const load = async (query: string): Promise<PickerItem[]> => {
    const q = query.trim()
    if (q === '') return DEFAULTS.filter((d) => d.id !== parentId)
    const hits = await localDataService.searchBlocks(q)
    return hits
      .filter((h) => {
        const id = h.block.id
        if (id === blockId || id === parentId) return false
        if (ANCHOR_BLOCK_IDS.has(id) && id !== LIBRARY_BLOCK_ID) return false
        if (h.block.kind === 'search') return false
        return !(h.ancestors ?? []).some((a) => a.blockId === blockId)
      })
      .map((h) => {
        const title = formatBlockLabel(h.block.content, h.ancestors)
        return {
          id: h.block.id,
          label: title,
          content: <SuggestionRow title={title} tags={h.tags} ancestors={h.ancestors} />,
        }
      })
  }

  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder="Move to…"
      emptyText="No blocks match."
      onPick={(item) => {
        onClose()
        if (item.id !== TODAY) {
          onMove(item.id)
          return
        }
        void localDataService.getOrCreateToday().then((path) => onMove(path.dayId))
      }}
      onClose={onClose}
    />
  )
}
