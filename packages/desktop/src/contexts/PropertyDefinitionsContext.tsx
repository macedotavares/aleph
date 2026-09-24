import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useDataVersion } from './DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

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
// One fetch, refreshed on the global data version, read through context —
// so the answer costs nothing per row. Reading it per row through
// `usePropertyDefinitions` was the reason the positional shortcut existed:
// that hook fetches every definition in the workspace on every call.
const PropertyDefinitionIdsContext = createContext<ReadonlySet<string>>(new Set())

export function PropertyDefinitionsProvider({ children }: { children: ReactNode }) {
  const { version } = useDataVersion()
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    let cancelled = false
    localDataService
      .getPropertyDefinitions()
      .then((defs) => {
        if (!cancelled) setIds(new Set(defs.map(d => d.id)))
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
 * Is this block a property definition?
 *
 * Defaults to `false` outside the provider and before the first fetch, which
 * degrades to an ordinary row — the same thing every surface showed before
 * this existed.
 */
export function usePropertyDefinitionIds(): ReadonlySet<string> {
  return useContext(PropertyDefinitionIdsContext)
}
