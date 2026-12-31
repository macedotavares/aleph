// A shared node another of this person's computers made the workspace's own again (docs/plans/shared-node.md, SN4
// step 3): its owner stopped sharing it there. The take that says so moved its home out of the Shared node in this
// index (`../document/adopt-shared.ts`). Someone else's node that ended on another computer is marked `ended` by the
// take instead, and its copy is made here too (`endings.ts`, docs/plans/kept-copy.md). This computer still
// keeps the node's document and keys in app data, and may run them. Here is the test for that, which the service
// asks after each take that named a room and before it opens a node it keeps files for (`endings.ts`, `letGo`).

import type { Database } from 'better-sqlite3'
import type { PublicKeyHex } from '@aleph/shared'
import { sharedRoomOf } from '../db/shared-rows.js'
import type { NodeState } from './node-store.js'
import { holdsBlock, isSharedNode } from './rows.js'

/**
 * Whether the person's own node `state` describes is no shared node in this index any more, while the index holds
 * its rows as the workspace's own. A node the index names a room for is one to adopt (`unadoptedNodes`). Someone
 * else's node is never one: it ends by its room's log (`endings.ts`), and one the index holds nothing of lost its
 * rows to a rebuild and lands again from its document (`lostRows`).
 */
export function unsharedElsewhere(db: Database, state: NodeState, person: PublicKeyHex): boolean {
  const id = state.node
  return state.owner === person && state.stage === 'open' && !isSharedNode(db, id) && sharedRoomOf(db, id) === null && holdsBlock(db, id)
}
