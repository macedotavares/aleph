import { useCallback, useEffect, useState } from 'react'
import type { PropertyDefinition, PropertyDefinitionPatch } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'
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
    // Undo trashes the block, which takes its `property_definitions` row and
    // its Properties-anchor placement with it; redo restores all three.
    historyStore.run({ kind: 'createBlock', blockId: def.id, content: name }, def.id)
    setDefinitions(prev => [...prev, def])
    bump()
    return def
  }, [bump])

  // A patch, so a chip that changes one field cannot reset the others —
  // the hazard that made every caller resend the whole definition.
  // A patch carries only what changed, so the inverse is the same keys read
  // off the definition as it stands — anything the patch does not name is
  // untouched by both directions.
  const update = useCallback(async (id: string, patch: PropertyDefinitionPatch) => {
    const prior = definitions.find(d => d.id === id)
    const updated = await localDataService.updatePropertyDefinition(id, patch)
    if (prior) {
      const before: PropertyDefinitionPatch = {}
      if (patch.name !== undefined) before.name = prior.name
      if (patch.type !== undefined) before.type = prior.type
      if (patch.multi !== undefined) before.multi = prior.multi
      if (patch.valuesMode !== undefined) before.valuesMode = prior.valuesMode
      if (patch.suggestSaved !== undefined) before.suggestSaved = prior.suggestSaved
      if (patch.withTime !== undefined) before.withTime = prior.withTime
      if (patch.defaultValue !== undefined) before.defaultValue = prior.defaultValue
      // A first tag has none to go back to: undo leaves the search, as it
      // leaves the Options container.
      if (patch.sourceTag !== undefined && prior.sourceTag !== null) before.sourceTag = prior.sourceTag
      historyStore.run({ kind: 'updatePropertyDefinition', id, before, after: patch }, id)
    }
    setDefinitions(prev => prev.map(d => d.id === id ? updated : d))
    bump()
    return updated
  }, [definitions, bump])

  const remove = useCallback(async (id: string) => {
    // Deleting a definition is one row in `trash`, so `trashBlock` is the
    // command and `restoreBlock` the inverse — no new kind needed.
    await localDataService.deletePropertyDefinition(id)
    historyStore.run({ kind: 'trashBlock', blockId: id }, id)
    setDefinitions(prev => prev.filter(d => d.id !== id))
    bump()
  }, [bump])

  return { definitions, create, update, remove, refresh }
}
