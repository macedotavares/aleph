import { generateKeyBetween } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { localDataService } from './local-data-service.js'

/**
 * Turn a search node back into a plain block, keeping what it found: each
 * current result becomes a reference child, in result order. One undo step.
 *
 * The user built the query to see those blocks, so dropping them with the
 * kind would lose the work. Every surface that turns a search node plain
 * goes through here — the menu entry, and Backspace on an empty title.
 */
export async function materializeSearchAsPlain(blockId: string): Promise<void> {
  const query = await localDataService.getSearchQuery(blockId)
  const results = query ? await localDataService.executeSearchQuery(blockId, query) : []
  await historyStore.batch('search-to-plain', async () => {
    let prevPos: string | null = null
    for (const r of results) {
      if (r.block.id === blockId) continue
      prevPos = generateKeyBetween(prevPos, null)
      await localDataService.createPlacement(r.block.id, blockId, prevPos, true)
    }
    await localDataService.setSearchQuery(blockId, { filter: null })
    await localDataService.setBlockKind(blockId, null)
  }, blockId)
}
