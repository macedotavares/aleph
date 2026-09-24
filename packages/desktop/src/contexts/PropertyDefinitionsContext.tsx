import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useTopicVersion } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { PROPERTY_DEFINITIONS_TOPIC } from '../services/data-version-bridge.js'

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
// One fetch, refreshed on the `property-definitions` topic (which the
// global version also fires), read through context —
// so the answer costs nothing per row. Reading it per row through
// `usePropertyDefinitions` was the reason the positional shortcut existed:
// that hook fetches every definition in the workspace on every call.
//
// Every call that can create or remove a definition bumps the topic: a row
// added under Properties bumps only `children:<anchor>`, and a set refreshed
// on the global version alone left the new row without its role until
// something unrelated bumped globally.
const PropertyDefinitionIdsContext = createContext<ReadonlySet<string> | null>(null)

export function PropertyDefinitionsProvider({ children }: { children: ReactNode }) {
  const version = useTopicVersion(PROPERTY_DEFINITIONS_TOPIC)
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .getPropertyDefinitions()
      .then((defs) => {
        if (cancelled) return
        const next = new Set(defs.map(d => d.id))
        // Every row reads this context, so a new Set with the same members
        // would re-render the whole outline for nothing — and most bumps
        // (a move, a trash) change no definition at all.
        setIds(prev =>
          prev !== null && prev.size === next.size && [...next].every(id => prev.has(id)) ? prev : next,
        )
      })
      .catch(() => {
        // A failed fetch leaves the previous set in place. Clearing it would
        // strip every definition row of its affordances on a transient error.
      })
    return () => { cancelled = true }
  }, [version])

  return (
    <PropertyDefinitionIdsContext.Provider value={ids}>
      {children}
    </PropertyDefinitionIdsContext.Provider>
  )
}

/**
 * Which blocks are property definitions, or `null` while that is not known
 * yet — outside the provider and before the first fetch. `null` is not an
 * empty set: an empty set would say "none of these rows is a definition",
 * and every definition would flash to a plain row on launch.
 */
export function usePropertyDefinitionIds(): ReadonlySet<string> | null {
  return useContext(PropertyDefinitionIdsContext)
}
