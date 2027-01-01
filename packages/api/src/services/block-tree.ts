// A block and the published blocks under it, level by level (the N3 plan's section 4.4), as
// `readTree` answers it and the page draws it. A row that isn't held, is unpublished, was taken
// down or was signed by a removed computer is left out with everything under it.

import type { PublicKeyHex } from '@aleph/shared'
import type { Store } from '../db/store.js'
import { rowsUnder } from './documents.js'
import { servableBlock } from './published-blocks.js'
import { accept, type ServiceResult } from './result.js'
import type { Signers } from './signers.js'

/** How many documents a tree holds when its caller doesn't say, and at most. */
const DEFAULT_LIMIT = 200
const MOST = 1000

interface Tree {
  documents: Uint8Array[]
  /** The limit cut the answer short: a row that would have been served was left out. */
  truncated: boolean
}

function gather(store: Store, signers: Signers, root: { author: PublicKeyHex; id: string; document: Uint8Array }, limit: number): Tree {
  const documents = [root.document]
  // Kept by address, so a block that lists itself, or two that list each other, end.
  const met = new Set([root.id])
  let level = [root.document]
  while (level.length > 0) {
    const ids = rowsUnder(level, met)
    const rows = new Map(store.blocksIn(root.author, ids).map((row) => [row.id, row]))
    const down = store.takenDownAmong(root.author, ids)
    level = []
    for (const id of ids) {
      const row = rows.get(id)
      if (row?.state !== 'published' || down.has(id) || signers.isRemoved(row.signer, row.device)) continue
      if (documents.length >= limit) return { documents, truncated: true }
      documents.push(row.document)
      level.push(row.document)
    }
  }
  return { documents, truncated: false }
}

export function makeBlockTree(store: Store, signers: Signers) {
  return {
    /** Those of `ids` that are published under `author` and can be served, for the links of a page. */
    publishedAmong(author: PublicKeyHex, ids: readonly string[]): Set<string> {
      const down = store.takenDownAmong(author, ids)
      const served = store.blocksIn(author, ids).filter((row) => row.state === 'published' && !down.has(row.id) && !signers.isRemoved(row.signer, row.device))
      return new Set(served.map((row) => row.id))
    },
    /** The block at an address with those under it, at most `limit` documents. The block itself is refused as a read refuses it. */
    tree(author: PublicKeyHex, id: string, limit = DEFAULT_LIMIT): ServiceResult<Tree> {
      const root = servableBlock(store, author, id)
      return root.ok ? accept(gather(store, signers, root.value, Math.min(limit, MOST))) : root
    },
  }
}
