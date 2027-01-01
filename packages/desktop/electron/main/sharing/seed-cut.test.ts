// The rows a large node was shared with, cut for its relay (`./seed-cut.ts`,
// docs/plans/shared-node.md, step 6): the spans the jobs process leaves read
// back as records that rebuild the document, the first checkpoint is its
// snapshot only while the relay numbered those spans as the room's first
// records, and anything else falls back to the document.

import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { loro } from '../document/loro.js'
import { KeptSeed, writeSeedCut } from './seed-cut.js'
import { openSharedDocument, peersIn, type SeedRow, type SharedDocument } from './shared-document.js'
import { testActor } from './test-support.js'

const NODE = '019b5a10-0000-7000-8000-0000000e0000'
const rowId = (i: number): string => `019b5a10-0000-7000-8000-${String(i).padStart(12, '0')}`
const AT = Date.parse('2026-09-30T12:00:00Z')
const MOST = 4096

const roots: string[] = []
const open: SharedDocument[] = []

afterEach(() => {
  for (const document of open.splice(0)) document.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** A node of 120 rows built into a document, and its cut written beside it. */
function built(): { dir: string; document: SharedDocument; cut: { spans: number; bytes: number }; told: number[] } {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-seed-cut-'))
  roots.push(dir)
  const document = openSharedDocument(join(dir, 'doc.db'))
  open.push(document)
  const rows: SeedRow[] = [{ id: NODE, created: AT, updated: AT, kind: null, content: 'A plan', children: [] }]
  for (let i = 1; i < 120; i++) {
    present(rows[0]).children.push({ b: rowId(i) })
    rows.push({ id: rowId(i), created: AT, updated: AT, kind: null, content: `Row ${String(i)} with a *bold* word and a few more`, children: [] })
  }
  document.seed(rows, present(testActor(ana, anaDesktop, 'Ana Lima').card()))
  document.save()
  const told: number[] = []
  const cut = writeSeedCut(dir, document, MOST, (done) => void told.push(done))
  return { dir, document, cut, told }
}

/** Every span of the cut, read as the node that sends it reads them. */
function spansOf(seed: KeptSeed, peer: string): Array<{ bytes: Uint8Array; end: number }> {
  const spans: Array<{ bytes: Uint8Array; end: number }> = []
  for (let from = 0; ; ) {
    const span = seed.span(peer, from, MOST)
    if (span === null) return spans
    spans.push(span)
    from = span.end
  }
}

describe('the rows a node was shared with, cut for the relay', () => {
  it('reads back as records of one peer, each within a record’s bytes, that rebuild the document', () => {
    const { dir, document, cut, told } = built()
    const seed = new KeptSeed(dir)
    expect(seed.peer).toBe(document.peer)
    const spans = spansOf(seed, document.peer)
    expect(spans).toHaveLength(cut.spans)
    expect(spans.length).toBeGreaterThan(3)
    expect(spans.at(-1)?.end).toBe(document.counterOf(document.peer))
    expect(told.at(-1)).toBe(document.counterOf(document.peer))
    const copy = new loro.LoroDoc()
    for (const span of spans) {
      expect(span.bytes.length).toBeLessThanOrEqual(MOST)
      expect(peersIn(span.bytes)).toEqual([document.peer])
      copy.import(span.bytes)
    }
    expect(copy.toJSON()).toEqual(loro.LoroDoc.fromSnapshot(document.snapshot()).toJSON())
    copy.free()
    // No span for another peer, for a counter between two spans, or under a smaller limit: the document is asked.
    expect(seed.span('12345', 0, MOST)).toBeNull()
    expect(seed.span(document.peer, 1, MOST)).toBeNull()
    expect(seed.span(document.peer, 0, 64)).toBeNull()
  })

  it('gives the first checkpoint once the relay numbered the spans as the room’s first records, and what the records counted then', () => {
    const { dir, document, cut } = built()
    const seed = new KeptSeed(dir)
    const spans = spansOf(seed, document.peer)
    expect(seed.checkpoint(document)).toBeNull()
    spans.forEach((span, i) => {
      seed.acked(span.end, { n: i + 1, mark: null }, { records: i + 1, bytes: 100 * (i + 1) })
    })
    const first = present(seed.checkpoint(document))
    expect(first.covers).toBe(cut.spans)
    expect(first.since).toEqual({ records: cut.spans, bytes: 100 * cut.spans })
    expect(loro.LoroDoc.fromSnapshot(first.snapshot).toJSON()).toEqual(loro.LoroDoc.fromSnapshot(document.snapshot()).toJSON())
    // It is kept through a restart, and removed once written.
    expect(new KeptSeed(dir).checkpoint(document)?.covers).toBe(cut.spans)
    seed.remove()
    expect(existsSync(join(dir, 'seed'))).toBe(false)
    expect(seed.checkpoint(document)).toBeNull()
    expect(seed.peer).toBeNull()
    expect(new KeptSeed(dir).span(document.peer, 0, MOST)).toBeNull()
  })

  it('is removed when the relay numbered its last span any other way: the checkpoint is then cut from the document', () => {
    const { dir, document, cut } = built()
    const seed = new KeptSeed(dir)
    const spans = spansOf(seed, document.peer)
    // Another record took a number before the last span: the snapshot would not cover it.
    seed.acked(present(spans.at(-1)).end, { n: cut.spans + 1, mark: null }, { records: cut.spans + 1, bytes: 0 })
    expect(seed.checkpoint(document)).toBeNull()
    expect(existsSync(join(dir, 'seed'))).toBe(false)
  })

  it('gives no checkpoint for a document that doesn’t hold the cut’s operations', () => {
    const { dir, document, cut } = built()
    const seed = new KeptSeed(dir)
    for (const [i, span] of spansOf(seed, document.peer).entries()) seed.acked(span.end, { n: i + 1, mark: null }, { records: i + 1, bytes: 0 })
    const other = openSharedDocument(join(dir, 'other.db'))
    open.push(other)
    expect(seed.checkpoint(other)).toBeNull()
    expect(seed.checkpoint(document)?.covers).toBe(cut.spans)
    new KeptSeed(dir).remove()
    expect(new KeptSeed(dir).peer).toBeNull()
  })
})
