// A shared node another of this person's computers made the workspace's own again (docs/plans/shared-node.md, SN4
// step 3): its owner stopped sharing it there, or the copy someone kept of it went to the Trash there. The take that
// says so moved its home out of the Shared node in this index (`../document/adopt-shared.ts`). This computer still
// keeps the node's document and keys in app data, and may run them. Here is the test for that, which the service
// asks after each take that named a room and before it opens a node it keeps files for (`endings.ts`, `letGo`).

import type { Database } from 'better-sqlite3'
import type { PublicKeyHex } from '@aleph/shared'
import { sharedRoomOf } from '../db/shared-rows.js'
import type { NodeState } from './node-store.js'
import { holdsBlock, isSharedNode, isStub } from './rows.js'

/**
 * Whether the node `state` describes is no shared node in this index any more, while the index holds its rows as the
 * workspace's own. A node the index names a room for is one to adopt (`unadoptedNodes`). Someone else's node the
 * index holds nothing of, or a stub of, lost its rows to a rebuild and lands again from its document (`lostRows`).
 */
export function unsharedElsewhere(db: Database, state: NodeState, person: PublicKeyHex): boolean {
  const id = state.node
  if (state.stage !== 'open' || isSharedNode(db, id) || sharedRoomOf(db, id) !== null || !holdsBlock(db, id)) return false
  return state.owner === person || !isStub(db, id)
}
