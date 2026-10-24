import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { PrimitiveType } from '@aleph/shared'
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

export function PropertyDefinitionsProvider({ children }: { children: ReactNode }) {
  const version = useTopicVersion(PROPERTY_DEFINITIONS_TOPIC)
  const [types, setTypes] = useState<ReadonlyMap<string, PrimitiveType> | null>(null)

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
        setTypes(prev =>
          prev !== null && prev.size === next.size && [...next].every(([id, type]) => prev.get(id) === type) ? prev : next,
        )
      })
      .catch(() => {
        // A failed fetch leaves the previous map in place. Clearing it would
        // strip every definition row of its affordances on a transient error.
      })
    return () => { cancelled = true }
  }, [version])

  useShownCheck(
    types === null ? null : 'the definitions and their types',
    () => localDataService.getPropertyDefinitions().then((defs) => new Map(defs.map(d => [d.id, d.type]))),
    types,
  )

  return (
    <PropertyDefinitionTypesContext.Provider value={types}>
      {children}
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
export function usePropertyDefinitionTypes(): ReadonlyMap<string, PrimitiveType> | null {
  return useContext(PropertyDefinitionTypesContext)
}
