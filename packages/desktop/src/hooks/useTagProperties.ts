import { useCallback, useEffect, useState } from 'react'
import type { TagSchemaProperty, PropertyDefinition } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'
import { useDataVersion, useTopicVersions } from '../contexts/DataVersion.js'
import { PROPERTY_DEFINITIONS_TOPIC, TAG_SETTINGS_TOPIC } from '../services/data-version-bridge.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

interface TagPropertyWithDef {
  tagProperty: TagSchemaProperty
  definition: PropertyDefinition | null
}

export function useTagProperties(tag: string) {
  const [properties, setProperties] = useState<TagSchemaProperty[]>([])
  const [definitions, setDefinitions] = useState<PropertyDefinition[]>([])
  const { bump } = useDataVersion()
  const version = useTopicVersions(TAG_PROPERTY_TOPICS)
  const [readFor, setReadFor] = useState<string | null>(null)

  const fetch = useCallback(() => {
    void Promise.all([localDataService.getTagSchema(tag), localDataService.getPropertyDefinitions()]).then(([props, defs]) => {
      setProperties(props)
      setDefinitions(defs)
      setReadFor(tag)
    })
  }, [tag])

  // A change to a tag's settings or a definition lands these topics (EA6):
  // undo and redo, a reload, a schema rename cascade refresh the schema
  // list. The direct user actions still update optimistically via
  // `setProperties` below; the topics bring replay through too.
  useEffect(() => { fetch() }, [fetch, version])
  useShownCheck(readFor === tag ? `the fields of #${tag}` : null, () => localDataService.getTagSchema(tag), properties)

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

  // Reorder the schema rows for this tag. `direction` shifts the row
  // at `propertyId` one step up or down. The Cmd+↑/↓ handler in
  // TagSchemaList calls this; the underlying tag_properties.position
  // values are rewritten as 0..N over the new ordering. See
  // architecture-audit R10 for the deeper refactor that would let the
  // canvas-level reorder hooks just work for this surface.
  const moveProperty = useCallback(async (propertyId: string, direction: 'up' | 'down') => {
    const idx = properties.findIndex(p => p.propertyId === propertyId)
    if (idx === -1) return
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= properties.length) return
    const next = properties.slice()
    const tmp = present(next[idx])
    next[idx] = present(next[swapIdx])
    next[swapIdx] = tmp
    setProperties(next)
    const before = properties.map(p => p.propertyId)
    const after = next.map(p => p.propertyId)
    await localDataService.reorderTagProperties(tag, after)
    historyStore.run({ kind: 'reorderTagProperties', tag, before, after })
    bump()
  }, [properties, tag, bump])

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
    moveProperty,
  }
}

const TAG_PROPERTY_TOPICS = [TAG_SETTINGS_TOPIC, PROPERTY_DEFINITIONS_TOPIC]
