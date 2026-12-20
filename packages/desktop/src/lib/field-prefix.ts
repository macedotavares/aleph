// `name::` typed first on a row: the row becomes a field of the row above it
// (docs/plans/ad-hoc-keys.md, step 2). What the key made, read from the text.

import { effectiveValuesMode, type PropertyDefinition } from '@aleph/shared'

/** The longest name `name::` takes: a longer run before `::` is a sentence. */
export const FIELD_NAME_MAX = 64

export interface TypedField {
  /** The property's name, as typed before `::`. */
  name: string
  /** The text after `::`, as stored (links kept): the field's first value. */
  rest: string
  /** The row's text as typed, `name::` included: what an undo puts back. */
  typed: string
}

export interface FieldKey {
  /** The editor's text as it reads. */
  visible: string
  caret: number
  /** The editor's text as stored, read only when the rest matches. */
  canonical: () => string
  inputType: string
  data: string | null
}

/**
 * The field a key typed into a row makes: the second `:` of `name::`, typed
 * right after a name at the start of the text that holds no colon, no link and
 * no markup, and runs to FIELD_NAME_MAX characters at most. Null for anything
 * else: a paste, a `::` with nothing before it, one further along a sentence.
 */
export function typedFieldPrefix(key: FieldKey): TypedField | null {
  if (key.inputType !== 'insertText' || key.data !== ':') return null
  const { visible, caret } = key
  if (caret < 3 || visible.slice(caret - 2, caret) !== '::') return null
  const before = visible.slice(0, caret - 2)
  const name = before.trim()
  if (name === '' || name.length > FIELD_NAME_MAX || before.includes(':')) return null
  const typed = key.canonical()
  // A link, a pill or markup in the name is stored otherwise than it reads.
  if (!typed.startsWith(`${before}::`)) return null
  return { name, rest: typed.slice(before.length + 2).trim(), typed }
}

/** Whether the row itself can be the field's value: a value typed as text (Text, Number), or a node. */
export function rowCanBeValue(def: Pick<PropertyDefinition, 'type' | 'valuesMode'>): boolean {
  const mode = effectiveValuesMode(def.type, def.valuesMode)
  return mode === 'nodes' || (mode === 'freeform' && (def.type === 'free' || def.type === 'number'))
}

/** The definition `name` names, letter case aside. */
export function definitionNamed<D extends Pick<PropertyDefinition, 'name'>>(defs: readonly D[], name: string): D | undefined {
  const wanted = name.toLowerCase()
  return defs.find((d) => d.name.trim().toLowerCase() === wanted)
}
