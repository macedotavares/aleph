import { useCallback, useEffect, useState } from 'react'
import type { BlockProperty, PropertyValue } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import {
  recordRemovePropertyValue,
  recordReorderPropertyValues,
} from '../services/history/index.js'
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
    // Capture pre-state so undo can restore the value with its original
    // text and ref. We have it in the hook's `properties` snapshot.
    const prop = properties.find(p => p.id === propertyId)
    const v = prop?.values.find(val => val.id === valueId)
    if (v) {
      await recordRemovePropertyValue(valueId, propertyId, v.value, v.refBlockId ?? null)
    } else {
      await localDataService.removePropertyValue(valueId)
    }
    setProperties(prev => prev.map(p =>
      p.id === propertyId
        ? { ...p, values: p.values.filter(v => v.id !== valueId) }
        : p
    ))
  }, [properties])

  const reorderValues = useCallback(async (propertyId: string, valueIds: string[]) => {
    const prop = properties.find(p => p.id === propertyId)
    const before = prop ? prop.values.map(v => v.id) : valueIds
    await recordReorderPropertyValues(propertyId, before, valueIds)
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
  }, [properties])

  // Delete a property entirely from this block — clears all values and
  // the block_properties row. The property *definition* under the
  // Properties anchor isn't touched; only this block's binding to it.
  // For tag-bound properties, the inverse is `addProperty(definitionId)`
  // which reseeds an empty row; the section's tray of removed-but-
  // schema-defined properties drives that round-trip.
  const removeProperty = useCallback(async (propertyDefId: string) => {
    await localDataService.removeBlockProperty(blockId, propertyDefId)
    setProperties(prev => prev.filter(p => p.propertyId !== propertyDefId))
  }, [blockId])

  // Re-attach a schema property to this block as an empty row. Refetches
  // afterwards so the new row arrives populated with the right `key`,
  // `propertyType`, etc. (the Rust insert produces just the row; the
  // resolved view comes from the JOINing query).
  const addProperty = useCallback(async (propertyDefId: string) => {
    await localDataService.addBlockProperty(blockId, propertyDefId)
    const fresh = await localDataService.getBlockProperties(blockId)
    setProperties(fresh)
  }, [blockId])

  return { properties, setProperty, addValue, removeValue, reorderValues, removeProperty, addProperty }
}
