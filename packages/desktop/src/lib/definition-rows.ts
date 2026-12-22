import { useEffect, useRef } from 'react'
import { FORMULA_KIND, OPTIONS_KIND, type FieldSetBy, type ValuesMode } from '@aleph/shared'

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

/** The setting a definition's own rows are drawn under: Values, Set by for its formula (FX4), or a tag's Text for the formula that builds its rows' text (backlog #31). */
export type OwnRowsUnder = 'values' | 'set-by' | 'text'

export interface DefinitionRows<T> {
  /** Drawn under a setting, in their order: Values' rows, or the formula under Set by. */
  values: T[]
  /** The setting `values` sit under; null when they are none. */
  under: OwnRowsUnder | null
  /** Drawn below the settings, as the definition's children. */
  listed: T[]
}

/**
 * Where a definition's children show. `mode` is the field's Values choice
 * as it binds on its type (`effectiveValuesMode`), null for a row that is
 * no definition; `setBy` is its Set by; `nested` says whether the settings
 * are drawn there, so a setting's own rows have a row to sit under. Without
 * them, its rows stay among the children, and each still hides while its
 * choice isn't made.
 *
 * Set by · Formula (FX4, docs/plans/fx4-formulas-in-fields.md 2.5): the
 * first formula child is the property's formula, drawn under Set by, and
 * kept, hidden, while Set by is anything else. While it is Formula, Values
 * hides with its rows. A later formula child is an ordinary row.
 */
export function definitionRows<T extends KindedRow>(
  mode: ValuesMode | null,
  setBy: FieldSetBy | null | undefined,
  rows: readonly T[],
  nested: boolean,
): DefinitionRows<T> {
  if (mode === null) return { values: [], under: null, listed: rows as T[] }
  const byFormula = setBy === 'formula'
  const formula = rows.find((row) => row.block.kind === FORMULA_KIND)
  const values: T[] = []
  const listed: T[] = []
  for (const row of rows) {
    const goes = row === formula ? formulaGoes(byFormula) : ownRowGoes(ownKind(row), mode, byFormula)
    if (goes === 'own' && nested) values.push(row)
    else if (goes !== 'hidden') listed.push(row)
  }
  const under = values.length === 0 ? null : byFormula ? 'set-by' : 'values'
  return { values, under, listed: values.length === 0 && listed.length === rows.length ? (rows as T[]) : listed }
}

/**
 * Where a tag's children show (backlog #31, docs/plans/built-text.md D1):
 * its first formula child is the formula that builds its rows' text, drawn
 * under Text while Text is Formula (`builds`), and kept, hidden, while it is
 * Typed. Where no settings are drawn (`nested` false) it stays among the
 * children. A later formula child is an ordinary row.
 */
export function tagTextRows<T extends KindedRow>(builds: boolean, rows: readonly T[], nested: boolean): DefinitionRows<T> {
  const formula = rows.find((row) => row.block.kind === FORMULA_KIND)
  if (formula === undefined || (builds && !nested)) return { values: [], under: null, listed: rows as T[] }
  const listed = rows.filter((row) => row !== formula)
  return builds ? { values: [formula], under: 'text', listed } : { values: [], under: null, listed }
}

/** The property's formula: under Set by while it is Formula, hidden and kept otherwise. */
function formulaGoes(byFormula: boolean): 'own' | 'hidden' {
  return byFormula ? 'own' : 'hidden'
}

/** A setting's own row by its kind: a Nodes field's search, a Fixed options field's Options; null for any other row. */
function ownKind(row: KindedRow): 'search' | 'options' | null {
  return row.block.kind === 'search' ? 'search' : row.block.kind === OPTIONS_KIND ? 'options' : null
}

/**
 * Where a row other than the property's formula goes: under its setting
 * while its choice is made, hidden and kept while it isn't (the cell reads
 * it only then), and every other row among the children. While Set by is
 * Formula, Values hides with its rows.
 */
function ownRowGoes(kind: 'search' | 'options' | null, mode: ValuesMode, byFormula: boolean): 'own' | 'hidden' | 'listed' {
  if (kind === null) return 'listed'
  const chosen = !byFormula && (kind === 'search' ? mode === 'nodes' : mode === 'fixed')
  return chosen ? 'own' : 'hidden'
}

/**
 * Whether a setting's own rows arrive now: drawn in this render under
 * `shown`'s setting, and drawn under no setting or another in the last one
 * that had the field's settings and its rows read. A choice of Values or of
 * Set by brings them (motion rule 4: their space opens on the row spring and
 * they fade in at `base`); opening the field, or its page, puts them in
 * place with the rest (rule 2). Read once, as their list mounts.
 */
export function useOwnRowsArrive(shown: OwnRowsUnder | null, settled: boolean): boolean {
  const last = useRef<{ shown: OwnRowsUnder | null; settled: boolean } | null>(null)
  const arrives = shown !== null && last.current !== null && last.current.settled && last.current.shown !== shown
  useEffect(() => {
    last.current = { shown, settled }
  })
  return arrives
}
