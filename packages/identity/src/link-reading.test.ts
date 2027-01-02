// A reading copy's envelope beside a record's: neither passes for the other.

import { linkReadingProblems, type PublicKeyHex, type Roster } from '@aleph/shared'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { canonicalJson, checkReading, checkRecord, packLinkReading, sealChange, sealReading } from './index.js'
import { ANA_OWNS, beaLaptop, blockBy, caiLaptop, member, NODE, ROOM, rosterWith } from './room-vector-parts.js'
import { keys } from './vector-parties.js'

const KEY = new Uint8Array(32).fill(4)
const BYTES = new Uint8Array([1, 2, 3])
const STAMP = '2026-12-27T14:05:00Z'
const roster: Roster = rosterWith(2, 5, ANA_OWNS, member(keys.bea, 'edit', 1, STAMP), member(keys.cai, 'view', 2, STAMP))
const known = { removals: [], roster }
const sealedBy = (author: PublicKeyHex, { seed, proof }: typeof beaLaptop, over: { epoch?: number; room?: string } = {}) =>
  sealReading({ room: ROOM, author, epoch: 2, bytes: BYTES, ...over }, KEY, seed, proof)
const verdict = ({ signed, sealed }: ReturnType<typeof sealedBy>, check: typeof checkReading | typeof checkRecord = checkReading): string => {
  const said = check(signed, sealed, known)
  return said.ok ? 'ok' : said.reason
}

describe('a reading copy', () => {
  it('passes from someone who may edit, under the room’s key', () => {
    expect(verdict(sealedBy(keys.bea, beaLaptop))).toBe('ok')
    expect(verdict(sealedBy(keys.cai, caiLaptop))).toBe('not-editor')
    expect(verdict(sealedBy(keys.bea, beaLaptop, { epoch: 1 }))).toBe('stale-epoch')
    expect(verdict(sealedBy(keys.bea, beaLaptop, { epoch: 3 }))).toBe('unknown-epoch')
    expect(verdict(sealedBy(keys.bea, beaLaptop, { room: keys.ana }))).toBe('wrong-room')
    expect(verdict({ ...sealedBy(keys.bea, beaLaptop), sealed: BYTES })).toBe('bad-digest')
  })

  it('is no record, and a record is no copy', () => {
    const record = sealChange({ room: ROOM, author: keys.bea, epoch: 2, kind: 'update', peer: '7', bytes: BYTES }, KEY, beaLaptop.seed, beaLaptop.proof)
    expect(verdict(sealedBy(keys.bea, beaLaptop), checkRecord)).toBe('malformed')
    expect(verdict(record)).toBe('malformed')
    expect(verdict(record, checkRecord)).toBe('ok')
  })

  it('is packed as the canonical JSON of its shape', async () => {
    const block = blockBy(keys.bea, NODE, 'Book shops')
    const text = gunzipSync(await packLinkReading({ made_at: STAMP }, [canonicalJson(block)])).toString('utf8')
    expect(text).toBe(canonicalJson({ v: 1, made_at: STAMP, blocks: [block] }))
    expect(linkReadingProblems(JSON.parse(text))).toEqual([])
    expect(linkReadingProblems({ v: 2, made_at: 'now', card: {}, blocks: [] }).map((problem) => problem.split(' ')[0])).toEqual(
      expect.arrayContaining(['v', 'made_at', 'card:', 'blocks']),
    )
  })
})
