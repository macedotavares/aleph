// The key of a cell a property's formula works out for one node (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.12): the node's id and the
// definition's, joined by a space. A key travels in the change set's
// `formulas` beside formula ids, and the window holds it as it holds an id.
// An id never holds a space, so the two can't be mistaken.

/** The key of the cell `def`'s formula works out for `holder`. */
export function formulaCellKey(holder: string, def: string): string {
  return `${holder} ${def}`
}

/** A cell key's node and definition; null for a formula's id, which holds no space. */
export function cellKeyParts(key: string): { readonly holder: string; readonly def: string } | null {
  const at = key.indexOf(' ')
  if (at <= 0 || at === key.length - 1) return null
  return { holder: key.slice(0, at), def: key.slice(at + 1) }
}
