// Choosing the workspace's clippings tag (Settings › PDFs). The tag goes on
// the clippings made after it is chosen, as the main process makes them
// (`clipPassage`); the clippings already made keep their tags.

import type { ClippingsTag } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { localDataService } from './local-data-service.js'

/** Choose the clippings tag, or none: one undo step. */
export async function chooseClippingsTag(tag: ClippingsTag | null): Promise<void> {
  await historyStore.batch('clippings-tag', () => localDataService.setClippingsTag(tag?.tagId ?? null), tag?.tagId ?? null)
}
