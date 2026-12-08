import { useCallback, useEffect, useRef, useState } from 'react'
import { ENTRIES_PAGE, LIST_FIRST_WINDOW, inverseSectionName, type InverseRelation } from '@aleph/shared'
import { linkTargetsOf, useShowBlocks, useTopicVersion, useTopicVersions } from '../contexts/DataVersion.js'
import { PROPERTY_DEFINITIONS_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { useShownCheck } from '../lib/shown-check.js'
import { keepUnchanged, keepUnchangedRows } from '../lib/keep-rows.js'

// Whether any field has an inverse name, or is a part-of field, its own or
// a tag's (docs/plans/inverse-by-tag.md), read once per change to the
// definitions and shared by every row: with none, which is every workspace
// until one is named, no row asks for its sections.
let named: { version: number; any: Promise<boolean> } | null = null
function anyNamed(version: number): Promise<boolean> {
  if (named === null || named.version !== version) {
    named = {
      version,
      any: localDataService.getPropertyDefinitions().then(
        (defs) =>
          defs.some(
            (d) => inverseSectionName(d) !== null || d.tagSettings.some((s) => (s.inverseName ?? '') !== '' || s.partOf === true),
          ),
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
 * field's definition gives, each with its first entries and its total, and
 * `more` as many more of each: 500 on its page, where a group scrolls by
 * window (EA10), and 20 under a row, where each entry mounts as a row
 * (`ENTRIES_PAGE`). Read again when what points at it
 * changes, an entry's block changes or moves, or a definition changes
 * (`inverse:<id>`, EA6), and when its References are bumped. On a place's
 * own page (`atPage`), the notes made there come first, as Made here
 * (docs/plans/map-section.md, part 2), read whether or not any field is
 * named, and again as its pin changes (`inverse:<id>`).
 */
export function useInverseRelations(blockId: string, enabled = true, atPage = false): { sections: InverseRelation[]; more: () => void } {
  const definitions = useTopicVersion(PROPERTY_DEFINITIONS_TOPIC)
  const own = useTopicVersions([`inverse:${blockId}`, `references:${blockId}`])
  const [sections, setSections] = useState<InverseRelation[]>(NONE)
  const step = atPage ? LIST_FIRST_WINDOW : ENTRIES_PAGE
  const [limit, setLimit] = useState({ blockId, count: step })
  const count = limit.blockId === blockId ? limit.count : step
  // The block the last read was for: every open row reads, and one with no
  // sections sets nothing, so it renders nothing more.
  const readFor = useRef<string | null>(null)
  useEffect(() => {
    if (!enabled || blockId === '') return
    let current = true
    void (atPage ? Promise.resolve(true) : anyNamed(definitions)).then(async (any) => {
      const next = any ? await localDataService.getInverseRelations(blockId, count, atPage) : NONE
      if (!current) return
      readFor.current = blockId
      // A section and an entry as they were keep their objects, so only
      // what changed renders again (EA6).
      setSections((prev) => keepSections(prev, next))
    }).catch(() => { /* why: the sections keep what they show. */ })
    return () => { current = false }
  }, [blockId, enabled, definitions, own, count, atPage])
  const entries = sections.flatMap((rel) => rel.entries)
  useShowBlocks(enabled && sections.length > 0 ? `inverse:${blockId}` : null, entries.map((e) => e.block.id), [], linkTargetsOf(entries))
  useShownCheck(
    () => (enabled && readFor.current === blockId ? `the inverse relations of ${blockId}` : null),
    () => (atPage ? Promise.resolve(true) : anyNamed(definitions)).then((any) => (any ? localDataService.getInverseRelations(blockId, count, atPage) : NONE)),
    sections,
  )
  const more = useCallback(() => { setLimit({ blockId, count: count + step }) }, [blockId, count, step])
  return { sections: enabled ? sections : NONE, more }
}

function keepSections(prev: InverseRelation[], next: InverseRelation[]): InverseRelation[] {
  if (prev.length === 0 && next.length === 0) return prev
  const kept = keepUnchanged(prev, next, (section) => section.name).map((section) => {
    const old = prev.find((p) => p.name === section.name)
    if (old === undefined || old === section) return section
    const entries = keepUnchangedRows(old.entries, section.entries)
    return entries === section.entries ? section : { ...section, entries }
  })
  return kept.length === prev.length && kept.every((section, i) => section === prev[i]) ? prev : kept
}
