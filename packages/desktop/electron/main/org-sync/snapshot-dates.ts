// What the snapshot carries for a Date field (docs/plans/date-display.md, part 3;
// backlog #1674): the field's Show setting, and each Date value's value string,
// so the phone labels a value as its field's cell does, in its own language.

import type { PropertyDef } from '@aleph/org'
import { formatDateValue, parseOrgDate, type BlockKind, type GraphSnapshot, type PrimitiveType } from '@aleph/shared'

/** A field as the snapshot lists it: a Date field adds its `dateShow`. */
export function snapshotField(def: PropertyDef, type: PrimitiveType): GraphSnapshot['fields'][string] {
  return { name: def.name, type, multi: def.multi, ...(type === 'date' ? { dateShow: def.dateShow } : {}) }
}

/** A Date value's block, whose whole text is one Org stamp: its value string, to merge into the node. */
export function snapshotDate(kind: BlockKind | undefined, content: string): { date?: string } {
  const parsed = kind === undefined ? parseOrgDate(content) : null
  return parsed === null ? {} : { date: formatDateValue(parsed.value) }
}
