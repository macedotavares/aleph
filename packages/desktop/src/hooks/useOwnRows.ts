import { useMemo } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { usePropertyDefinitionMode, usePropertyDefinitionSetBy } from '../contexts/PropertyDefinitionsContext.js'
import { useBuildsText } from '../contexts/TagColorsContext.js'
import { definitionRows, tagTextRows } from '../lib/definition-rows.js'

// Which of a list's rows its settings draw under them (`lib/definition-rows.ts`),
// read from the settings that decide it: a property's Values and Set by, a
// tag's Text (backlog #31). The row and the page ask it alike.

/**
 * The own rows of `items`, the children of `definitionId` (a property, null
 * for none) or of `tagId` (a tag, null for none); `nested` says whether the
 * settings are drawn there. `mode` is the property's Values choice, which a
 * row reads for more than its own rows.
 */
export function useOwnRows(definitionId: string | null, tagId: string | null, items: BlockWithPlacement[], nested: boolean) {
  const mode = usePropertyDefinitionMode(definitionId)
  const setBy = usePropertyDefinitionSetBy(definitionId)
  const builds = useBuildsText(tagId)
  const rows = useMemo(
    () => (tagId !== null ? tagTextRows(builds, items, nested) : definitionRows(mode, setBy, items, nested)),
    [tagId, builds, mode, setBy, items, nested],
  )
  return { mode, rows }
}
