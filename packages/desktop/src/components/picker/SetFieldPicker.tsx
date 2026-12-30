import { useRef, useState } from 'react'
import { formatPropertyName, keepsOnlyAPick, picksNodes, type PrimitiveType, type SelectionField, type ValuesMode } from '@aleph/shared'
import { useSetField } from '../../hooks/useSetField.js'
import { useSelectionFacts } from '../../hooks/useSelectionFacts.js'
import { fieldValueItems, fieldValueLabel } from '../../lib/field-value-items.js'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'
import { PropertyNamePicker, type PropertyNames, type PropertyPick } from './PropertyNamePicker.js'

interface Props {
  anchorEl: HTMLElement
  blockIds: readonly string[]
  onClose: () => void
}

/** The property picked: a definition, or one to make with the value (`propertyId` null). */
interface Picked {
  propertyId: string | null
  make?: string
  name: string
  type: PrimitiveType
  valuesMode: ValuesMode
}

const count = (n: number): string => n.toLocaleString('en')
const nodes = (n: number): string => `${count(n)} ${n === 1 ? 'node' : 'nodes'}`

/** What a property holds across the selected blocks that have it, beside its name. */
function heldAside(field: SelectionField, of: number): string {
  const held = field.value.kind === 'mixed' ? 'Mixed' : field.value.kind === 'empty' ? 'Empty' : fieldValueLabel(field, field.value.label)
  return field.blockIds.length === of ? held : `${held} · ${count(field.blockIds.length)} of ${count(of)}`
}

/**
 * Set property on a selection (backlog #2143): every property a person can
 * fill, those the selected nodes hold first with what they hold, or a new one
 * by name; then the value, set on every node that can take it, as one undo
 * step. A new property is made in that same write, so leaving at the value
 * leaves nothing behind.
 */
export function SetFieldPicker({ anchorEl, blockIds, onClose }: Props) {
  const { facts, definitions } = useSelectionFacts(blockIds)
  const [picked, setPicked] = useState<Picked | null>(null)
  const listed = useRef<PropertyNames | null>(null)
  const none = useRef(false)
  const unfilled = useRef(false)
  if (picked !== null) return <FieldValuePicker anchorEl={anchorEl} blockIds={blockIds} field={picked} onClose={onClose} />

  const load = async (): Promise<PropertyNames | null> => {
    const [read, defs] = await Promise.all([facts(), definitions()])
    none.current = read.takers.length === 0
    listed.current = {
      defs,
      exclude: new Set(defs.flatMap((d) => (d.setBy === null ? [] : [d.id]))),
      held: new Map(read.fields.map((f) => [f.propertyId, heldAside(f, blockIds.length)])),
    }
    unfilled.current = defs.every((d) => d.setBy !== null)
    return none.current ? null : listed.current
  }
  const pick = (chosen: PropertyPick) => {
    if ('make' in chosen) {
      setPicked({ propertyId: null, make: chosen.make, name: chosen.make, type: 'free', valuesMode: 'freeform' })
      return
    }
    const def = listed.current?.defs.find((d) => d.id === chosen.id)
    if (def !== undefined) setPicked({ propertyId: def.id, name: def.name, type: def.type, valuesMode: def.valuesMode })
  }
  return (
    <PropertyNamePicker
      anchorEl={anchorEl}
      load={load}
      placeholder={`Set a property on ${nodes(blockIds.length)}…`}
      emptyText={(query) => {
        if (none.current) return 'None of these nodes can take a property.'
        // Nothing to list before a name is typed: say how to get one.
        return unfilled.current && query.trim() === '' ? 'No properties to set yet. Type a name to create one.' : 'No properties match.'
      }}
      onPick={pick}
      onClose={onClose}
    />
  )
}

/** What the value step says with nothing to list, by the property's kind. */
function emptyValueText({ type, valuesMode }: Picked): string {
  if (type === 'date') return 'Type a date, like next Friday.'
  if (type === 'number' && !keepsOnlyAPick(type, valuesMode)) return 'Type a number.'
  if (picksNodes(type, valuesMode)) return 'No nodes match.'
  return keepsOnlyAPick(type, valuesMode) ? 'No options match.' : 'Type a value.'
}

function FieldValuePicker({ anchorEl, blockIds, field, onClose }: Props & { field: Picked }) {
  const setFieldOn = useSetField()
  const values = useRef(new Map<string, { value: string; refBlockId: string | null; label: string }>()).current
  const load = async (query: string): Promise<PickerItem[]> =>
    (await fieldValueItems(field, query)).map((v) => {
      values.set(v.id, v)
      return { id: v.id, label: v.label, content: <SuggestionRow title={v.label} /> }
    })
  return (
    <PickerPopover
      anchorEl={anchorEl}
      load={load}
      placeholder={`Set ${formatPropertyName(field.name)} to…`}
      emptyText={emptyValueText(field)}
      onPick={(item) => {
        const v = values.get(item.id)
        onClose()
        if (v === undefined) return
        void setFieldOn(blockIds, {
          propertyId: field.propertyId,
          ...(field.make === undefined ? {} : { make: field.make }),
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
