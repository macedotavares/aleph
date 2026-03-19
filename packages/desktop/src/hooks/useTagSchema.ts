import { useCallback, useEffect, useState } from 'react'
import type { TagSchemaProperty } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

/** @deprecated Use useTagProperties instead */
export function useTagSchema(tag: string) {
  const [properties, setProperties] = useState<TagSchemaProperty[]>([])

  const fetch = useCallback(() => {
    localDataService.getTagSchema(tag).then(setProperties)
  }, [tag])

  useEffect(() => { fetch() }, [fetch])

  const addProperty = useCallback(async (key: string) => {
    const updated = await localDataService.addSchemaProperty(tag, key)
    setProperties(updated)
  }, [tag])

  const removeProperty = useCallback(async (propertyId: string) => {
    const updated = await localDataService.removeTagProperty(tag, propertyId)
    setProperties(updated)
  }, [tag])

  return { properties, addProperty, removeProperty }
}
