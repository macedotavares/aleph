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
  const { bump, version } = useDataVersion()

  const fetch = useCallback(() => {
    localDataService.getTagSchema(tag).then(setProperties)
    localDataService.getPropertyDefinitions().then(setDefinitions)
  }, [tag])

  // Subscribe to the global data version so history-store undo/redo
  // (which bumps after replay) and any other side-channel write (org
  // file reload, schema rename cascade) refresh the schema list. The
  // direct user actions still update optimistically via `setProperties`
  // below; the version dep ensures replay flows through too.
  useEffect(() => { fetch() }, [fetch, version])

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

  // Legacy: add by name (creates property definition if needed). `propType`
  // is honored only when a fresh definition is created; the existing
  // definition's type is preserved when the name already exists.
  const addPropertyByName = useCallback(async (key: string, propType?: string) => {
    const updated = await localDataService.addSchemaProperty(tag, key, propType)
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

  return {
    properties,
    propertiesWithDefs,
    definitions,
    addProperty,
    removeProperty,
    addPropertyByName,
  }
}
