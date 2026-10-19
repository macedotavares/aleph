import { useEffect, useState } from 'react'
import { inverseSectionName, type InverseRelation } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'

// Whether any field has an inverse name, or is a part-of field, read once per pause in the writes
// and shared by every row: with none, which is every workspace until one is
// named, no row asks for its sections.
let named: { version: number; any: Promise<boolean> } | null = null
function anyNamed(version: number): Promise<boolean> {
  if (named === null || named.version !== version) {
    named = {
      version,
      any: localDataService.getPropertyDefinitions().then(
        (defs) => defs.some((d) => inverseSectionName(d) !== null),
        () => false,
      ),
    }
  }
  return named.any
}

const NONE: InverseRelation[] = []

/**
 * The named sections under a block's Properties (inverse relations,
 * docs/plans/part-of-and-inverse.md): who points at it, by the name their
 * field's definition gives. Read again when the writes pause.
 */
export function useInverseRelations(blockId: string, enabled = true): InverseRelation[] {
  const settled = useTopicVersion(GRAPH_SETTLED_TOPIC)
  const own = useTopicVersion(`references:${blockId}`)
  const [sections, setSections] = useState<InverseRelation[]>(NONE)
  useEffect(() => {
    if (!enabled || blockId === '') return
    let current = true
    void anyNamed(settled).then(async (any) => {
      const next = any ? await localDataService.getInverseRelations(blockId) : NONE
      if (current) setSections((prev) => (prev.length === 0 && next.length === 0 ? prev : next))
    }).catch(() => {})
    return () => { current = false }
  }, [blockId, enabled, settled, own])
  return enabled ? sections : NONE
}
