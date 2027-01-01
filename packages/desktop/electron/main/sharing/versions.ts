// A shared node's versions, read from its document (docs/plans/shared-node.md,
// SN5): Loro keeps every change with its peer and its time, a peer is a
// device's and a device a person's, so the document says who changed which
// rows and when. Nothing of a version is stored.
//
// One person's changes with less than five minutes between them are one
// version. People who type at the same time make one version between them,
// since neither's words were ever there without the other's.

import type { PublicKeyHex } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { offerSharedVersions, type SharedVersion, type SharedVersionsPort } from '../services/shared-versions.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import { labelsOf } from './projection.js'
import type { DocumentChange, DocumentPoint, SharedDocument } from './shared-document.js'
import type { NodeState } from './node-store.js'
import type { Actor } from '../identity/actor.js'

/** The pause that ends one person's version. */
const PAUSE_MS = 5 * 60_000
/** Someone who writes again this soon after another person's change was writing at the same time. */
const TOGETHER_MS = 30_000

/** A version as the changes make it: who by their keys, '' for a peer nobody here can name. */
export interface VersionRun {
  by: string[]
  at: number
  rows: Set<string>
  /** Where every peer's operations ended once it was made. */
  counters: Map<string, number>
}

/**
 * The versions `changes` make, oldest first. The first is what the node was
 * shared with: the changes of the peer that made it, until another's.
 */
export function versionRuns(changes: readonly DocumentChange[], authorOf: (peer: string) => string): VersionRun[] {
  const [first] = changes
  if (first === undefined) return []
  const counters = new Map<string, number>()
  const runs: VersionRun[] = [{ by: [authorOf(first.peer)], at: first.at, rows: new Set(), counters: new Map() }]
  let seeding = true
  for (const { peer, end, at, rows } of changes) {
    seeding &&= peer === first.peer && apart(at, first.at) < TOGETHER_MS
    counters.set(peer, end)
    const last = runs.at(-1)
    if (last === undefined) continue
    // The seed, and a change of no row's text (a card, who can open the node), belong to the version before.
    if (seeding || rows.length === 0) {
      last.counters = new Map(counters)
      continue
    }
    const author = authorOf(peer)
    const from = joins(runs, author, at)
    const joined = from === null ? [] : runs.splice(from)
    runs.push({
      by: [...new Set([...joined.flatMap((run) => run.by), author])],
      at: Math.max(at, ...joined.map((run) => run.at)),
      rows: new Set([...joined.flatMap((run) => [...run.rows]), ...rows]),
      counters: new Map(counters),
    })
  }
  return runs
}

/** How far two times are from each other: a change made offline comes after later ones, with its own earlier time. */
const apart = (a: number, b: number): number => Math.abs(a - b)

/** The version a change of `author`'s at `at` goes on from, as a place in `runs`, with every version after it; null for a version of its own. */
function joins(runs: readonly VersionRun[], author: string, at: number): number | null {
  const last = runs.at(-1)
  if (last === undefined || runs.length === 1) return null
  if (last.by.length === 1 && last.by[0] === author && apart(at, last.at) < PAUSE_MS) return runs.length - 1
  for (let i = runs.length - 1; i > 0; i--) {
    const run = runs[i]
    if (run === undefined || apart(at, run.at) >= TOGETHER_MS) return null
    if (run.by.includes(author)) return i
  }
  return null
}

const idOf = (point: DocumentPoint): string => `shared-${point.map(({ peer, counter }) => `${String(counter)}@${peer}`).join('+')}`

function pointIn(id: string): DocumentPoint {
  return id
    .slice('shared-'.length)
    .split('+')
    .map((part) => {
      const [counter = '', peer = ''] = part.split('@')
      return { counter: Number(counter), peer: peer as DocumentPoint[number]['peer'] }
    })
}

/** A node's document and state as this computer holds them, live or not, and who this computer acts for. */
export interface HeldNode {
  /** Only what says whose a peer is: this computer's peers, the devices behind the others, and who each device is. */
  state: Pick<NodeState, 'own' | 'peers' | 'persons'>
  document: SharedDocument
  actor: Pick<Actor, 'person' | 'devices'>
}

const heldOf = (node: LiveNode): HeldNode => ({ state: node.state, document: node.document, actor: node.host.actor })

/** The person each device is that wrote in the node: as its records named them, and where none did, as the cards do. */
function personOf({ state, document, actor }: HeldNode): (device: PublicKeyHex | undefined) => PublicKeyHex | undefined {
  const cards = new Map<PublicKeyHex, PublicKeyHex>(actor.devices.map((device) => [device, actor.person]))
  for (const [person, card] of document.members()) cards.set(card.signer.device, person)
  return (device) => (device === undefined ? undefined : (state.persons?.[device] ?? cards.get(device)))
}

/** Whether a Loro peer of the node's document is this person's: this computer's own, or one a device of theirs wrote with. */
function mineOf(held: HeldNode): (peer: string) => boolean {
  const person = personOf(held)
  const { state, document, actor } = held
  return (peer) => peer === document.peer || state.own[peer] !== undefined || person(state.peers[peer]) === actor.person
}

/** Whether this person wrote in a row of the node, on any computer of theirs (docs/plans/kept-copy.md, decision 6). */
export function wroteIn(held: HeldNode): boolean {
  const mine = mineOf(held)
  return held.document.changes().some((change) => change.rows.length > 0 && mine(change.peer))
}

/**
 * The people other than this one who changed one of `rows` of the node since
 * `since`, a version of a window's copy as Loro encodes one (D45): whose later
 * work an undo or a redo of a step on those rows would undo. Their keys in
 * order, '' for a peer nobody here can name. Empty for no node, where nobody
 * did, and for bytes that are no version of its document. It runs on the
 * node's line, so the window's updates sent before it are taken first.
 */
export async function laterBy(node: LiveNode | null, since: Uint8Array, rows: readonly string[]): Promise<PublicKeyHex[]> {
  if (node === null || rows.length === 0) return []
  let keys: PublicKeyHex[] = []
  await node.enqueue(() => {
    const { state, document } = node
    const person = personOf(heldOf(node))
    const mine = mineOf(heldOf(node))
    keys = [...new Set((document.othersSince(since, new Set(rows), mine) ?? []).map((peer) => person(state.peers[peer]) ?? ''))].sort()
  })
  return keys
}

/** The versions of `node`, newest first. */
function versionsOf(node: LiveNode, people: People): SharedVersion[] {
  const { document, state, host } = node
  const person = personOf(heldOf(node))
  const cards = document.members()
  const nameOf = (key: string): string | null => (key === host.actor.person ? null : (cards.get(key)?.profile.name ?? people.of(key).name ?? ''))
  return versionRuns(document.changes(), (peer) => person(state.peers[peer]) ?? '')
    .reverse()
    .map(({ by, at, rows, counters }) => ({ id: idOf(document.pointOf(counters)), at, by: by.map(nameOf), rows: [...rows] }))
}

/** Hands History the live shared nodes' versions, for the index `db` they are in: again when the index is opened again. */
export function offerVersions({ db, nodes, people }: { db: Database; nodes: ReadonlyMap<string, LiveNode>; people: People }): void {
  // What each version listed changed: one opened later is one of these, though the node has moved on since.
  const listed = new WeakMap<LiveNode, Map<string, readonly string[]>>()
  const textsAt = (node: LiveNode, version: string) => node.document.textsAt(pointIn(version), labelsOf(db))
  const port: SharedVersionsPort = {
    list(id) {
      const node = nodes.get(id)
      if (node === undefined) return null
      const versions = versionsOf(node, people)
      const known = listed.get(node) ?? new Map<string, readonly string[]>()
      for (const version of versions) known.set(version.id, version.rows)
      listed.set(node, known)
      return versions
    },
    at(id, version) {
      const node = nodes.get(id)
      const texts = node === undefined ? null : textsAt(node, version)
      return node === undefined || texts === null ? null : { texts, rows: listed.get(node)?.get(version) ?? [] }
    },
    async restore(id, version, rows) {
      const node = nodes.get(id)
      if (node === undefined) return null
      return node.run(async () => {
        const [past, labelOf] = [textsAt(node, version), labelsOf(db)]
        if (past === null) return null
        const restored = [...rows].flatMap((row) => {
          const [before, after] = [node.document.rowContent(row, labelOf), past.get(row)]
          return before === null || after === undefined || before === after ? [] : [{ id: row, before, after }]
        })
        await node.projection.rewrite(restored.map(({ id: row, after }) => ({ id: row, text: after, base: null })))
        return restored
      })
    },
    async rewrite(id, rows) {
      const node = nodes.get(id)
      if (node === undefined) return false
      return (
        (await node.run(async () => {
          await node.projection.rewrite(rows)
          return true
        })) ?? false
      )
    },
  }
  offerSharedVersions(db, port)
}
