import { useCallback, useEffect, useState } from 'react'
import type { TagSchemaProperty, PropertyDefinition } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export interface TagPropertyWithDef {
  tagProperty: TagSchemaProperty
  definition: PropertyDefinition | null
}

export function useTagProperties(tag: string) {
  const [properties, setProperties] = useState<TagSchemaProperty[]>([])
  const [definitions, setDefinitions] = useState<PropertyDefinition[]>([])

  const fetch = useCallback(() => {
    localDataService.getTagSchema(tag).then(setProperties)
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [tag])

  useEffect(() => { fetch() }, [fetch])

  const addProperty = useCallback(async (propertyId: string) => {
    const updated = await localDataService.addTagProperty(tag, propertyId)
    setProperties(updated)
  }, [tag])

  const removeProperty = useCallback(async (propertyId: string) => {
    const updated = await localDataService.removeTagProperty(tag, propertyId)
    setProperties(updated)
  }, [tag])

  // Legacy: add by name (creates property definition if needed)
  const addPropertyByName = useCallback(async (key: string) => {
    const updated = await localDataService.addSchemaProperty(tag, key)
    setProperties(updated)
    // Refresh definitions since a new one may have been created
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [tag])

  // Combine properties with their definitions
  const propertiesWithDefs: TagPropertyWithDef[] = properties.map(tp => ({
    tagProperty: tp,
    definition: definitions.find(d => d.id === tp.propertyId) ?? null,
  }))

  return { properties, propertiesWithDefs, definitions, addProperty, removeProperty, addPropertyByName }
}
