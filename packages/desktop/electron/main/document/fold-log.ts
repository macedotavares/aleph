// A past day's log folded (EA13a, `WorkspaceDocument.foldPastDays`): one update a bucket, moved out of `document.ts`.

import type { DocumentRecord } from './folder.js'
import { loro, type Loro } from './loro.js'
import type { BucketStore } from './store.js'

/** A day's records, one update a bucket: the range of each peer's operations the day's updates hold, from the bucket. */
export function foldRecords(store: BucketStore, records: readonly DocumentRecord[]): DocumentRecord[] {
  const spans = new Map<number, Map<string, [number, number]>>()
  for (const [b, bytes] of records) {
    const meta = loro.decodeImportBlobMeta(bytes, false)
    const start = meta.partialStartVersionVector.toJSON()
    const end = meta.partialEndVersionVector.toJSON()
    meta.partialStartVersionVector.free()
    meta.partialEndVersionVector.free()
    let byPeer = spans.get(b)
    if (byPeer === undefined) spans.set(b, (byPeer = new Map<string, [number, number]>()))
    for (const [peer, to] of end) {
      const from = start.get(peer) ?? 0
      const had = byPeer.get(peer)
      byPeer.set(peer, had === undefined ? [from, to] : [Math.min(had[0], from), Math.max(had[1], to)])
    }
  }
  const out: DocumentRecord[] = []
  for (const [b, byPeer] of spans) {
    const doc = store.doc(b)
    const ranges = [...byPeer].map(([peer, [from, to]]) => ({ id: { peer: peer as Loro.PeerID, counter: from }, len: to - from }))
    out.push([b, doc.export({ mode: 'updates-in-range', spans: ranges })])
  }
  store.trim()
  return out
}
