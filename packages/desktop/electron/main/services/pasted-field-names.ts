// A copied row's values are keyed by their definition's id alone
// (`prop@<id>`), and another workspace holds no definition of that id. A paste
// then takes the name the property's heading was written under
// (`OrgBlock.propertyNames`, backlog #2201).

import { flattenOrgLabel, type OrgBlock } from '@aleph/org'
import { fieldOfKey, type FieldLookups } from './drawer-fields.js'

/** A drawer's lines, `[key, value]`. */
type DrawerLines = ReadonlyArray<readonly [string, string]>

/** The live definitions by name, read once for the lookups of a paste. */
const idsByName = new WeakMap<FieldLookups, ReadonlyMap<string, string>>()

function idNamed(lookups: FieldLookups, name: string): string | undefined {
  let ids = idsByName.get(lookups)
  if (ids === undefined) {
    ids = new Map([...lookups.propDefNames].map(([id, own]) => [flattenOrgLabel(own), id]))
    idsByName.set(lookups, ids)
  }
  return ids.get(name)
}

/**
 * A pasted block's drawer lines with each key as it reads here. A key that
 * names a definition by an id this workspace lacks goes by the name instead:
 * the live property of that name, else the name itself, which a load reads as
 * it reads that title (a property by its slug, or a field of the row's own).
 * Every other key stays. A role (`:ALEPH_ROLE:`) is the definition's own, so
 * it plays no part: the clipboard carries a name alone.
 */
export function pastedKeys(lookups: FieldLookups, block: Pick<OrgBlock, 'properties' | 'propertyNames'>): DrawerLines {
  if (block.propertyNames === undefined) return block.properties
  const names = new Map(block.propertyNames)
  const keyHere = (key: string): string => {
    if (!key.startsWith('prop@') || fieldOfKey(lookups, key) !== null) return key
    const name = names.get(key.slice('prop@'.length))
    if (name === undefined) return key
    const id = idNamed(lookups, name)
    return id === undefined ? name : `prop@${id}`
  }
  return block.properties.map(([key, value]) => [keyHere(key), value] as const)
}
