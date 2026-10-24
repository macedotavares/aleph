import { useEffect, useRef, useState } from 'react'
import { inverseSectionName, type InverseRelation } from '@aleph/shared'
import { linkTargetsOf, useShowBlocks, useTopicVersion, useTopicVersions } from '../contexts/DataVersion.js'
import { PROPERTY_DEFINITIONS_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { useShownCheck } from '../lib/shown-check.js'

// Whether any field has an inverse name, or is a part-of field, read once
// per change to the definitions and shared by every row: with none, which is
// every workspace until one is named, no row asks for its sections.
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
 * field's definition gives. Read again when what points at it changes, an
 * entry's block changes or moves, or a definition changes
 * (`inverse:<id>`, EA6), and when its References are bumped.
 */
export function useInverseRelations(blockId: string, enabled = true): InverseRelation[] {
  const definitions = useTopicVersion(PROPERTY_DEFINITIONS_TOPIC)
  const own = useTopicVersions([`inverse:${blockId}`, `references:${blockId}`])
  const [sections, setSections] = useState<InverseRelation[]>(NONE)
  // The block the last read was for: every open row reads, and one with no
  // sections sets nothing, so it renders nothing more.
  const readFor = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled || blockId === '') return
    let current = true
    void anyNamed(definitions).then(async (any) => {
      const next = any ? await localDataService.getInverseRelations(blockId) : NONE
      if (!current) return
      readFor.current = blockId
      setSections((prev) => (prev.length === 0 && next.length === 0 ? prev : next))
    }).catch(() => {})
    return () => { current = false }
  }, [blockId, enabled, definitions, own])
  const entries = sections.flatMap((rel) => rel.entries)
  useShowBlocks(enabled && sections.length > 0 ? `inverse:${blockId}` : null, entries.map((e) => e.block.id), [], linkTargetsOf(entries))
  useShownCheck(
    () => (enabled && readFor.current === blockId ? `the inverse relations of ${blockId}` : null),
    () => anyNamed(definitions).then((any) => (any ? localDataService.getInverseRelations(blockId) : NONE)),
    sections,
  )
  return enabled ? sections : NONE
}
