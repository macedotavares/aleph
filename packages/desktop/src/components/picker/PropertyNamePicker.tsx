import { useRef } from 'react'
import { formatPropertyName, type PropertyDefinition } from '@aleph/shared'
import { SuggestionRow } from '../SuggestionRow.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'

/** The entry that makes a property of the typed name. */
const CREATE = 'add-field:create'

/** What the list is made of: every definition, those left out, and what the nodes asked about hold of some, by id. */
export interface PropertyNames {
  defs: readonly PropertyDefinition[]
  exclude: ReadonlySet<string>
  /** Said beside a property's name; with nothing typed these come first, in the map's order. */
  held?: ReadonlyMap<string, string>
}

/** A property picked from the list, or the name of one to make. */
export type PropertyPick = { id: string } | { make: string }

/**
 * The one list of property names (backlog #2143), for a node (Add property…)
 * and for a selection (Set property): the shared `PickerPopover` over the
 * properties by name, then "Create property "…"" for a name no property has.
 */
export function PropertyNamePicker({
  anchorEl,
  trigger,
  load,
  placeholder,
  emptyText,
  onPick,
  onClose,
}: {
  anchorEl: HTMLElement | null
  trigger?: HTMLElement | null
  /** Null lists nothing, Create neither. */
  load: () => Promise<PropertyNames | null>
  placeholder: string
  emptyText: string | ((query: string) => string)
  onPick: (pick: PropertyPick) => void
  onClose: () => void
}) {
  // The names Create was offered for, by entry.
  const made = useRef(new Map<string, string>()).current
  const items = async (query: string): Promise<PickerItem[]> => {
    const names = await load()
    if (names === null) return []
    const typed = query.trim()
    made.set(`${CREATE}:${typed}`, typed)
    return fieldItems(names.defs, typed, names.exclude, names.held)
  }
  return (
    <PickerPopover
      anchorEl={anchorEl}
      trigger={trigger ?? null}
      load={items}
      placeholder={placeholder}
      emptyText={emptyText}
      onPick={(item) => {
        const name = made.get(item.id)
        onPick(name === undefined ? { id: item.id } : { make: name })
      }}
      onClose={onClose}
    />
  )
}

/**
 * The picker's list for `query`: the properties whose name holds it, those
 * starting with it first, less `exclude`; with nothing typed, those in `held`
 * first; then Create when no property has the name, letter case aside.
 */
export function fieldItems(
  defs: readonly PropertyDefinition[],
  query: string,
  exclude: ReadonlySet<string>,
  held: ReadonlyMap<string, string> = new Map(),
): PickerItem[] {
  const q = query.toLocaleLowerCase()
  const order = q === '' ? [...held.keys()] : []
  const rank = (id: string) => {
    const at = order.indexOf(id)
    return at === -1 ? order.length : at
  }
  const starts = (d: PropertyDefinition) => Number(d.name.toLocaleLowerCase().startsWith(q))
  const matching = defs
    .filter((d) => !exclude.has(d.id) && d.name.toLocaleLowerCase().includes(q))
    .sort((a, b) => rank(a.id) - rank(b.id) || starts(b) - starts(a) || a.name.localeCompare(b.name))
  const items: PickerItem[] = matching.map((d) => {
    const label = formatPropertyName(d.name)
    const aside = held.get(d.id)
    return aside === undefined ? { id: d.id, label } : { id: d.id, label, content: <SuggestionRow title={label} aside={aside} /> }
  })
  const taken = defs.some((d) => d.name.toLocaleLowerCase() === q)
  if (query !== '' && !taken) items.push({ id: `${CREATE}:${query}`, label: `+ Create property “${query}”` })
  return items
}
