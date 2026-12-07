// A base and the devices' logs read into a store (§8, `WorkspaceDocument.join`; backlog #1378, `rejoin.ts`): the
// base's buckets taken as they stand, then every log of the devices named imported over them.

import type { BucketStore } from './store.js'
import type { BaseManifest, DocumentFolder, LogFile } from './folder.js'
import { sameSeed } from './lineage.js'
import { askAway } from '../workspace-folder.js'
import type { Loro } from './loro.js'

/**
 * `base`'s packs, then each of `devices`' logs, read into `store`. The other
 * devices' logs (any but `folder.device`) are recorded as heard, each update
 * named to `hear` (whose peers it brings). Returns each bucket's frontiers as
 * the base held it, where a log changed it, the buckets the base held, and
 * the records the logs held.
 */
export function importBase(
  store: BucketStore,
  folder: DocumentFolder,
  base: BaseManifest,
  devices: readonly string[],
  hear: (device: string, bytes: Uint8Array) => void,
): { based: Map<number, Loro.OpId[]>; buckets: number; records: number } {
  let buckets = 0
  for (let pack = 0; pack < base.packs; pack++) buckets += importPack(store, folder.readPack(base, pack))
  // Each bucket's version as the base holds it, where a log changes it.
  const based = new Map<number, Loro.OpId[]>()
  let records = 0
  for (const device of devices) {
    for (const log of folder.logs(device)) records += importLog(store, folder, { device, log, based, hear, seed: base.seed })
    store.trim()
  }
  return { based, buckets, records }
}

/** One pack's records into the store: a bucket's snapshot, then what it held still waiting for an operation it builds on. The buckets it held. */
function importPack(store: BucketStore, records: ReturnType<DocumentFolder['readPack']>): number {
  const replaced = new Set<number>()
  store.transaction(() => {
    for (const [b, bytes] of records) {
      if (!replaced.has(b)) {
        store.replace(b, bytes)
        replaced.add(b)
      } else {
        store.doc(b).import(bytes)
        store.keepTaken(b, [bytes])
      }
    }
  })
  return replaced.size
}

/** One device's log of a day into the store, heard where it is another's; a log of another lineage than the base's is taken as nothing (#1391). The records it held. */
function importLog(
  store: BucketStore,
  folder: DocumentFolder,
  at: { device: string; log: LogFile; based: Map<number, Loro.OpId[]>; hear: (device: string, bytes: Uint8Array) => void; seed: string },
): number {
  const { device, log, based } = at
  // Kept online only (#1392): asked for, with no heard row, so the next take reads it once back.
  if (log.away !== undefined) {
    askAway(log.path, log.away)
    return 0
  }
  const other = device !== folder.device
  let got: ReturnType<DocumentFolder['readLogFrom']>
  try {
    got = folder.readLogFrom(log.path, 0)
  } catch (err) {
    // Not yet whole: the next take reads it.
    console.error(`[document] a log of ${device} could not be read as this computer joined:`, err)
    return 0
  }
  if (otherLineage(store, at, got, other)) return 0
  const byBucket = new Map<number, Uint8Array[]>()
  for (const [b, bytes] of got.records) {
    const list = byBucket.get(b)
    if (list === undefined) byBucket.set(b, [bytes])
    else list.push(bytes)
    if (other) at.hear(device, bytes)
  }
  store.transaction(() => {
    for (const [b, updates] of byBucket) {
      const doc = store.doc(b)
      if (!based.has(b)) based.set(b, doc.frontiers())
      doc.importBatch(updates)
      store.keepTaken(b, updates)
    }
  })
  if (other) store.setHeard(device, log.day, { size: log.size, mtime: log.mtime, offset: got.end, folded: got.folded ? 1 : 0 })
  return got.records.length
}

/** Whether a log is of another lineage than the base's (#1391): then heard with nothing taken, where it is another device's. */
function otherLineage(
  store: BucketStore,
  at: { device: string; log: LogFile; seed: string },
  got: { folded: boolean; seed: string | null },
  other: boolean,
): boolean {
  if (sameSeed(got.seed, at.seed)) return false
  if (other) store.setHeard(at.device, at.log.day, { size: at.log.size, mtime: at.log.mtime, offset: 0, folded: got.folded ? 1 : 0 })
  return true
}
