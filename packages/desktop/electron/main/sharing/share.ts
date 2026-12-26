// Sharing a node (docs/plans/shared-node-live.md, D6, D8, D22 to D25): what
// the owner's Aleph makes when a node is first shared, in an order a stop at
// any point leaves readable.
//
//   1. the node's key pair, whose public half names the room, and the first
//      content key (epoch 0), sealed into `keys.sealed`;
//   2. the room's open, signed by the node's key, and the content key wrapped
//      for the owner's person key and for this device, kept in `state.json`
//      as the documents still to send, with the stage `sharing`;
//   3. in one turn of the write line: the node's home moved to the Shared
//      node, which gives `shared_blocks` its rows, and the node's document
//      built from those rows as the index holds them at that moment;
//   4. the stage `open`, the node's row in the index, and the manifest.
//
// A stop before step 3's write leaves files and an index that doesn't share
// the node: the next start removes the files, and nothing was sent. A stop
// after it leaves an index that shares the node and a stage `sharing`: the
// next start builds the document if it is empty, and goes on from step 4.
//
// The node's key stays in `keys.sealed` on the computer that shared. The
// format has no document that carries it to the owner's other computers.

import { makeRoomOpen, newEpochKey, newSeed, publicKeyOf } from '@aleph/identity'
import type { SharingFailure, SignedProfile } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { AppError, type Ctx } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { documentPath, makeNodeDir, removeNodeFiles, writeNodeKeys, writeNodeState, type NodeKeys, type NodeState } from './node-store.js'
import { recordWritten } from './projection.js'
import { seedRowsOf } from './rows.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

export interface ShareInput {
  actor: Actor
  ctx: Ctx
  dir: string
  nodeId: string
  relay: string
  card: SignedProfile
  at: number
  asNoWindow: <T>(fn: () => T) => T
}

/** What a share made: the node's state, keys and document, ready to go live. */
export interface Shared {
  state: NodeState
  keys: NodeKeys
  document: SharedDocument
}

/** Builds the document of the shared node `nodeId` from the index's rows, the owner's card with them, and records what the index holds. */
export function seedFromIndex(ctx: Ctx, document: SharedDocument, nodeId: string, card: SignedProfile): void {
  const rows = seedRowsOf(ctx.db, nodeId)
  document.seed(rows, card)
  document.save()
  const texts = new Map<string, string>()
  for (const row of rows) if (row.content !== null) texts.set(row.id, row.content)
  recordWritten(document, texts)
}

/** Why the index refused the node: the reasons `moveHomeToShared` gives, as the service names them. */
function refusalOf(error: unknown): SharingFailure {
  if (!(error instanceof AppError)) return 'failed'
  return error.kind === 'NotFound' ? 'not-found' : error.kind === 'InvalidInput' ? 'not-shareable' : 'failed'
}

/** Step 3: the node's home moved and its document built, in one turn of the write line. */
async function moveAndBuild(input: ShareInput, document: SharedDocument): Promise<void> {
  const { ctx, nodeId, card, asNoWindow } = input
  const write = (): void => {
    asNoWindow(() => {
      asSharing(ctx.db, () => {
        ctx.db.transaction(() => {
          moveHomeToShared(ctx, nodeId)
          seedFromIndex(ctx, document, nodeId, card)
        })()
      })
    })
  }
  if (ctx.line === undefined) write()
  else await ctx.line.turn(write)
}

/** Shares the node `nodeId`: its keys, its room's first documents, its home and its document. Nothing is left behind when a step refuses. */
export async function shareNode(input: ShareInput): Promise<{ ok: true; shared: Shared } | { ok: false; reason: SharingFailure }> {
  const { actor, dir, nodeId, relay, at } = input
  const nodeSeed = newSeed()
  const room = publicKeyOf(nodeSeed)
  const epochKey = newEpochKey()
  const keys: NodeKeys = { node: nodeSeed, epochs: new Map([[0, epochKey]]), invitations: new Map() }
  const wrap = { room, epoch: 0, epochKey }
  const pending = [
    makeRoomOpen(nodeSeed, { owner: actor.person, node: nodeId, at }),
    await actor.wrap({ ...wrap, to: actor.person, kind: 'person' }),
    await actor.wrap({ ...wrap, to: actor.device, kind: 'device' }),
  ]
  const state: NodeState = {
    v: 1,
    node: nodeId,
    room,
    relay,
    owner: actor.person,
    role: 'edit',
    opened_at: stamp(at),
    opened: false,
    controls: [],
    pending,
    heard: { control: 0, record: 0 },
    own: {},
    peers: {},
    invitations: [],
    since: { records: 0, bytes: 0 },
    seeded: false,
    stage: 'sharing',
  }
  makeNodeDir(dir)
  if (!(await writeNodeKeys(dir, actor, keys))) {
    removeNodeFiles(dir)
    return { ok: false, reason: 'failed' }
  }
  const document = openSharedDocument(documentPath(dir))
  // The rows are built as this Loro peer's operations: it is named as this computer's own before any of them is kept, so they are sent (D7).
  state.own[document.peer] = 0
  state.peers[document.peer] = actor.device
  writeNodeState(dir, state)
  try {
    await moveAndBuild(input, document)
  } catch (error) {
    // why: the index refused the node, or its write failed; the files made for it go, and the reason is the answer.
    document.close()
    removeNodeFiles(dir)
    return { ok: false, reason: refusalOf(error) }
  }
  state.stage = 'open'
  writeNodeState(dir, state)
  return { ok: true, shared: { state, keys, document } }
}
