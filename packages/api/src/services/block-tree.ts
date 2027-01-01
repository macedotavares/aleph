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
  /** The place among the block's own rows of the first one the limit left out, or null when none of its own was. */
  next: number | null
}

interface Cut {
  limit: number
  /** How many of the block's own rows are passed over. */
  from: number
}

function gather(store: Store, signers: Signers, root: { author: PublicKeyHex; id: string; document: Uint8Array }, { limit, from }: Cut): Tree {
  const documents = [root.document]
  const own = rowsUnder([root.document], new Set([root.id]))
  const asked = own.slice(from)
  // Kept by address, so a block that lists itself, or two that list each other, end.
  const met = new Set([root.id, ...asked])
  let ids = asked
  while (ids.length > 0) {
    const rows = new Map(store.blocksIn(root.author, ids).map((row) => [row.id, row]))
    const down = store.takenDownAmong(root.author, ids)
    const level: Uint8Array[] = []
    for (const id of ids) {
      const row = rows.get(id)
      if (row?.state !== 'published' || down.has(id) || signers.isRemoved(row.signer, row.device)) continue
      if (documents.length >= limit) return { documents, truncated: true, next: ids === asked ? own.indexOf(id) : null }
      documents.push(row.document)
      level.push(row.document)
    }
    ids = rowsUnder(level, met)
  }
  return { documents, truncated: false, next: null }
}

export function makeBlockTree(store: Store, signers: Signers) {
  return {
    /** Those of `ids` that are published under `author` and can be served, each with its document, for the links of a page. */
    publishedAmong(author: PublicKeyHex, ids: readonly string[]): Map<string, Uint8Array> {
      const down = store.takenDownAmong(author, ids)
      const served = store.blocksIn(author, ids).filter((row) => row.state === 'published' && !down.has(row.id) && !signers.isRemoved(row.signer, row.device))
      return new Map(served.map((row) => [row.id, row.document]))
    },
    /** The block at an address with those under it, at most `limit` documents, its first `from` rows passed over. The block itself is refused as a read refuses it. */
    tree(author: PublicKeyHex, id: string, limit = DEFAULT_LIMIT, from = 0): ServiceResult<Tree> {
      const root = servableBlock(store, author, id)
      return root.ok ? accept(gather(store, signers, root.value, { limit: Math.min(limit, MOST), from })) : root
    },
  }
}
