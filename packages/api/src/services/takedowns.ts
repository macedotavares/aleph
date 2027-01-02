// The operator's takedowns (docs/plans/takedown.md): a node taken down by its address, with every
// published node under it, and let back. What a takedown covers is served to nobody, and no later
// version of it is taken, until the operator lets the node back. The documents stay, so that it
// comes back as it was.

import { stampOf } from '@aleph/identity'
import type { PublicKeyHex, Takedown, TakedownListAnswer } from '@aleph/shared'
import type { Store } from '../db/store.js'
import { rowsUnder } from './documents.js'
import { accept, refuse, type ServiceResult } from './result.js'

/** A node's address on the instance. */
export interface NodeAddress {
  author: PublicKeyHex
  id: string
}

type Row = ReturnType<Store['takedownsOf']>[number]

/** A takedown as the instance tells it, without the operator's own note. */
const told = ({ node, takenDownAt, reason }: Row): Takedown => ({ node, taken_down_at: takenDownAt, reason })

/** The refusal of an address that a takedown covers, or null. */
export function takenDown(store: Store, author: PublicKeyHex, id: string): ServiceResult<never> | null {
  const row = store.takedownAt(author, id)
  return row === undefined ? null : refuse('taken-down', { takedown: told(row) })
}

/** The node and every node its published versions list under it, each once. One listed and never published is covered too, so it can't come in later by itself. */
function reached(store: Store, { author, id }: NodeAddress): string[] {
  const met = new Set([id])
  for (let ids = [id]; ids.length > 0; ) {
    const published = store.blocksIn(author, ids).filter((row) => row.state === 'published')
    ids = rowsUnder(
      published.map((row) => row.document),
      met,
    )
  }
  return [...met]
}

export function makeTakedowns(store: Store) {
  return {
    /** The author's nodes that are down, for anyone who asks. */
    list(author: PublicKeyHex): ServiceResult<TakedownListAnswer> {
      return store.authorRow(author) === undefined ? refuse('not-found') : accept({ takedowns: store.takedownsOf(author).map(told) })
    },
    /** Every takedown with its note, the oldest first, for the operator alone. */
    all: () => store.allTakedowns(),
    /**
     * Takes down the node at an address, and answers how many addresses that covers. A node that is
     * down already takes the new reason, and what is under it now is covered too. `at` is in milliseconds.
     */
    takeDown({ author, id }: NodeAddress, { reason, note }: { reason: string; note: string | null }, at: number): ServiceResult<{ nodes: number }> {
      return store.transaction(() => {
        // A node only people with its link can open has no block here, and is taken down by its address all the same.
        if (store.blockAt(author, id) === undefined && store.linkAt(author, id) === undefined) return refuse('not-found')
        const ids = reached(store, { author, id })
        store.putTakedown({ author, node: id, takenDownAt: stampOf(at), reason, note }, ids)
        return accept({ nodes: ids.length })
      })
    },
    /** Lets a node back. What another takedown covers too stays down. */
    letBack({ author, id }: NodeAddress): ServiceResult<null> {
      return store.transaction(() => (store.deleteTakedown(author, id) ? accept(null) : refuse('not-found')))
    },
  }
}
