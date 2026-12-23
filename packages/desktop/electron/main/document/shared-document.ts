// A shared node's document on this computer (the multiplayer spike,
// docs/plans/multiplayer-spike.md D4 and D5): one Loro map `rows`, from a
// row's id to its text, each mention one PILL_CHAR carrying a `pill` mark that
// text typed beside it never joins. It is kept in a store of its own, one
// bucket, in app data, and it is the node's record once made: the seed is read
// from the index at the first open alone, so a later open finds the same room
// whatever the index holds by then.
//
// The seed is built the same way on every computer, with a fixed peer and the
// rows in id order, so two computers whose folders hold the same rows make the
// same bytes. The room carries a digest of them: two whose rows differ land in
// different rooms and never mix.

import { createHash } from 'node:crypto'
import { fromSharedText, PILL_CHAR, toSharedText, type SharedPill, type SharedRowText } from '@aleph/shared'
import { newPeer } from './device.js'
import { loro, release, type Loro } from './loro.js'
import { BucketStore } from './store.js'

/** The one bucket the store holds. */
const BUCKET = 0
/** The seed's peer: the same on every computer, so the seed's bytes are. */
const SEED_PEER = 1n
const ROWS = 'rows'

export interface SharedDocument {
  /** The relay's room: the node's id, a hyphen and 16 hex characters of the seed's digest. */
  readonly room: string
  /** The rows it holds, by id, in order. */
  rows(): string[]
  /** A row's text as the index stores it, or null for a row it doesn't hold. */
  rowContent(id: string): string | null
  /** Another copy's update, kept: the ids of the rows whose text it changed. */
  take(update: Uint8Array): string[]
  /** The whole document, for a window to start from. */
  snapshot(): Uint8Array
  /** Every operation it holds, as one update: what a copy sends after a failed send. */
  whole(): Uint8Array
  /** The last record of the relay this copy took, 0 before the first. */
  seq(): number
  setSeq(seq: number): void
  close(): void
}

/** The seed's bytes for `rows`: the same for the same rows in any order. */
export function seedBytes(rows: ReadonlyArray<{ id: string; content: string }>): Uint8Array {
  const doc = new loro.LoroDoc()
  try {
    doc.setPeerId(SEED_PEER)
    doc.configTextStyle({ pill: { expand: 'none' } })
    const map = doc.getMap(ROWS)
    for (const row of [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const shared = toSharedText(row.content)
      if (shared === null) continue
      const text = map.setContainer(row.id, new loro.LoroText())
      text.insert(0, shared.text)
      for (const pill of shared.pills) text.mark({ start: pill.at, end: pill.at + 1 }, 'pill', { id: pill.id, label: pill.label })
      release(text)
    }
    release(map)
    doc.commit()
    return doc.export({ mode: 'update' })
  } finally {
    doc.free()
  }
}

/** The room of a node whose seed is `seed`. */
export function roomOf(nodeId: string, seed: Uint8Array): string {
  return `${nodeId}-${createHash('sha256').update(seed).digest('hex').slice(0, 16)}`
}

/** A Loro text's delta read as a shared row: each PILL_CHAR under a `pill` mark a mention. */
function rowOfDelta(delta: ReadonlyArray<Loro.Delta<string>>): SharedRowText {
  let text = ''
  const pills: SharedPill[] = []
  for (const item of delta) {
    if (item.insert === undefined) continue
    const mark = item.attributes?.['pill'] as { id?: unknown; label?: unknown } | undefined
    if (mark !== undefined && typeof mark.id === 'string' && typeof mark.label === 'string') {
      for (let i = 0; i < item.insert.length; i++) {
        if (item.insert.charAt(i) === PILL_CHAR) pills.push({ at: text.length + i, id: mark.id, label: mark.label })
      }
    }
    text += item.insert
  }
  return { text, pills }
}

/**
 * The shared document of `nodeId`, kept at `path`. When the store is empty it
 * is seeded from `seedRows`, the node's rows as the index holds them; once
 * made, `seedRows` is not read.
 */
export function openSharedDocument(path: string, nodeId: string, seedRows: ReadonlyArray<{ id: string; content: string }>): SharedDocument {
  const store = new BucketStore(path, newPeer(), 1)
  if (store.stored().length === 0) {
    const seed = seedBytes(seedRows)
    store.transaction(() => {
      store.doc(BUCKET).import(seed)
      store.keepTaken(BUCKET, [seed])
      store.setMeta('room', roomOf(nodeId, seed))
    })
  }
  const room = store.meta('room')
  if (room === null) {
    store.close()
    throw new Error(`The shared document at ${path} holds rows and no room`)
  }
  const doc = () => store.doc(BUCKET)
  // The rows an import changed, read from its events, which Loro delivers as the import runs.
  const changed = new Set<string>()
  const unsubscribe = doc().subscribe((batch) => {
    for (const event of batch.events) {
      const [top, id] = event.path
      if (top === ROWS && typeof id === 'string') changed.add(id)
    }
  })
  const withRows = <T>(fn: (map: Loro.LoroMap) => T): T => {
    const map = doc().getMap(ROWS)
    try {
      return fn(map)
    } finally {
      release(map)
    }
  }
  return {
    room,
    rows: () => withRows((map) => (map.keys() as string[]).sort()),
    rowContent: (id) =>
      withRows((map) => {
        const text: unknown = map.get(id)
        if (!(text instanceof loro.LoroText)) {
          release(text)
          return null
        }
        try {
          return fromSharedText(rowOfDelta(text.toDelta()))
        } finally {
          release(text)
        }
      }),
    take: (update) => {
      changed.clear()
      doc().import(update)
      store.keepTaken(BUCKET, [update])
      const ids = [...changed].sort()
      changed.clear()
      return ids
    },
    snapshot: () => doc().export({ mode: 'snapshot' }),
    whole: () => doc().export({ mode: 'update' }),
    seq: () => Number(store.meta('relay-seq') ?? '0'),
    setSeq: (seq) => {
      store.setMeta('relay-seq', String(seq))
    },
    close: () => {
      unsubscribe()
      store.close()
    },
  }
}
