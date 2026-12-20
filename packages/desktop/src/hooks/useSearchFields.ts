// The fields a search's Property clause offers: every property, then every
// key nodes hold with no definition behind it, marked ad hoc in the list
// (docs/plans/ad-hoc-keys.md, step 3).

import { useEffect, useMemo, useState } from 'react'
import type { PropertyDefinition } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { withBareKeys } from '../lib/search-draft.js'

/** `definitions` and the bare keys no definition names, read again as the workspace changes. */
export function useSearchFields(definitions: readonly PropertyDefinition[]): PropertyDefinition[] {
  const { version } = useDataVersion()
  const [keys, setKeys] = useState<readonly string[]>([])
  useEffect(() => {
    let cancelled = false
    void localDataService.getBareKeys().then((next) => {
      if (!cancelled) setKeys(next)
    })
    return () => {
      cancelled = true
    }
  }, [version, definitions])
  return useMemo(() => withBareKeys(definitions, keys), [definitions, keys])
}
