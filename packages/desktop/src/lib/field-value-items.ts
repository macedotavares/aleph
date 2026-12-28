import { dateValueLabel, foldValueText, formatDateValue, keepsOnlyAPick, parseDateValue, picksNodes, type SelectionField } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { formatBlockLabel } from './calendar.js'
import { parseNaturalDate } from './natural-dates.js'
import { resolveOptions } from './property-options.js'
import { loadPropertyValueEntries } from './property-value-entries.js'

/** A value the rows' toolbar can set a property to (#112, part 3): its text, the node it names, and how it reads. */
export interface FieldValueItem {
  id: string
  label: string
  value: string
  refBlockId: string | null
}

const matches = (label: string, query: string): boolean => query === '' || foldValueText(label).includes(foldValueText(query))

/**
 * The values offered for `field` given what is typed: Yes and No for a
 * Boolean, the date the words read as for a Date, the options or the nodes
 * a field that keeps to a pick takes, and otherwise what is typed (a number
 * for a Number) then the values in use. `propertyId` null is a property not
 * made yet, which has no values in use.
 */
export async function fieldValueItems(
  field: Pick<SelectionField, 'type' | 'valuesMode'> & { propertyId: string | null },
  query: string,
): Promise<FieldValueItem[]> {
  const q = query.trim()
  const { propertyId, type, valuesMode } = field
  if (type === 'boolean') {
    return [
      { id: 'true', label: 'Yes', value: 'true', refBlockId: null },
      { id: 'false', label: 'No', value: 'false', refBlockId: null },
    ].filter((i) => matches(i.label, q))
  }
  if (type === 'date') {
    const date = parseNaturalDate(q === '' ? 'today' : q)
    if (date === null) return []
    const value = formatDateValue(date)
    return [{ id: `date:${value}`, label: dateValueLabel(date), value, refBlockId: null }]
  }
  if (propertyId !== null && keepsOnlyAPick(type, valuesMode)) {
    const options = await resolveOptions(propertyId, type, valuesMode)
    // A field of nodes with no source takes any node, found as it is typed.
    const blocks = options.length === 0 && picksNodes(type, valuesMode) ? await localDataService.searchBlocks(q) : options.map((o) => o.block)
    return blocks
      .map((b) => ({ id: b.block.id, label: formatBlockLabel(b.block.content, b.ancestors), value: b.block.content, refBlockId: b.block.id }))
      .filter((i) => matches(i.label, q))
  }
  const typed: FieldValueItem[] =
    q !== '' && (type !== 'number' || Number.isFinite(Number(q))) ? [{ id: `typed:${q}`, label: `“${q}”`, value: q, refBlockId: null }] : []
  const entries = propertyId === null ? [] : await loadPropertyValueEntries(propertyId, type, valuesMode)
  const used = entries
    .filter((e) => matches(e.text, q) && foldValueText(e.text) !== foldValueText(q))
    .map((e) => ({ id: `used:${e.text}`, label: e.text, value: e.text, refBlockId: null }))
  return [...typed, ...used]
}

/** How a value the selection's rows hold reads in the property picker: a Date's day, a Boolean's Yes or No. */
export function fieldValueLabel(field: Pick<SelectionField, 'type'>, label: string): string {
  if (field.type === 'boolean') return label === 'true' ? 'Yes' : label === 'false' ? 'No' : label
  if (field.type === 'date') {
    const date = parseDateValue(label)
    return date === null ? label : dateValueLabel(date)
  }
  return label
}
