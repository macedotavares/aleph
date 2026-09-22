import { useCallback, useEffect, useState } from 'react'
import type { PropertyDefinition, PropertyDefinitionPatch } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

export function usePropertyDefinitions() {
  const [definitions, setDefinitions] = useState<PropertyDefinition[]>([])
  // Subscribe to the global data version so updates anywhere in the
  // app (TypeChip in another row, schema-panel rename, etc.) trigger
  // a refetch here. Without this, definitions in different consumers
  // drift out of sync.
  const { version, bump } = useDataVersion()

  const refresh = useCallback(() => {
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [])

  useEffect(() => { refresh() }, [refresh, version])

  const create = useCallback(async (name: string, propType = 'text', multi = true) => {
    const def = await localDataService.createPropertyDefinition(name, propType, multi)
    setDefinitions(prev => [...prev, def])
    bump()
    return def
  }, [bump])

  // A patch, so a chip that changes one field cannot reset the others —
  // the hazard that made every caller resend the whole definition.
  const update = useCallback(async (id: string, patch: PropertyDefinitionPatch) => {
    const updated = await localDataService.updatePropertyDefinition(id, patch)
    setDefinitions(prev => prev.map(d => d.id === id ? updated : d))
    bump()
    return updated
  }, [bump])

  const remove = useCallback(async (id: string) => {
    await localDataService.deletePropertyDefinition(id)
    setDefinitions(prev => prev.filter(d => d.id !== id))
    bump()
  }, [bump])

  return { definitions, create, update, remove, refresh }
}
