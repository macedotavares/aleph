// A shared node's own files on this computer (docs/plans/shared-node.md,
// step 6, D31), in app data beside the workspace's index:
//
//   shared/<the node's block id>/doc.db        the node's document, a store of one bucket
//   shared/<the node's block id>/state.json    what was heard of its room, all of it public
//   shared/<the node's block id>/keys.sealed   its secrets, sealed by this computer's key store
//   shared/<the node's block id>/seed/         a node of many rows' first records and checkpoint, until they are sent (`seed-cut.ts`)
//   shared/<the node's block id>/checkpoint.snapshot   a later checkpoint of a node of many rows, from its cut to its answer (`checkpoint-job.ts`)
//   shared/joins.json                          the requests to join that wait for an answer
//   shared/outbox.json                         the leaves and removals signed for rooms this computer let go, until the relay answers each (`outbox.ts`)
//   shared/endings.json                        the notices of nodes no longer shared with this person, until they answer each (`ended-notices.ts`)
//
// `state.json` holds the room's control log as the relay numbered it, the
// numbers heard, the documents still to send, how far each of this computer's
// Loro peers was acknowledged, which device each peer belongs to, the
// invitations the owner made, without their secrets, and the invitations owed
// to the inboxes of the people the owner named. `keys.sealed` holds the
// content key of each epoch, each open invitation's secret and, on the
// owner's computers, the node's key: made on the computer that shared, and
// read by the owner's others from the owner wraps the relay keeps (D23). Nothing here is in the workspace's
// folder, so nothing here syncs (D31).
//
// Each file is written whole to a staged file and renamed into place, readable
// by the owner alone, as the identity's files are. A request to join names its
// room and not a block: the block's id is read from the room's first document
// once the owner answers, so the requests wait in a file of their own.

import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { JoinAnswerReason, JoinRequest, MemberRole, PublicKeyHex, RelayMarks, RoomControl } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { ensureFolder, writeStaged } from '../identity/store.js'

/**
 * The rows from which a node's whole-document work leaves the main process's
 * one go (docs/plans/shared-node.md, step 6): its build and its later
 * checkpoints run in the jobs process (`share.ts`, `checkpoint-away.ts`), and
 * a join's rows are made in slices on the write line (`join.ts`).
 */
export const BIG_NODE_ROWS = 500

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u

/** A control document with the numbers the relay gave it: its own, and the room's last record when it was stored. */
export interface HeardControl {
  n: number
  records: number
  control: RoomControl
}

/** An invitation the owner made (D32, D33). It and its secret, in `keys.sealed`, are kept for fourteen days from its making (`node-duties.ts`). */
export interface KeptInvitation {
  id: string
  made_at: string
  /** The person whose request it answered, once used. */
  used_by?: PublicKeyHex
  cancelled?: true
}

/** An invitation the owner's computer owes a person's inbox, or left there (`inbox-sender.ts`). */
export interface KeptInvite {
  person: PublicKeyHex
  /** The instance their inbox is on. */
  domain: string
  /** When the invitation their instance took was signed, which a delete of it names; absent until the instance has one. */
  left?: string
}

/** What `state.json` holds. */
export interface NodeState {
  v: 1
  /** The shared node's block id. */
  node: string
  /** The node's key: the room's name. */
  room: PublicKeyHex
  relay: string
  owner: PublicKeyHex
  role: MemberRole
  opened_at: string
  /** The relay took the room's first document. False on the owner's computer until it first reaches the relay. */
  opened: boolean
  /** The room's control log as heard, in the relay's order. */
  controls: HeardControl[]
  /** This computer's control documents the relay hasn't taken yet, in the order to send: the room's open first. */
  pending: RoomControl[]
  /** The last control document and the last record taken. */
  heard: { control: number; record: number }
  /** The marks the relay drew for those two (`RelayPlace`), by which it knows at a follow that it was put back to an older copy. Absent before any was heard. */
  marks?: RelayMarks
  /** Where the last record the relay acknowledged of this computer's own stands in the room. Absent before any was. */
  sent?: { n: number; mark: string | null }
  /**
   * There while the node mends, after its relay was put back to an older copy (`mend.ts`): the control documents held
   * before, how far the records heard since go for each Loro peer, and whether `own` was lowered to that.
   */
  mending?: { before: HeardControl[]; room: Record<string, number>; lowered?: true }
  /** This computer's Loro peers, each with the counter its operations were acknowledged up to (D7). */
  own: Record<string, number>
  /** The device each Loro peer belongs to: the device whose record first named it (D29). */
  peers: Record<string, PublicKeyHex>
  /** The person of each device whose record or checkpoint table named them, for History's names. Absent before any was heard. */
  persons?: Record<PublicKeyHex, PublicKeyHex>
  invitations: KeptInvitation[]
  /** The records and sealed bytes taken since the room's last checkpoint (D28). */
  since: { records: number; bytes: number }
  /** The first checkpoint, which carries the rows the node was shared with, was taken by the relay. */
  seeded: boolean
  /** The keys the relay holds an owner wrap for (D23): the owner's person key and the owner's computers. Absent before any was heard of. */
  keyed?: PublicKeyHex[]
  /**
   * Where the node stands on this computer. `sharing`: its keys and documents
   * are made and its rows' home is about to move. `joining`: the owner
   * answered, and the rows are still to be made in the index. `open`: the
   * index holds its rows. A start that finds `sharing` or `joining` reads the
   * index to tell which side of that write a stop fell on.
   */
  stage: 'sharing' | 'joining' | 'open'
  /** When this person opened the node's private link here, which brought it to this computer (`link-arrive.ts`): what the Join window lists until its rows are made. */
  by_link?: string
  /** The invitations this computer owes, or left, for the people its person named in the node. Absent before any was named here. */
  inbox?: KeptInvite[]
  /** How many joins by the link this computer had heard as it signed each audience that waits for the relay, by the audience's signature. */
  joins_heard?: Record<string, number>
  /** The epoch this computer started that still waits for its checkpoint under the new key (D27, `removal.ts`). */
  rekeyed?: number
  /** The room's last record as this computer came to owe the copy that the node's link shows in a browser (`reading.ts`). Absent while it owes none. */
  reading_owed?: number
}

/** The state of a node of someone else's that is about to arrive: nothing of its room is heard. `opened` is false while this person's own join waits in `pending` for the relay. */
export const joiningState = (of: Pick<NodeState, 'node' | 'room' | 'relay' | 'owner' | 'opened_at' | 'opened' | 'pending'>): NodeState => ({
  v: 1,
  role: 'view',
  controls: [],
  heard: { control: 0, record: 0 },
  own: {},
  peers: {},
  invitations: [],
  since: { records: 0, bytes: 0 },
  seeded: true,
  stage: 'joining',
  ...of,
})

/**
 * A request to join that waits for its owner's answer (D32). The request is what the relay was sent, and holds no
 * secret. One made with a private link is kept here only once the relay refused it, and has none.
 */
export interface KeptJoin {
  relay: string
  room: PublicKeyHex
  requested_at: string
  request?: JoinRequest
  /** The owner's answer, once it turned the request away, or `closed` from a relay that lets this person in by the link no more. */
  answer?: JoinAnswerReason | 'closed'
  /** The name on the owner's card that answer carried, or what the owner of a link is called. */
  inviter?: string
}

/** A node's secrets, as memory holds them. */
export interface NodeKeys {
  /** The node's key pair's seed, on the owner's computers alone (D23). */
  node: Uint8Array | null
  /** The content key of each epoch this computer was given. */
  epochs: Map<number, Uint8Array>
  /** Each open invitation's secret, by its id, as 64 hex characters. */
  invitations: Map<string, string>
}

/** The folder that holds every shared node's files, under the workspace's folder in app data. */
const sharedDir = (indexDir: string): string => join(indexDir, 'shared')

/** The folder of the shared node whose block is `nodeId`. Throws for an id that names no block, which would name a path. */
export function nodeDir(indexDir: string, nodeId: string): string {
  if (!UUID.test(nodeId)) throw new Error('A shared node is named by a block’s id.')
  return join(sharedDir(indexDir), nodeId)
}

/** The parsed JSON of a file, or null when there is none or it isn't JSON. */
function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown
  } catch {
    // why: no file reads as nothing kept, and a file that isn't JSON is treated the same; the parser's message is dropped.
    return null
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The shared nodes this computer keeps files for, by their block ids. */
export function keptNodes(indexDir: string): string[] {
  const dir = sharedDir(indexDir)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => UUID.test(name) && existsSync(join(dir, name, 'state.json')))
    .sort()
}

/** Whether `json` is a node's state as this version writes it. The file is this computer's own, in app data. */
function isNodeState(json: unknown): json is NodeState {
  return isObject(json) && json.v === 1 && typeof json.node === 'string' && typeof json.room === 'string' && Array.isArray(json.controls)
}

/** A node's state, or null when its folder holds none that reads. */
export function readNodeState(dir: string): NodeState | null {
  const json = readJson(join(dir, 'state.json'))
  return isNodeState(json) ? json : null
}

/** Whether this computer keeps the node `id` as one someone else shared with `person`. */
export function keptAsTheirs(indexDir: string, id: string, person: PublicKeyHex): boolean {
  if (!UUID.test(id)) return false
  const state = readNodeState(nodeDir(indexDir, id))
  return state !== null && state.owner !== person
}

export function writeNodeState(dir: string, state: NodeState): void {
  writeStaged(dir, 'state.json', `${JSON.stringify(state)}\n`)
}

/** A node's files removed: a share that didn't complete leaves nothing behind. */
/** What the release a node's link opens holds: the digest of its sealed bytes, and each block's own (`link-behind.ts`). */
interface Released {
  of: string
  blocks: Record<string, string>
}

/** The release this computer last made or read of the node, or null when its folder holds none that reads. */
export function readReleased(dir: string): Released | null {
  const json = readJson(join(dir, 'released.json'))
  return isObject(json) && typeof json.of === 'string' && isObject(json.blocks) ? { of: json.of, blocks: json.blocks as Record<string, string> } : null
}

export function writeReleased(dir: string, released: Released): void {
  writeStaged(dir, 'released.json', `${JSON.stringify(released)}\n`)
}

export function removeNodeFiles(dir: string): void {
  rmSync(dir, { recursive: true, force: true })
}

const hex = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('hex')

/**
 * A node's secrets sealed by this computer's key store and written to
 * `keys.sealed`. False when the store can't seal now, and nothing is written
 * then. The plain bytes are wiped once they are sealed.
 */
export async function writeNodeKeys(dir: string, actor: Actor, keys: NodeKeys): Promise<boolean> {
  const plain = Buffer.from(
    JSON.stringify({
      v: 1,
      node: keys.node === null ? null : hex(keys.node),
      epochs: Object.fromEntries([...keys.epochs].map(([epoch, key]) => [String(epoch), hex(key)])),
      invitations: Object.fromEntries(keys.invitations),
    }),
    'utf8',
  )
  try {
    const sealed = await actor.seal(new Uint8Array(plain.buffer, plain.byteOffset, plain.byteLength))
    if (sealed === null) return false
    writeStaged(dir, 'keys.sealed', `${JSON.stringify(sealed)}\n`)
    return true
  } finally {
    plain.fill(0)
  }
}

const SECRET_HEX = /^[0-9a-f]{64}$/u

function keysOf(json: unknown): NodeKeys | null {
  if (!isObject(json) || json.v !== 1 || !isObject(json.epochs) || !isObject(json.invitations)) return null
  const epochs = new Map<number, Uint8Array>()
  for (const [epoch, key] of Object.entries(json.epochs)) {
    if (typeof key === 'string' && SECRET_HEX.test(key)) epochs.set(Number(epoch), new Uint8Array(Buffer.from(key, 'hex')))
  }
  const invitations = new Map<string, string>()
  for (const [id, secret] of Object.entries(json.invitations)) if (typeof secret === 'string' && SECRET_HEX.test(secret)) invitations.set(id, secret)
  const node = typeof json.node === 'string' && SECRET_HEX.test(json.node) ? new Uint8Array(Buffer.from(json.node, 'hex')) : null
  return { node, epochs, invitations }
}

/** A node's secrets opened with this computer's key store; null when there is no file, or the store doesn't open it. */
export async function readNodeKeys(dir: string, actor: Actor): Promise<NodeKeys | null> {
  const sealed = readJson(join(dir, 'keys.sealed'))
  if (sealed === null) return null
  const plain = await actor.unseal(sealed)
  if (plain === null) return null
  try {
    return keysOf(jsonIn(plain))
  } finally {
    plain.fill(0)
  }
}

/** The JSON a run of bytes holds, or null. */
function jsonIn(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')) as unknown
  } catch {
    // why: bytes that are no JSON hold no keys; the parser's message could quote them, so it is dropped.
    return null
  }
}

/** The requests to join that wait for an answer. */
export function readJoins(indexDir: string): KeptJoin[] {
  const json = readJson(join(sharedDir(indexDir), 'joins.json'))
  if (!Array.isArray(json)) return []
  return json.filter(
    (entry): entry is KeptJoin =>
      isObject(entry) && typeof entry.room === 'string' && typeof entry.relay === 'string' && (isObject(entry.request) || entry.answer === 'closed'),
  )
}

export function writeJoins(indexDir: string, joins: readonly KeptJoin[]): void {
  writeStaged(sharedDir(indexDir), 'joins.json', `${JSON.stringify(joins)}\n`)
}

/** The path of a node's document. */
export const documentPath = (dir: string): string => join(dir, 'doc.db')

/** Makes a node's folder, the owner's alone. */
export function makeNodeDir(dir: string): void {
  ensureFolder(dir)
}
