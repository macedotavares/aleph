// A large take's import, in the jobs process (EA15b part 8c,
// docs/plans/ea15-the-budgets.md, Part 8; your answer of 2026-11-15: it
// lands in place, in small steps). The import is the take's heavy half —
// Loro replays each touched bucket and merges the logs' updates — and it
// runs here, in a process with a heap of its own, while the session parks
// its document work so one process writes `document.db` at a time.
//
// Everything lands in one transaction: the updates kept per bucket, the
// heard offsets advanced, and a record of what to apply (`TAKING_META`) —
// the names the import changed, the spans it brought, the devices behind
// each peer. The session then applies the record into the index in ticks,
// through its own connection, so its triggers hear every write; a stop
// anywhere leaves either nothing (before the transaction) or the record,
// which the next open applies. This also closes the window a one-pass take
// had between keeping an update and applying it.

import { join } from 'node:path'
import type { DocumentEntry, OpeningProgress } from '@aleph/shared'
import { nameChanges, noNames } from './applier.js'
import { missedRecords, missedTaken } from './base-look.js'
import { newPeer } from './device.js'
import { DocumentFolder, type DocumentRecord, type LogFile } from './folder.js'
import { sameSeed } from './lineage.js'
import { readUnheard, type UnheardRecords } from './log-read.js'
import { askAway } from '../workspace-folder.js'
import { loro, type Loro } from './loro.js'
import type { SettingsRow } from './reader.js'
import { BucketStore, DOCUMENT_DB, TAKING_META, type Heard } from './store.js'

/** What the import left to apply, as `TAKING_META` keeps it (JSON). */
export interface TakingRecord {
  /** The records, child lists and settings rows the import changed. */
  records: string[]
  lists: string[]
  settings: Array<[table: string, owners: string[]]>
  /** The blocks it put in a list, for the repairs a merge leaves. */
  inserted: string[]
  /** The spans each bucket imported, for the lost texts: by bucket, each peer's counter range. */
  imported: Array<[bucket: number, spans: Array<[peer: string, start: number, end: number]>]>
  /**
   * Each bucket the import changed, as it stood before: its frontiers
   * (EA15b part 7). What this device writes while the take lands is read
   * against the bucket as it stood then (`translator.ts`, `Beside`). Absent
   * in a record an earlier build wrote.
   */
  based?: Array<[bucket: number, frontiers: Array<[peer: string, counter: number]>]>
  /** The device whose log brought each peer's operations. */
  peers: Array<[peer: string, device: string]>
  /**
   * A computer that seeded apart joining the workspace's document again
   * (#1378, `rejoin.ts`): the base it joined, and the device that wrote it,
   * which the quiet line names; the old values of what the record names,
   * against which a write of yours during the landing is merged; and the
   * texts both sides changed, for `keepLost`.
   */
  rejoin?: {
    version: string
    by: string
    was: {
      records: Array<[id: string, record: { own: Record<string, unknown>; tags: string[]; fields: Record<string, unknown> } | null]>
      lists: Array<[parent: string, entries: DocumentEntry[]]>
      settings: Array<[table: string, owner: string, rows: SettingsRow[]]>
    }
    lost: Array<{ id: string; mine: string; mineAt: number; by: string; theirsAt: number }>
  }
}

export interface TakeImportJob {
  kind: 'take'
  /** The workspace's index folder in app data, where `document.db` lives. */
  dir: string
  /** The workspace folder, whose `.aleph/devices/` holds the logs. */
  folder: string
  /** This computer's device id, whose own log the import leaves alone. */
  deviceId: string
  /** The lists left waiting for a block an earlier import never brought: applied again with this one. */
  waiting: string[]
  /** A rejoin (#1378): the version of the base of an older lineage this computer joins again (`runRejoinImport`). */
  rejoin?: string
}

/** What the import found, for the session's landing. */
export interface TakeImported {
  /** False when the logs held nothing new: no record was written. */
  imported: boolean
  records: number
  bytes: number
}

/**
 * The others' logs that changed since a take last heard them, each read from
 * where that take stopped, or whole when it was folded since, or put back
 * shorter or with other bytes (#2101, `readUnheard`); with where the read
 * reached, for the take to keep as heard. Both takes read through here.
 */
export function* unheardLogs(folder: DocumentFolder, store: BucketStore): Generator<{ device: string; log: LogFile; records: DocumentRecord[]; heard: Heard }> {
  const mine = store.meta('seed')
  for (const device of folder.others()) {
    for (const log of folder.logs(device)) {
      const was = store.heard(device, log.day)
      if (was !== undefined && was.size === log.size && was.mtime === log.mtime) continue
      // Kept online only (#1392): asked for, and taken once back; a placeholder heard before is left alone.
      if (log.away !== undefined) {
        if (was === undefined || log.size > 0) askAway(log.path, log.away)
        continue
      }
      let got: UnheardRecords
      try {
        const head = folder.logHead(log.path)
        // Another lineage's log (#1391): heard with nothing taken, and read from its start once it changes.
        if (!sameSeed(head.seed, mine)) {
          yield { device, log, records: [], heard: { size: log.size, mtime: log.mtime, offset: 0, folded: head.folded ? 1 : 0 } }
          continue
        }
        got = readUnheard(folder, log.path, was)
      } catch (err) {
        // Gone between the listing and the read, or not yet whole: the next take.
        console.error(`[document] a log of ${device} could not be read:`, err)
        continue
      }
      yield { device, log, records: got.records, heard: { size: log.size, mtime: log.mtime, offset: got.end, folded: got.folded ? 1 : 0 } }
    }
  }
}

export function runTakeImport(job: TakeImportJob, progress: (p: OpeningProgress) => void): TakeImported {
  const store = new BucketStore(join(job.dir, DOCUMENT_DB), newPeer())
  try {
    const folder = new DocumentFolder(job.folder, job.deviceId)
    progress({ phase: 'read' })
    // The others' logs from where the last take stopped, as the one-pass
    // take reads them (`WorkspaceDocument.take`).
    const byBucket = new Map<number, Uint8Array[]>()
    const heard: Array<[device: string, log: LogFile, h: Heard]> = []
    const peers = new Map<string, string>()
    let records = 0
    let bytes = 0
    // And what a base holds that no log brought (#2244).
    const missed = missedRecords(folder, store)
    const bring = (device: string, updates: readonly DocumentRecord[]): void => {
      for (const [b, update] of updates) {
        const list = byBucket.get(b)
        if (list === undefined) byBucket.set(b, [update])
        else list.push(update)
        records++
        bytes += update.byteLength
        const meta = loro.decodeImportBlobMeta(update, false)
        for (const peer of meta.partialEndVersionVector.toJSON().keys()) peers.set(peer, device)
        meta.partialStartVersionVector.free()
        meta.partialEndVersionVector.free()
      }
    }
    for (const read of unheardLogs(folder, store)) {
      bring(read.device, read.records)
      heard.push([read.device, read.log, read.heard])
    }
    if (missed !== null) bring(missed.by, missed.records)
    if (byBucket.size === 0) {
      store.transaction(() => {
        for (const [device, log, h] of heard) store.setHeard(device, log.day, h)
        missedTaken(store, missed)
      })
      return { imported: false, records: 0, bytes: 0 }
    }
    progress({ phase: 'import' })
    // One transaction: the buckets, the heard offsets and the record land
    // together, or none of them do.
    const names = noNames()
    const imported: TakingRecord['imported'] = []
    const based: NonNullable<TakingRecord['based']> = []
    store.transaction(() => {
      for (const [b, updates] of byBucket) {
        const doc = store.doc(b)
        const before = doc.frontiers()
        const status = doc.importBatch(updates)
        const after = doc.frontiers()
        if (doc.cmpFrontiers(before, after) !== 0) {
          nameChanges(doc, before, after, names)
          based.push([b, before.map(f => [f.peer, f.counter] as [string, number])])
        }
        if (status.success.size > 0 || (status.pending?.size ?? 0) > 0) store.keepTaken(b, updates)
        const spans: Array<[string, number, number]> = []
        for (const [peer, span] of status.success) spans.push([peer, span.start, span.end])
        if (spans.length > 0) imported.push([b, spans])
        store.trim()
      }
      for (const parent of job.waiting) names.lists.add(parent)
      const record: TakingRecord = {
        records: [...names.records],
        lists: [...names.lists],
        settings: [...names.settings].map(([table, owners]) => [table, [...owners]] as [string, string[]]),
        inserted: [...names.inserted],
        imported,
        based,
        peers: [...peers],
      }
      store.setMeta(TAKING_META, JSON.stringify(record))
      for (const [device, log, h] of heard) store.setHeard(device, log.day, h)
      missedTaken(store, missed)
    })
    return { imported: true, records, bytes }
  } finally {
    store.close()
  }
}

/** The record's spans back as the lost texts read them (`Loro.CounterSpan` by peer, by bucket). */
export function importedSpans(record: TakingRecord): Map<number, Map<Loro.PeerID, Loro.CounterSpan>> {
  const out = new Map<number, Map<Loro.PeerID, Loro.CounterSpan>>()
  for (const [bucket, spans] of record.imported) {
    const byPeer = new Map<Loro.PeerID, Loro.CounterSpan>()
    for (const [peer, start, end] of spans) byPeer.set(peer as Loro.PeerID, { start, end })
    out.set(bucket, byPeer)
  }
  return out
}
