// The trash of an index about to be rebuilt, rendered from that index before
// the rebuild replaces it (`open-workspace.ts`): a reload or a rebuild loads
// it where the folder's trash file holds nothing newer.

import type { Database } from 'better-sqlite3'
import { renderFolder } from './org-sync/sync.js'
import { renderTrash } from './org-sync/trash-render.js'

/** The trash of an index about to be rebuilt; an index that can't render it gives none. */
export function ownTrash(db: Database): ReturnType<typeof renderTrash> {
  try {
    return renderTrash(db, renderFolder(db).written)
  } catch (err) {
    console.error('[startup] the old index’s trash could not be read; the folder’s stands:', err)
    return { text: '', held: new Set(), apart: new Set(), nodes: new Map(), trashed: new Set(), reads: new Set(), dates: new Map(), places: [], entries: [] }
  }
}
