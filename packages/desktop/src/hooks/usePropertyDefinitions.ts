import { useCallback, useEffect, useState } from 'react'
import type { PropertyDefinition } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export function usePropertyDefinitions() {
  const [definitions, setDefinitions] = useState<PropertyDefinition[]>([])

  const refresh = useCallback(() => {
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const create = useCallback(async (name: string, propType = 'text', multi = true) => {
    const def = await localDataService.createPropertyDefinition(name, propType, multi)
    setDefinitions(prev => [...prev, def])
    return def
  }, [])

  const update = useCallback(async (id: string, name: string, propType: string, multi: boolean) => {
    const updated = await localDataService.updatePropertyDefinition(id, name, propType, multi)
    setDefinitions(prev => prev.map(d => d.id === id ? updated : d))
    return updated
  }, [])

  const remove = useCallback(async (id: string) => {
    await localDataService.deletePropertyDefinition(id)
    setDefinitions(prev => prev.filter(d => d.id !== id))
  }, [])

  return { definitions, create, update, remove, refresh }
}
