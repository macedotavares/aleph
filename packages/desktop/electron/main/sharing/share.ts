// Sharing a node (docs/plans/shared-node.md, D6, D8, D22 to D25): what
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
// Past `BIG_NODE_ROWS` rows step 3 is a large write (step 6 of the plan,
// `../services/write-line.ts`): the move runs in slices, then the write waits,
// its transaction open and the window shut behind its status line, while the
// jobs process builds the document and cuts its first records and checkpoint
// (`share-job.ts`), and commits once the job answered. Built here, 5,000 rows
// held the main process 1.8 s and 10,000 rows 3.1 to 5.4 s. The index shares
// the node only from that commit, which follows a document built whole: a
// cancel, a job that fails and a quit midway all roll the move back, and
// leave files the share or the next start removes.
//
// The node's key is kept in `keys.sealed` on the computer that shared. Once
// the relay holds the room, that computer sends the key wrapped for the
// owner's person key and for each of the owner's other computers
// (`sendOwnerWraps` in `node-send.ts`, D23), which is how those computers and
// a recovered identity come to invite and remove.

import { makeRoomOpen, newEpochKey, newSeed, publicKeyOf } from '@aleph/identity'
import { isLongWriteCancelled, type SharingFailure, type SignedProfile } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import type { SharedRoom } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { newPeer } from '../document/device.js'
import type { Actor } from '../identity/actor.js'
import { AppError, type Ctx, type WriteLinePort, type WriteSteps, type WriteWait } from '../services/context.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared, moveHomeToSharedSteps } from '../services/shared-home.js'
import type { JobResult, RunningJob, WorkspaceJobs } from '../workspace-jobs.js'
import { documentPath, makeNodeDir, removeNodeFiles, writeNodeKeys, writeNodeState, type NodeKeys, type NodeState } from './node-store.js'
import { keepBuilt } from './projection.js'
import { seedRowsOf, sharedBlockIds } from './rows.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'

const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`

/** What a share of `from` rows or more runs through. */
export interface BigShare {
  /** The jobs process's host. */
  jobs: WorkspaceJobs
  /** The workspace's index folder in app data, which the job opens. */
  indexDir: string
  /** The most bytes of operations one record carries to the node's relay. */
  most: number
  /** The rows it starts from: `BIG_NODE_ROWS`, fewer where a test asks. */
  from: number
}

export interface ShareInput {
  actor: Actor
  ctx: Ctx
  dir: string
  nodeId: string
  relay: string
  card: SignedProfile
  at: number
  asNoWindow: <T>(fn: () => T) => T
  /** Absent where there is no jobs process: every node is built here, in one go. */
  big?: BigShare
}

/** A share as its steps read it: the input, and the room the node's keys name, written to the index with the move (`shared_rooms`). */
interface Sharing extends ShareInput {
  room: SharedRoom
}

/** What a share made: the node's state and keys, its document built and closed, ready to go live. */
export interface Shared {
  state: NodeState
  keys: NodeKeys
}

/** Builds the document of the shared node `nodeId` from the index's rows, the owner's card with them, and records what the index holds. */
export function seedFromIndex(ctx: Ctx, document: SharedDocument, nodeId: string, card: SignedProfile): void {
  const rows = seedRowsOf(ctx.db, nodeId)
  document.seed(rows, card)
  keepBuilt(document, rows)
}

/** Why a share's write was refused: the index's reason, or that it was stopped. */
function refusalOf(error: unknown): SharingFailure {
  if (isLongWriteCancelled(error)) return 'cancelled'
  if (!(error instanceof AppError)) return 'failed'
  return error.kind === 'NotFound' ? 'not-found' : error.kind === 'InvalidInput' ? 'not-shareable' : 'failed'
}

/** Whether `nodeId` has `rows` rows under it or more, by any place: read no further than that many. */
function reaches(db: Database, nodeId: string, rows: number): boolean {
  const met = statement(
    db,
    `WITH RECURSIVE below(id) AS (SELECT ? UNION SELECT p.block_id FROM placements p JOIN below ON p.parent_id = below.id)
     SELECT count(*) FROM (SELECT id FROM below LIMIT ?)`,
    { pluck: true },
  ).get(nodeId, rows + 1) as number
  return met > rows
}

/** Step 3 in one go: the node's home moved and its document built, in one turn of the write line. */
async function moveAndBuild(input: Sharing, peer: bigint): Promise<void> {
  const { ctx, nodeId, card, asNoWindow, dir } = input
  const write = (): void => {
    const document = openSharedDocument(documentPath(dir), peer)
    try {
      asNoWindow(() => {
        asSharing(ctx.db, () => {
          ctx.db.transaction(() => {
            moveHomeToShared(ctx, nodeId, input.room)
            seedFromIndex(ctx, document, nodeId, card)
          })()
        })
      })
    } finally {
      document.close()
    }
  }
  if (ctx.line === undefined) write()
  else await ctx.line.turn(write)
}

/**
 * Step 3 as a large write: the move in slices, then the wait for the jobs
 * process, which builds the document from the blocks the move named. Its
 * count is the node's rows, known once the move ran, and told by the job.
 */
async function moveAndBuildAway(input: Sharing, peer: bigint, line: WriteLinePort, big: BigShare): Promise<void> {
  const { ctx, nodeId, card, asNoWindow } = input
  const job: { running: RunningJob | null; result: JobResult | null } = { running: null, result: null }
  const write: WriteSteps<void> = { kind: 'share', total: 0, steps: steps() }
  function* steps(): Generator<number | WriteWait, void, void> {
    yield* moveHomeToSharedSteps(ctx, nodeId, input.room)
    const blocks = sharedBlockIds(ctx.db, nodeId)
    write.total = blocks.length
    let tell: (done: number) => void = () => undefined
    const running = big.jobs.run({ kind: 'share', dir: big.indexDir, node: nodeId, blocks, peer: String(peer), card, most: big.most }, (progress) => {
      tell(progress.done ?? 0)
    })
    job.running = running
    yield {
      settled: running.done.then((result) => {
        job.result = result
      }),
      told: (count) => {
        tell = count
      },
    }
    if (job.result?.ok !== true) throw new Error('The node’s document could not be built.')
  }
  try {
    await line.long(ctx.db, write, (fn) => asNoWindow(() => asSharing(ctx.db, fn)))
  } finally {
    // A write rolled back while it waited leaves the job running: its process goes, and what it wrote with the node's folder.
    job.running?.stop()
  }
}

/** Shares the node `nodeId`: its keys, its room's first documents, its home and its document. Nothing is left behind when a step refuses. */
export async function shareNode(input: ShareInput): Promise<{ ok: true; shared: Shared } | { ok: false; reason: SharingFailure }> {
  const { actor, ctx, dir, nodeId, relay, at, big } = input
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
  // The rows are built as this Loro peer's operations: it is named as this computer's own before any of them is kept, so they are sent (D7).
  const peer = newPeer()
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
    own: { [String(peer)]: 0 },
    peers: { [String(peer)]: actor.device },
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
  writeNodeState(dir, state)
  try {
    const line = big !== undefined && reaches(ctx.db, nodeId, big.from) ? ctx.line : undefined
    // The room goes into the index with the move, so the workspace's document takes both at once (D11).
    const sharing: Sharing = { ...input, room: { room, relay, openedAt: state.opened_at, owner: actor.person, theirs: false, stay: 0 } }
    if (line !== undefined && big !== undefined) await moveAndBuildAway(sharing, peer, line, big)
    else await moveAndBuild(sharing, peer)
  } catch (error) {
    // why: the index refused the node, its write failed or it was stopped; the files made for it go, and the reason is the answer.
    removeNodeFiles(dir)
    return { ok: false, reason: refusalOf(error) }
  }
  state.stage = 'open'
  writeNodeState(dir, state)
  return { ok: true, shared: { state, keys } }
}
