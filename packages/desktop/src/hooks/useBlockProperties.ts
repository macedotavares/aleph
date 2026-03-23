import { useCallback, useEffect, useState } from 'react'
import type { BlockProperty, PropertyValue } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'

export function useBlockProperties(blockId: string) {
  const version = useTopicVersion(`properties:${blockId}`)
  const [properties, setProperties] = useState<BlockProperty[]>([])

  useEffect(() => {
    localDataService.getBlockProperties(blockId).then(setProperties)
  }, [blockId, version])

  const setProperty = useCallback(async (key: string, value: string) => {
    const updated = await localDataService.setBlockProperty(blockId, key, value, 'tag')
    setProperties(prev => {
      const idx = prev.findIndex(p => p.key === key)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = updated
        return next
      }
      return [...prev, updated]
    })
  }, [blockId])

  const addValue = useCallback(async (
    propertyId: string,
    value: string,
    refBlockId: string | null,
  ): Promise<PropertyValue> => {
    const newVal = await localDataService.addPropertyValue(propertyId, value, refBlockId)
    setProperties(prev => prev.map(p =>
      p.id === propertyId ? { ...p, values: [...p.values, newVal] } : p
    ))
    return newVal
  }, [])

  const removeValue = useCallback(async (valueId: string, propertyId: string) => {
    await localDataService.removePropertyValue(valueId)
    setProperties(prev => prev.map(p =>
      p.id === propertyId
        ? { ...p, values: p.values.filter(v => v.id !== valueId) }
        : p
    ))
  }, [])

  const reorderValues = useCallback(async (propertyId: string, valueIds: string[]) => {
    await localDataService.reorderPropertyValues(propertyId, valueIds)
    setProperties(prev => prev.map(p => {
      if (p.id !== propertyId) return p
      const ordered = valueIds
        .map((vid, i) => {
          const v = p.values.find(val => val.id === vid)
          return v ? { ...v, position: i } : null
        })
        .filter((v): v is PropertyValue => v !== null)
      return { ...p, values: ordered }
    }))
  }, [])

  return { properties, setProperty, addValue, removeValue, reorderValues }
}
