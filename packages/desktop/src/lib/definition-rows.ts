import { useEffect, useRef } from 'react'
import { OPTIONS_KIND, type ValuesMode } from '@aleph/shared'

// A field's own rows, and where they show (docs/plans/one-field-type-for-writing.md,
// section 7; your answers of 2026-11-24 and 2026-11-25). A setting's own
// rows sit under it: the field's search under Values while Values is Nodes,
// its Options list under Values while Values is Fixed options. Each is
// kept, hidden, while Values is anything else, and comes back as it was
// when its choice does (your answer of 2026-11-26 for the Options). Their place in the file stays: they are the
// definition's children there, as they always were. Only where they are
// drawn moves, so the definition's other rows show below the settings as
// before.

/** What a row needs to be told apart: its block's kind. */
interface KindedRow {
  block: { kind?: string | null | undefined }
}

export interface DefinitionRows<T> {
  /** Drawn under the Values row, in their order. */
  values: T[]
  /** Drawn below the settings, as the definition's children. */
  listed: T[]
}

/**
 * Where a definition's children show. `mode` is the field's Values choice
 * as it binds on its type (`effectiveValuesMode`), null for a row that is
 * no definition; `nested` says whether the settings are drawn there, so a
 * setting's own rows have a row to sit under. Without them, its rows stay
 * among the children, and each still hides while Values isn't its own.
 */
export function definitionRows<T extends KindedRow>(
  mode: ValuesMode | null,
  rows: readonly T[],
  nested: boolean,
): DefinitionRows<T> {
  if (mode === null) return { values: [], listed: rows as T[] }
  const own = (row: T): 'search' | 'options' | null =>
    row.block.kind === 'search' ? 'search' : row.block.kind === OPTIONS_KIND ? 'options' : null
  const under = mode === 'nodes' ? 'search' : mode === 'fixed' ? 'options' : null
  const values: T[] = []
  const listed: T[] = []
  for (const row of rows) {
    const kind = own(row)
    if (nested && kind !== null && kind === under) values.push(row)
    // The search is kept, hidden, while Values isn't Nodes, and the Options
    // list while Values isn't Fixed options: the cell reads it only then.
    else if (kind === 'search' && mode !== 'nodes') continue
    else if (kind === 'options' && mode !== 'fixed') continue
    else listed.push(row)
  }
  return values.length === 0 && listed.length === rows.length ? { values, listed: rows as T[] } : { values, listed }
}

/**
 * Whether a setting's own rows arrive now: drawn in this render, and absent
 * from the last one that had the field's settings and its rows read. A
 * choice of Values brings them (motion rule 4: their space opens on the row
 * spring and they fade in at `base`);
 * opening the field, or its page, puts them in place with the rest
 * (rule 2). Read once, as their list mounts.
 */
export function useOwnRowsArrive(shown: boolean, settled: boolean): boolean {
  const last = useRef<{ shown: boolean; settled: boolean } | null>(null)
  const arrives = shown && last.current !== null && last.current.settled && !last.current.shown
  useEffect(() => {
    last.current = { shown, settled }
  })
  return arrives
}
