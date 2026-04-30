import { useCallback, useEffect, useState } from 'react'
import type { TagSchemaProperty, PropertyDefinition } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

export interface TagPropertyWithDef {
  tagProperty: TagSchemaProperty
  definition: PropertyDefinition | null
}

export function useTagProperties(tag: string) {
  const [properties, setProperties] = useState<TagSchemaProperty[]>([])
  const [definitions, setDefinitions] = useState<PropertyDefinition[]>([])
  const { bump } = useDataVersion()

  const fetch = useCallback(() => {
    localDataService.getTagSchema(tag).then(setProperties)
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [tag])

  useEffect(() => { fetch() }, [fetch])

  const addProperty = useCallback(async (propertyId: string) => {
    const updated = await localDataService.addTagProperty(tag, propertyId)
    setProperties(updated)
    // Schema changed: every block with this tag has a new/revived property
    // row, so refresh all property-table consumers.
    bump()
  }, [tag, bump])

  const removeProperty = useCallback(async (propertyId: string) => {
    const updated = await localDataService.removeTagProperty(tag, propertyId)
    setProperties(updated)
    bump()
  }, [tag, bump])

  // Legacy: add by name (creates property definition if needed)
  const addPropertyByName = useCallback(async (key: string) => {
    const updated = await localDataService.addSchemaProperty(tag, key)
    setProperties(updated)
    // Refresh definitions since a new one may have been created
    localDataService.getPropertyDefinitions().then(setDefinitions)
    bump()
  }, [tag, bump])

  // Combine properties with their definitions
  const propertiesWithDefs: TagPropertyWithDef[] = properties.map(tp => ({
    tagProperty: tp,
    definition: definitions.find(d => d.id === tp.propertyId) ?? null,
  }))

  return { properties, propertiesWithDefs, definitions, addProperty, removeProperty, addPropertyByName }
}
