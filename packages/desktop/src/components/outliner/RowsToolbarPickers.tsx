import { useRef, useState } from 'react'
import { canonicalTagName, displayTagName, foldValueText, type SelectionField } from '@aleph/shared'
import { useTagBlocks } from '../../hooks/useTagBlocks.js'
import { useSetField } from '../../hooks/useSetField.js'
import { fieldValueItems, fieldValueLabel } from '../../lib/field-value-items.js'
import { useSelectionFacts } from '../../hooks/useSelectionFacts.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from '../picker/PickerPopover.js'

// The rows' toolbar's pickers for tags and properties (backlog #112,
// docs/plans/rows-toolbar.md, parts 2 and 3), each the one searchable picker
// (`PickerPopover`) in the toolbar's place, over the selected blocks.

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

/** What a property holds across the selected blocks that have it, beside its name. */
function heldAside(field: SelectionField, of: number): string {
  const held = field.value.kind === 'mixed' ? 'Mixed' : field.value.kind === 'empty' ? 'Empty' : fieldValueLabel(field, field.value.label)
  return field.blockIds.length === of ? held : `${held} · ${count(field.blockIds.length)} of ${count(of)}`
}

/**
 * Set property: the properties any selected block has, each with what they
 * hold ("Mixed" where they differ), then the value for the one picked. It is
 * set on every block that has the property, as one undo step.
 */
export function SetFieldPicker({ anchorEl, blockIds, onClose }: Props) {
  const { facts } = useSelectionFacts(blockIds)
  const [field, setField] = useState<SelectionField | null>(null)
  const fields = useRef(new Map<string, SelectionField>()).current
  if (field !== null) return <FieldValuePicker anchorEl={anchorEl} blockIds={blockIds} field={field} onClose={onClose} />
  const load = async (query: string): Promise<PickerItem[]> =>
    (await facts()).fields
      .filter((f) => matches(f.name, query))
      .map((f) => {
        fields.set(f.propertyId, f)
        return { id: f.propertyId, label: f.name, content: <SuggestionRow title={f.name} aside={heldAside(f, blockIds.length)} /> }
      })
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder="Set a property…"
      emptyText="None of these nodes has a property to set. A tag with properties gives them some."
      onPick={(item) => {
        setField(fields.get(item.id) ?? null)
      }}
      onClose={onClose}
    />
  )
}

function FieldValuePicker({ anchorEl, blockIds, field, onClose }: Props & { field: SelectionField }) {
  const setFieldOn = useSetField()
  const values = useRef(new Map<string, { value: string; refBlockId: string | null; label: string }>()).current
  const load = async (query: string): Promise<PickerItem[]> =>
    (await fieldValueItems(field, query)).map((v) => {
      values.set(v.id, v)
      return { id: v.id, label: v.label, content: <SuggestionRow title={v.label} /> }
    })
  const emptyText = field.type === 'date' ? 'Type a date, like next Friday.' : field.type === 'number' ? 'Type a number.' : 'Type a value.'
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder={`Set ${field.name} to…`}
      emptyText={emptyText}
      onPick={(item) => {
        const v = values.get(item.id)
        onClose()
        if (v === undefined) return
        void setFieldOn(blockIds, {
          propertyId: field.propertyId,
          name: field.name,
          value: v.value,
          refBlockId: v.refBlockId,
          label: v.label.replace(/^“|”$/gu, ''),
        })
      }}
      onClose={onClose}
    />
  )
}
