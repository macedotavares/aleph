import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import type { FieldSetBy, PrimitiveType, PropertyDefinition, ValuesMode } from '@aleph/shared'
import { effectiveValuesMode, isRemoteRowId, remotePropertyType } from '@aleph/shared'
import { useTopicVersion } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { PROPERTY_DEFINITIONS_TOPIC } from '../services/data-version-bridge.js'
import { useShownCheck } from '../lib/shown-check.js'

// Which blocks ARE property definitions — fetched once for the whole app.
//
// Being a property definition is a fact about the BLOCK: it has a row in
// `property_definitions`. It was being inferred from POSITION instead —
// "your placement's parent is the Properties anchor, or a `Fields`
// container" — and that inference fails wherever else the same block
// appears. A definition surfacing in a references panel, in a portal, as a
// clone that acquired a Library placement, or as the hoisted title of its
// own page came out `role: 'regular'` and silently lost its settings rows
// and its bullet treatment.
//
// An audit on 2026-09-24 found seven such paths. They are one bug.
//
// Each definition's type rides along, for the field's bullet, which is drawn
// by type (`bulletGlyphFor`).
//
// One fetch, refreshed on the `property-definitions` topic (which a change
// to a definition lands, EA6, and the global version also fires), read
// through context —
// so the answer costs nothing per row. Reading it per row through
// `usePropertyDefinitions` was the reason the positional shortcut existed:
// that hook fetches every definition in the workspace on every call.
//
// Every call that can create or remove a definition bumps the topic: a row
// added under Properties bumps only `children:<anchor>`, and a set refreshed
// on the global version alone left the new row without its role until
// something unrelated bumped globally.
const PropertyDefinitionTypesContext = createContext<ReadonlyMap<string, PrimitiveType> | null>(null)

// And each one's Values choice as it binds on its type, for the rows the
// field draws under that setting and hides while it is another
// (`lib/definition-rows.ts`): its search under Nodes, its Options under
// Fixed options. And its Set by, for its formula drawn under Set by ·
// Formula (FX4). From the same fetch, so the three never disagree. Read by
// id from a store, so a change of one field's choice renders that field's
// rows alone, where a new map in context would render every row on screen.
interface IdStore<V> {
  /** Undefined for a block that is no definition, and before the first fetch. */
  get: (id: string) => V | undefined
  /** Every definition's, the same map until one changes. */
  all: () => ReadonlyMap<string, V>
  subscribe: (listener: () => void) => () => void
  set: (next: ReadonlyMap<string, V>) => void
}

function idStore<V>(): IdStore<V> {
  let held: ReadonlyMap<string, V> = new Map()
  const listeners = new Set<() => void>()
  return {
    get: (id) => held.get(id),
    all: () => held,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set: (next) => {
      if (next === held) return
      held = next
      for (const listener of listeners) listener()
    },
  }
}

const PropertyDefinitionModesContext = createContext<{ modes: IdStore<ValuesMode>; setBy: IdStore<FieldSetBy | null> } | null>(null)

/** Each definition's Values choice as it binds on its type. */
function modesOf(defs: readonly PropertyDefinition[]): Map<string, ValuesMode> {
  return new Map(defs.map(d => [d.id, effectiveValuesMode(d.type, d.valuesMode)]))
}

/** The same map again when nothing in it changed, so no row renders for it. */
function keepSame<V>(prev: ReadonlyMap<string, V> | null, next: Map<string, V>): ReadonlyMap<string, V> {
  return prev !== null && prev.size === next.size && [...next].every(([id, v]) => prev.get(id) === v) ? prev : next
}

export function PropertyDefinitionsProvider({ children }: { children: ReactNode }) {
  const version = useTopicVersion(PROPERTY_DEFINITIONS_TOPIC)
  const [types, setTypes] = useState<ReadonlyMap<string, PrimitiveType> | null>(null)
  const [modes, setModes] = useState<ReadonlyMap<string, ValuesMode> | null>(null)
  const store = useMemo(() => ({ modes: idStore<ValuesMode>(), setBy: idStore<FieldSetBy | null>() }), [])
  const lastModes = useRef<ReadonlyMap<string, ValuesMode> | null>(null)
  const lastSetBy = useRef<ReadonlyMap<string, FieldSetBy | null> | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .getPropertyDefinitions()
      .then((defs) => {
        if (cancelled) return
        const next = new Map(defs.map(d => [d.id, d.type]))
        // Every row reads this context, so a new Map with the same entries
        // would re-render the whole outline for nothing — and most bumps
        // (a move, a trash) change no definition at all.
        setTypes(prev => keepSame(prev, next))
        const nextModes = keepSame(lastModes.current, modesOf(defs))
        lastModes.current = nextModes
        lastSetBy.current = keepSame(lastSetBy.current, new Map(defs.map(d => [d.id, d.setBy])))
        store.setBy.set(lastSetBy.current)
        store.modes.set(nextModes)
        setModes(nextModes)
      })
      .catch(() => {
        // why: a failed fetch leaves the previous map in place. Clearing it would
        // strip every definition row of its affordances on a transient error.
      })
    return () => { cancelled = true }
  }, [version, store])

  useShownCheck(
    types === null ? null : 'the definitions and their types',
    () => localDataService.getPropertyDefinitions().then((defs) => new Map(defs.map(d => [d.id, d.type]))),
    types,
  )
  useShownCheck(
    modes === null ? null : 'the definitions\' Values choices',
    () => localDataService.getPropertyDefinitions().then(modesOf),
    modes,
  )

  return (
    <PropertyDefinitionTypesContext.Provider value={types}>
      <PropertyDefinitionModesContext.Provider value={store}>
        {children}
      </PropertyDefinitionModesContext.Provider>
    </PropertyDefinitionTypesContext.Provider>
  )
}

/**
 * Which blocks are property definitions, keyed to each one's type, or `null`
 * while that is not known yet — outside the provider and before the first
 * fetch. `null` is not an empty map: an empty map would say "none of these
 * rows is a definition", and every definition would flash to a plain row on
 * launch.
 */
function usePropertyDefinitionTypes(): ReadonlyMap<string, PrimitiveType> | null {
  return useContext(PropertyDefinitionTypesContext)
}

/**
 * The type of the property `id` is, null for a block that is none, and
 * undefined while that is not known yet (`usePropertyDefinitionTypes`). A
 * property that another person's node names says its type in its id.
 */
export function usePropertyType(id: string): PrimitiveType | null | undefined {
  const types = usePropertyDefinitionTypes()
  return isRemoteRowId(id) ? remotePropertyType(id) : types === null ? undefined : (types.get(id) ?? null)
}

const NO_SUBSCRIPTION = () => () => {}

/**
 * A definition's Values choice as it binds on its type
 * (`effectiveValuesMode`); null for a block that is no definition, outside
 * the provider, and before the first fetch.
 */
export function usePropertyDefinitionMode(id: string | null): ValuesMode | null {
  const store = useContext(PropertyDefinitionModesContext)?.modes
  const read = useCallback(() => (store === undefined || id === null ? null : (store.get(id) ?? null)), [store, id])
  return useSyncExternalStore(store?.subscribe ?? NO_SUBSCRIPTION, read)
}

/**
 * A definition's Set by (FX4): null for You, undefined for a block that is no
 * definition, outside the provider, and before the first fetch.
 */
export function usePropertyDefinitionSetBy(id: string | null): FieldSetBy | null | undefined {
  const store = useContext(PropertyDefinitionModesContext)?.setBy
  const read = useCallback(() => (store === undefined || id === null ? undefined : store.get(id)), [store, id])
  return useSyncExternalStore(store?.subscribe ?? NO_SUBSCRIPTION, read)
}

const NO_SET_BY: ReadonlyMap<string, FieldSetBy | null> = new Map()

/** Every definition's Set by, by id (FX4): empty outside the provider and before the first fetch. */
export function usePropertyDefinitionsSetBy(): ReadonlyMap<string, FieldSetBy | null> {
  const store = useContext(PropertyDefinitionModesContext)?.setBy
  const read = useCallback(() => store?.all() ?? NO_SET_BY, [store])
  return useSyncExternalStore(store?.subscribe ?? NO_SUBSCRIPTION, read)
}
