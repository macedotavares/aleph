import { useCallback } from 'react'
import type { TagColorName } from '@aleph/shared'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { localDataService } from '../services/local-data-service.js'
import { TAG_COLORS_TOPIC, bridgeBump } from '../services/data-version-bridge.js'

/**
 * Every tag's colour (docs/plans/tag-colours.md), read from
 * `TagColorsProvider`: `byName` for a chip or a tagged row's bullet, `byId`
 * for a tag block's own row and the Colour settings row. `setColor` is the
 * picker's write; it bumps the map's own topic so the change shows at once.
 * Choosing a colour is one undo step (since 2026-10-05).
 */
export function useTagColors(): {
  byName: ReadonlyMap<string, TagColorName>
  byId: ReadonlyMap<string, string>
  setColor: (tagId: string, name: TagColorName) => Promise<void>
} {
  const { byName, byId } = useTagColorsContext()
  const setColor = useCallback(async (tagId: string, name: TagColorName) => {
    await localDataService.setTagColor(tagId, name)
    bridgeBump([TAG_COLORS_TOPIC])
  }, [])
  return { byName, byId, setColor }
}

/**
 * Whether `id` is a tag block: placed directly under Tags, live, with a
 * name. A fact about the block, so a tag drawn in a references panel or a
 * portal takes the tag glyph and its rows too.
 */
export function useIsTagBlock(id: string): boolean {
  return useTagColorsContext().byId.has(id)
}
