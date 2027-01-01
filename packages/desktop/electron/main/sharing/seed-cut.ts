// The rows a large node was shared with, cut for its relay
// (docs/plans/shared-node.md, step 6, D6, D7, D28): what the jobs process
// leaves beside the document it built (`share-job.ts`), so the main process
// sends the node's first records and writes its first checkpoint without
// reading them out of the document. An export of 10,000 rows' operations
// held the main process 180 to 360 ms, each cut to a record's size several
// times over, and their snapshot 210 to 500 ms.
//
//   shared/<the node's block id>/seed/<counter>.update   one span of the building peer's operations, as a record carries one
//   shared/<the node's block id>/seed/snapshot           the document as built, for the first checkpoint
//   shared/<the node's block id>/seed/cut.json           the spans, in order, written last: a cut without it is none
//
// The spans are sent before anything else of this computer's, so the relay
// numbers them from 1 and the checkpoint covers exactly them: whatever was
// typed since is in the records after it. A relay that numbered them any
// other way (a record of another member's between them, a span sent twice
// after a stop) gets a checkpoint cut from the document as it stands, as
// every later checkpoint is. The files go once the first checkpoint is
// written. They hold the node's text as the document beside them does, in
// app data alone.

import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { ensureFolder, writeStaged } from '../identity/store.js'
import type { OwnSpan, SharedDocument } from './shared-document.js'

const SEED_DIR = 'seed'
const CUT_FILE = 'cut.json'
const SNAPSHOT_FILE = 'snapshot'

/** How full of a record's bytes a span is aimed, from what the span before it took: the operations are not all of one size. */
const AIM = 0.85

/** What the relay's records counted when the last span was acknowledged, which the checkpoint takes off them. */
interface Since {
  records: number
  bytes: number
}

/** What `cut.json` holds. */
interface SeedCut {
  v: 1
  /** The Loro peer the rows were written as. */
  peer: string
  /** The counter that peer's operations end before. */
  end: number
  /** Each span, in order: the counter it starts at and the one it ends before. */
  spans: Array<{ from: number; end: number }>
  /** Once the relay acknowledged the last span as its record `n`, with every record before it a span of these: the number the checkpoint covers. */
  sent?: { n: number; mark: string | null; since: Since }
}

const spanFile = (from: number): string => `${String(from)}.update`

const isCut = (json: unknown): json is SeedCut => {
  const cut = json as Partial<SeedCut> | null
  return typeof cut === 'object' && cut !== null && cut.v === 1 && typeof cut.peer === 'string' && typeof cut.end === 'number' && Array.isArray(cut.spans)
}

/**
 * Cuts everything `document`'s own peer wrote into spans of `most` bytes at
 * most, and keeps them with the document's snapshot in the node's folder
 * `dir`. `each` hears how many of the operations are cut. How many spans, and
 * their bytes with the snapshot's.
 */
export function writeSeedCut(dir: string, document: SharedDocument, most: number, each: (done: number, of: number) => void): { spans: number; bytes: number } {
  const folder = join(dir, SEED_DIR)
  ensureFolder(folder)
  const peer = document.peer
  const end = document.counterOf(peer)
  const spans: SeedCut['spans'] = []
  let bytes = 0
  /** The bytes an operation took in the span before. */
  let perOperation = 0
  for (let from = 0; from < end; ) {
    const reach = perOperation === 0 ? end : Math.min(end, from + Math.max(1, Math.floor((most * AIM) / perOperation)))
    const span = present(document.ownSince(peer, from, most, reach))
    writeStaged(folder, spanFile(from), span.bytes)
    spans.push({ from, end: span.end })
    bytes += span.bytes.length
    perOperation = span.bytes.length / (span.end - from)
    from = span.end
    each(from, end)
  }
  const snapshot = document.snapshot()
  writeStaged(folder, SNAPSHOT_FILE, snapshot)
  writeStaged(folder, CUT_FILE, `${JSON.stringify({ v: 1, peer, end, spans } satisfies SeedCut)}\n`)
  return { spans: spans.length, bytes: bytes + snapshot.length }
}

/**
 * The cut seed as the node that sends it reads it: `cut.json` read at the
 * first ask, each span and the snapshot read when its turn comes, and
 * everything removed once the first checkpoint was written.
 */
export class KeptSeed {
  private cut: SeedCut | null | undefined

  constructor(private readonly dir: string) {}

  private file(name: string): Uint8Array | null {
    try {
      return new Uint8Array(readFileSync(join(this.dir, SEED_DIR, name)))
    } catch {
      // why: a file that is gone or can't be read is a cut this computer doesn't hold, and the document gives the same bytes.
      return null
    }
  }

  private held(): SeedCut | null {
    if (this.cut !== undefined) return this.cut
    const bytes = this.file(CUT_FILE)
    let json: unknown
    try {
      json = bytes === null ? null : (JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown)
    } catch {
      // why: a cut that isn't JSON is none; the file is this computer's own, in app data.
      json = null
    }
    this.cut = isCut(json) ? json : null
    return this.cut
  }

  /** The Loro peer whose operations are cut, sent before any other's; null with no cut. */
  get peer(): string | null {
    return this.held()?.peer ?? null
  }

  /** The cut span of `peer`'s operations that starts at `from`, when there is one of `most` bytes at most; null otherwise, and the document is asked. */
  span(peer: string, from: number, most: number): OwnSpan | null {
    const cut = this.held()
    const span = cut?.peer === peer ? cut.spans.find((one) => one.from === from) : undefined
    const bytes = span === undefined ? null : this.file(spanFile(from))
    return span === undefined || bytes === null || bytes.length > most ? null : { bytes, end: span.end }
  }

  /**
   * The relay acknowledged the cut span that ends before `end` as its record
   * `n`. For the last span: the number the checkpoint covers is kept when the
   * spans are the room's first records, and the cut removed when they are not.
   */
  acked(end: number, { n, mark }: { n: number; mark: string | null }, since: Since): void {
    const cut = this.held()
    if (cut?.end !== end) return
    if (n !== cut.spans.length) {
      this.remove()
      return
    }
    cut.sent = { n, mark, since: { ...since } }
    writeStaged(join(this.dir, SEED_DIR), CUT_FILE, `${JSON.stringify(cut)}\n`)
  }

  /**
   * The first checkpoint, when every span was acknowledged in order and
   * `document` holds the peer's operations: the snapshot as built, the record
   * it covers, and what the records counted then. Null otherwise, and the
   * checkpoint is cut from the document.
   */
  checkpoint(document: SharedDocument): { snapshot: Uint8Array; covers: number; mark: string | null; since: Since } | null {
    const cut = this.held()
    if (cut?.sent === undefined || document.counterOf(cut.peer) < cut.end) return null
    const snapshot = this.file(SNAPSHOT_FILE)
    return snapshot === null ? null : { snapshot, covers: cut.sent.n, mark: cut.sent.mark, since: cut.sent.since }
  }

  /** The cut removed: its checkpoint was written, or it can't be used. */
  remove(): void {
    this.cut = null
    rmSync(join(this.dir, SEED_DIR), { recursive: true, force: true })
  }
}
