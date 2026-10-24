import { useCallback } from 'react'
import { generateKeyBetween } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore } from '../services/history/index.js'

/**
 * A new empty row at the top of `parentId`'s children, with the caret in it:
 * what Enter in the note under a hoisted or calendar title does (O6), since
 * the row directly underneath is the first child. Resolves to the new row's
 * block, for a caller holding the keys typed meanwhile (`holdEnterTyping`).
 */
export function useAddFirstChild(parentId: string) {
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()
  return useCallback(async (): Promise<string> => {
    const first = (await localDataService.getChildren(parentId))[0]
    const created = await historyStore.batch('note-enter', () =>
      localDataService.createBlock('', null, parentId, generateKeyBetween(null, first?.placement.position ?? null)),
    )
    // Its first row: the list mounts in the commit.
    bump([`children:${parentId}`])
    ctx.requestFocus(created.block.id)
    return created.block.id
  }, [parentId, bump, ctx])
}
