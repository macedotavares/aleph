import type { PrimitiveType } from './block.js'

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
 * - **The value is a payload, not a name.** `image` and `file` hold a binary
 *   or an address. They have no set to enumerate.
 *
 * What remains — `text`, `number`, `url`, `location` — is where a list of
 * user-authored values is the right idea: a status, a rating out of five, one
 * of the team's repos, one of the offices.
 *
 * ## The declaration is stored even where it does not apply
 *
 * Nothing here erases a flag. A property declared `fixed` and then retyped to
 * `date` keeps `:VALUES: fixed` and keeps its `Options` container; the chips
 * disappear and nothing is enforced. Retyping it back to `text` brings all of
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
}

/**
 * Per type, spelled out rather than derived from a predicate.
 *
 * The two columns agree for every type today, and they are still two columns:
 * `image` is the one plausibly asymmetric case — "an image you have already
 * attached" is a reasonable suggestion list, while an image option set is
 * not — and folding them into one flag now would have to be undone to say so.
 */
export const PROPERTY_TYPE_CAPABILITIES: Readonly<
  Record<PrimitiveType, PropertyTypeCapabilities>
> = {
  text: { options: true, suggestions: true },
  number: { options: true, suggestions: true },
  url: { options: true, suggestions: true },
  location: { options: true, suggestions: true },
  // Its value set is part of the type, and it is two.
  boolean: { options: false, suggestions: false },
  // Picked from the calendar; values are day-block clones.
  date: { options: false, suggestions: false },
  // A payload, with no set of names to draw from.
  image: { options: false, suggestions: false },
  file: { options: false, suggestions: false },
}

/** Unknown types degrade to text's capabilities, which is the permissive read. */
export function capabilitiesFor(type: PrimitiveType | undefined): PropertyTypeCapabilities {
  return PROPERTY_TYPE_CAPABILITIES[type as PrimitiveType] ?? PROPERTY_TYPE_CAPABILITIES.text
}

/** Does a `fixed` declaration bind on this type? */
export function optionsApply(type: PrimitiveType | undefined): boolean {
  return capabilitiesFor(type).options
}

/** Does a `suggest saved values` declaration bind on this type? */
export function suggestionsApply(type: PrimitiveType | undefined): boolean {
  return capabilitiesFor(type).suggestions
}
