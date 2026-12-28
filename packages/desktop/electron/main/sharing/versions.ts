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
import type { DocumentChange, DocumentPoint } from './shared-document.js'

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
    seeding &&= peer === first.peer && at - first.at < TOGETHER_MS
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
      at,
      rows: new Set([...joined.flatMap((run) => [...run.rows]), ...rows]),
      counters: new Map(counters),
    })
  }
  return runs
}

/** The version a change of `author`'s at `at` goes on from, as a place in `runs`, with every version after it; null for a version of its own. */
function joins(runs: readonly VersionRun[], author: string, at: number): number | null {
  const last = runs.at(-1)
  if (last === undefined || runs.length === 1) return null
  if (last.by.length === 1 && last.by[0] === author && at - last.at < PAUSE_MS) return runs.length - 1
  for (let i = runs.length - 1; i > 0; i--) {
    const run = runs[i]
    if (run === undefined || at - run.at >= TOGETHER_MS) return null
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

/** The person each device in the node's document is: this one's own, and each whose card is there. */
function personsOf(node: LiveNode): Map<PublicKeyHex, PublicKeyHex> {
  const { actor } = node.host
  const persons = new Map<PublicKeyHex, PublicKeyHex>([[actor.device, actor.person]])
  for (const device of actor.devices) persons.set(device, actor.person)
  for (const [person, card] of node.document.members()) persons.set(card.signer.device, person)
  return persons
}

/** Hands History the live shared nodes' versions, for the index `db` they are in: again when the index is opened again. */
export function offerVersions({ db, nodes, people }: { db: Database; nodes: ReadonlyMap<string, LiveNode>; people: People }): void {
  const port: SharedVersionsPort = {
    list(id) {
      const node = nodes.get(id)
      if (node === undefined) return null
      const { document, state, host } = node
      const persons = personsOf(node)
      const cards = document.members()
      const nameOf = (person: string): string | null => {
        if (person === host.actor.person) return null
        return cards.get(person)?.profile.name ?? people.of(person).name ?? ''
      }
      const runs = versionRuns(document.changes(), (peer) => persons.get(state.peers[peer] ?? '') ?? '')
      return runs
        .reverse()
        .map(({ by, at, rows, counters }): SharedVersion => ({ id: idOf(document.pointOf(counters)), at, by: by.map(nameOf), rows: [...rows] }))
    },
    textsAt(id, version) {
      return nodes.get(id)?.document.textsAt(pointIn(version), labelsOf(db)) ?? null
    },
  }
  offerSharedVersions(db, port)
}
