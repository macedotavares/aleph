// A key a node holds that no property defines (docs/plans/ad-hoc-keys.md,
// backlog #3): written outside Aleph, it reads and searches as a Text
// property of its name. A search's clause names it by its key; the window's
// Property list and the connection's reader stand it in for a definition.

import type { PropertyDefinition } from './block.js'

/** The id a bare key stands under: `key:` and the key, which no definition's id can be. */
export const BARE_KEY_ID = 'key:'

/** Whether an id is a bare key's (`BARE_KEY_ID`). */
export function isBareKeyId(id: string): boolean {
  return id.startsWith(BARE_KEY_ID)
}

/** A bare key as a definition: a Text property of its name, which holds several values and sets nothing. */
export function bareKeyDefinition(name: string): PropertyDefinition {
  return {
    id: `${BARE_KEY_ID}${name}`,
    name,
    type: 'free',
    multi: true,
    valuesMode: 'freeform',
    suggestSaved: true,
    defaultValue: null,
    setBy: null,
    inverseName: null,
    partOf: false,
    fromParent: false,
    dateShow: 'both',
    onTags: [],
    tagSettings: [],
    sourceTag: null,
    hasSource: false,
    createdAt: 0,
    updatedAt: 0,
  }
}

/** The definitions, then the bare keys no definition names, each as `bareKeyDefinition` gives it. */
export function withBareKeys(defs: readonly PropertyDefinition[], keys: readonly string[]): PropertyDefinition[] {
  const named = new Set(defs.map((d) => d.name))
  return [...defs, ...keys.filter((k) => !named.has(k)).map(bareKeyDefinition)]
}
