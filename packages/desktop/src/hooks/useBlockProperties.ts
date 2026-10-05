import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlockProperty, FieldAddress, PropertyValue } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import {
  recordRemovePropertyValue,
  recordReorderPropertyValues,
} from '../services/history/index.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { bridgeBump } from '../services/data-version-bridge.js'

export function useBlockProperties(blockId: string) {
  const version = useTopicVersion(`properties:${blockId}`)
  const [properties, setProperties] = useState<BlockProperty[]>([])
  // The block whose properties have been read at least once.
  const [readFor, setReadFor] = useState<string | null>(null)

  useEffect(() => {
    localDataService.getBlockProperties(blockId).then((read) => {
      setProperties(read)
      setReadFor(blockId)
    })
  }, [blockId, version])
  // A row opening around this one grows once its properties are here.
  useHoldReveal(readFor !== blockId)

  // A field is named by its address when a value is written: an empty tag
  // field has no row yet, and its first value creates it (P3). The cells
  // hold the field's id, so the address comes from the last read.
  const latest = useRef(properties)
  latest.current = properties
  const addressOf = useCallback((id: string): FieldAddress => {
    const p = latest.current.find(f => f.id === id)
    return p ? { id: p.id, blockId: p.blockId, propertyId: p.propertyId } : { id, blockId, propertyId: null }
  }, [blockId])

  const addValue = useCallback(async (
    propertyId: string,
    value: string,
    refBlockId: string | null,
  ): Promise<PropertyValue> => {
    const newVal = await localDataService.addPropertyValue(addressOf(propertyId), value, refBlockId)
    setProperties(prev => prev.map(p =>
      p.id === propertyId ? { ...p, values: [...p.values, newVal] } : p
    ))
    return newVal
  }, [addressOf])

  const removeValue = useCallback(async (valueId: string, propertyId: string) => {
    // Capture pre-state so undo can restore the value with its original
    // text and ref. We have it in the hook's `properties` snapshot.
    const prop = properties.find(p => p.id === propertyId)
    const v = prop?.values.find(val => val.id === valueId)
    if (v) {
      await recordRemovePropertyValue(valueId, addressOf(propertyId), v.value, v.refBlockId ?? null)
    } else {
      await localDataService.removePropertyValue(valueId)
    }
    setProperties(prev => prev.map(p =>
      p.id === propertyId
        ? { ...p, values: p.values.filter(v => v.id !== valueId) }
        : p
    ))
    // A field a tag maps the box onto, left empty, unticks it (T9): the row
    // reads its box again.
    bridgeBump([`block:${blockId}`])
  }, [properties, blockId, addressOf])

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

  // × on a field: its values go, and a field a tag of the block binds is
  // hidden on this block (P3), so it moves to the section's tray. The
  // definition under the Properties anchor isn't touched, nor the tag's
  // other blocks. Every rendering of the block reads it again.
  const removeProperty = useCallback(async (propertyDefId: string) => {
    await localDataService.hideBlockField(blockId, propertyDefId)
    setProperties(prev => prev.filter(p => p.propertyId !== propertyDefId))
    bridgeBump([`properties:${blockId}`])
  }, [blockId])

  // "+ field" in the tray: the hidden field shows again, empty.
  const addProperty = useCallback(async (propertyDefId: string) => {
    await localDataService.showBlockField(blockId, propertyDefId)
    bridgeBump([`properties:${blockId}`])
  }, [blockId])

  return { properties, addValue, removeValue, reorderValues, removeProperty, addProperty }
}
