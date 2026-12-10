import type { PrimitiveType, ValuesMode } from './block.js'

/**
 * Which value-entry declarations a property type can meaningfully carry.
 *
 * `:VALUES: fixed` and `:SUGGEST:` both do the same kind of thing — they put
 * candidates in front of the user while a value is being typed. That only
 * means something for a type whose values are strings the user authors, drawn
 * from an open set. Three kinds of type fall outside that:
 *
 * - **The type already defines its value set.** `boolean` has exactly two
 *   values and they are always the same ones. An Options container there
 *   would invite the user to add "Maybe" to a boolean, and a suggestion popup
 *   would offer `true` next to the checkbox that already says so.
 * - **The values come from a continuum, through a picker.** A `date` is not
 *   chosen from a list the user maintains; date cells route to a calendar
 *   picker and their values are day-block clones, so the calendar is already
 *   the source of the candidates.
 * - **The cell takes only nodes.** Values · nodes on a Free field: its
 *   candidates are its search's results.
 *
 * What remains — `free` and `number` — is where a list of user-authored
 * values is the right idea: a status, a rating out of five.
 *
 * ## The declaration is stored even where it does not apply
 *
 * Nothing here erases a flag. A property declared `fixed` and then retyped to
 * `date` keeps `:VALUES: fixed` and keeps its `Options` container; the chips
 * disappear and nothing is enforced. Retyping it back to `free` brings all of
 * it straight back.
 *
 * This is the same rule that governs Fixed → Freeform: the container holds
 * real user blocks, so a setting change never destroys one. Enforcement is
 * the thing that is conditional, never the data.
 */
export interface PropertyTypeCapabilities {
  /** May the user declare a fixed set of acceptable values? */
  options: boolean
  /** May the value editor offer values already used for this property? */
  suggestions: boolean
  /** May its cells take only nodes? */
  nodes: boolean
}

/**
 * Per type, spelled out and never derived from a predicate. The two columns
 * agree for every type today; they stay two because the settings they gate
 * are two.
 */
export const PROPERTY_TYPE_CAPABILITIES: Readonly<
  Record<PrimitiveType, PropertyTypeCapabilities>
> = {
  free: { options: true, suggestions: true, nodes: true },
  number: { options: true, suggestions: true, nodes: false },
  // Its value set is part of the type, and it is two.
  boolean: { options: false, suggestions: false, nodes: false },
  // Picked from the calendar; values are day-block clones.
  date: { options: false, suggestions: false, nodes: false },
}

/** Unknown types degrade to Free's capabilities, which is the permissive read. */
export function capabilitiesFor(type: PrimitiveType | undefined): PropertyTypeCapabilities {
  return (PROPERTY_TYPE_CAPABILITIES as Partial<Record<string, PropertyTypeCapabilities>>)[type ?? 'free'] ?? PROPERTY_TYPE_CAPABILITIES.free
}

/** Does a `fixed` declaration bind on this type? */
export function optionsApply(type: PrimitiveType | undefined): boolean {
  return capabilitiesFor(type).options
}

/** Does a `suggest saved values` declaration bind on this type, under this Values choice? */
export function suggestionsApply(type: PrimitiveType | undefined, mode?: ValuesMode): boolean {
  return capabilitiesFor(type).suggestions && !picksNodes(type, mode)
}

/** May the field's cells take only nodes? */
export function nodesApply(type: PrimitiveType | undefined): boolean {
  return capabilitiesFor(type).nodes
}

/** `:VALUES:` as the file and the index hold it: a word this build doesn't know reads as freeform. */
export function readValuesMode(raw: string | null | undefined): ValuesMode {
  return raw === 'fixed' || raw === 'nodes' ? raw : 'freeform'
}

/** The Values choice that binds on this type: one stored that doesn't apply is kept, and reads as freeform. */
export function effectiveValuesMode(type: PrimitiveType | undefined, mode: ValuesMode | undefined): ValuesMode {
  if (mode === 'fixed' && optionsApply(type)) return 'fixed'
  if (mode === 'nodes' && nodesApply(type)) return 'nodes'
  return 'freeform'
}

/** A field whose cells take only nodes. */
export function picksNodes(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
  return effectiveValuesMode(type, mode) === 'nodes'
}

/** A field whose values can be nodes that list what points at them: Free, where a value that is one mention names its node, and fixed options, which are nodes. */
export function relationsApply(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
  return nodesApply(type) || effectiveValuesMode(type, mode) === 'fixed'
}

/**
 * A property whose cells keep only a pick: fixed options or nodes, on a type
 * they bind to.
 */
export function keepsOnlyAPick(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
  return effectiveValuesMode(type, mode) !== 'freeform'
}

/**
 * A property whose values can be formulas (FX4,
 * docs/plans/fx4-formulas-in-fields.md 2.7): Free and Number with freeform
 * values, whose cells are text rows `=` can be typed into. The caller also
 * checks that the user sets the property (no Set by).
 */
export function takesFormula(type: PrimitiveType | undefined, mode: ValuesMode | undefined): boolean {
  return (type === 'free' || type === 'number') && effectiveValuesMode(type, mode) === 'freeform'
}
