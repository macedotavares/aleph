import { useRef } from 'react'
import { canonicalTagName, displayTagName, foldValueText } from '@aleph/shared'
import { useTagBlocks } from '../../hooks/useTagBlocks.js'
import { useSelectionFacts } from '../../hooks/useSelectionFacts.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from '../picker/PickerPopover.js'

// The rows' toolbar's pickers for tags (backlog #112, docs/plans/rows-toolbar.md,
// part 2), each the one searchable picker (`PickerPopover`) in the toolbar's
// place, over the selected blocks. Set property's is `picker/SetFieldPicker.tsx`.

interface Props {
  anchorEl: HTMLElement
  blockIds: readonly string[]
  onClose: () => void
}

const count = (n: number): string => n.toLocaleString('en')
const matches = (label: string, query: string): boolean => foldValueText(label).includes(foldValueText(query.trim()))

/** Add tag: the tags that match what is typed, then a new one by that name; it lands on every selected block. */
export function AddTagPicker({ anchorEl, blockIds, onClose }: Props) {
  const { tagBlocks } = useTagBlocks()
  const { findTags } = useSelectionFacts([])
  const load = async (query: string): Promise<PickerItem[]> => {
    const found = await findTags(query.trim())
    const items = found.map((tag) => ({ id: tag, label: `#${displayTagName(tag)}`, content: <SuggestionRow title={`#${displayTagName(tag)}`} /> }))
    const made = canonicalTagName(query)
    if (made !== '' && !found.includes(made))
      items.push({ id: made, label: `Create #${displayTagName(made)}`, content: <SuggestionRow title={`Create #${displayTagName(made)}`} /> })
    return items
  }
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder={`Tag ${count(blockIds.length)} nodes…`}
      emptyText="Type a tag’s name."
      onPick={(item) => {
        onClose()
        void tagBlocks(blockIds, item.id)
      }}
      onClose={onClose}
    />
  )
}

/** Remove tag: every tag a selected block carries, with how many carry it; it comes off each of them. */
export function RemoveTagPicker({ anchorEl, blockIds, onClose }: Props) {
  const { untagBlocks } = useTagBlocks()
  const { facts } = useSelectionFacts(blockIds)
  // Kept across renders: the list on screen is the one a load made.
  const carriers = useRef(new Map<string, readonly string[]>()).current
  const load = async (query: string): Promise<PickerItem[]> =>
    (await facts()).tags
      .filter((t) => matches(displayTagName(t.tag), query))
      .map((t) => {
        carriers.set(t.tag, t.blockIds)
        const title = `#${displayTagName(t.tag)}`
        return { id: t.tag, label: title, content: <SuggestionRow title={title} aside={`${count(t.blockIds.length)} of ${count(blockIds.length)}`} /> }
      })
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder="Remove a tag…"
      emptyText="These nodes have no tags."
      onPick={(item) => {
        onClose()
        void untagBlocks(carriers.get(item.id) ?? [], item.id)
      }}
      onClose={onClose}
    />
  )
}
