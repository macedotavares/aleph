import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DocumentRefusal, InboxRequestRefusal } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { buildInstanceVectors } from './instance-vector-build.js'
import { instanceVectorProblems, type InstanceVectors } from './instance-vector-check.js'

const FIXTURE = resolve(import.meta.dirname, '../../shared/fixtures/instance-vectors.json')

// The one run that writes the file. Every other run holds the committed file to the builder and the runner.
if (process.env['ALEPH_WRITE_FIXTURES'] === '1') writeFileSync(FIXTURE, `${JSON.stringify(buildInstanceVectors(), null, 2)}\n`)

const text = existsSync(FIXTURE) ? readFileSync(FIXTURE, 'utf8') : '{}'
const committed = JSON.parse(text) as InstanceVectors
const cases = (): InstanceVectors['claims'] => [...committed.tombstones, ...committed.claims, ...committed.releases]
const requests = (): InstanceVectors['inbox_reads'] => [...committed.inbox_reads, ...committed.inbox_deletes]

/** A copy of the committed file with `edit` made to it. */
function edited(edit: (copy: InstanceVectors) => void): InstanceVectors {
  const copy = structuredClone(committed)
  edit(copy)
  return copy
}

/** The first case of a group, which passes. */
function first<V>(group: V[]): V {
  const [found] = group
  if (found === undefined) throw new Error('The group holds no case.')
  return found
}

describe('the committed instance vectors', () => {
  it('are what the builder makes', () => {
    expect(committed).toEqual(buildInstanceVectors())
  })

  it('hold against this code', () => {
    expect(instanceVectorProblems(committed)).toEqual([])
  })

  it('hold 9 tombstone, 11 claim and 6 release cases, each with a name of its own', () => {
    expect([committed.tombstones, committed.claims, committed.releases].map((group) => group.length)).toEqual([9, 11, 6])
    expect(new Set(cases().map((vector) => vector.name)).size).toBe(26)
  })

  it('hold 9 cases of a request to read an inbox and 8 of a request to delete, each with a name of its own', () => {
    expect([committed.inbox_reads, committed.inbox_deletes].map((group) => group.length)).toEqual([9, 8])
    expect(new Set([...cases(), ...requests()].map((vector) => vector.name)).size).toBe(43)
  })

  it('refuse a request about an inbox for every reason its check has, in both groups where both can', () => {
    const reasons: Record<InboxRequestRefusal, true> = {
      malformed: true,
      'unknown-version': true,
      'bad-statement': true,
      'wrong-device': true,
      'bad-signature': true,
      removed: true,
      'wrong-person': true,
    }
    expect([...new Set(requests().map((vector) => vector.expect))].sort()).toEqual([...Object.keys(reasons), 'ok'].sort())
    // A request to delete passes for two signers: the inbox's person and the invitation's sender.
    const passing = committed.inbox_deletes.filter((vector) => vector.expect === 'ok')
    expect(passing.map((vector) => vector.signer === vector.author)).toEqual([true, false])
  })

  it('refuse a document for every reason a check has', () => {
    // A record, so that a reason added to the type and to no case fails the typecheck or this test.
    const reasons: Record<DocumentRefusal, true> = {
      malformed: true,
      'unknown-version': true,
      'bad-statement': true,
      'wrong-device': true,
      'bad-signature': true,
      removed: true,
      'no-grant': true,
      'bad-grant': true,
      'wrong-author': true,
    }
    const expected = new Set(cases().map((vector) => vector.expect))
    expect([...expected].sort()).toEqual([...Object.keys(reasons), 'ok'].sort())
  })

  it('name no member a key, a secret or a token, and hold no party’s seed', () => {
    expect(text).not.toMatch(/"[^"]*(key|secret|token)[^"]*"\s*:/i)
    for (const { seed_text: seedText } of Object.values(committed.parties)) {
      expect(text).not.toContain(createHash('sha256').update(seedText, 'utf8').digest('hex'))
    }
    expect(Object.keys(committed.parties)).toHaveLength(8)
  })
})

describe('instanceVectorProblems', () => {
  // Each of the runner's checks, shown to fail: one change to the file, and the one problem it gives.
  it.each<[string, (copy: InstanceVectors) => void, RegExp]>([
    ['another verdict for case 1', (c) => (first(c.tombstones).expect = 'removed'), /^tombstones unpublish: expects "removed", and the check answers "ok"$/],
    ['other signing bytes of a tombstone', (c) => (first(c.tombstones).signing_hex = '00'), /^tombstones unpublish: signing_hex is /],
    ['other signing bytes of a claim', (c) => (first(c.claims).signing_hex = '00'), /^claims claim: signing_hex is /],
    ['no signing bytes on a release that passes', (c) => delete first(c.releases).signing_hex, /^releases release: signing_hex is undefined/],
    ['other canonical bytes', (c) => (first(c.claims).canonical_hex = '7b7d'), /^claims claim: canonical_hex is /],
    ['another signer', (c) => (first(c.releases).signer = c.parties['cai']?.public ?? ''), /^releases release: signer is /],
    ['a party’s public key', (c) => Object.assign(c.parties['ana'] ?? {}, { public: c.parties['bea']?.public }), /^parties ana: public is /],
    ['a group left empty', (c) => (c.releases = []), /^releases holds no case$/],
    ['another verdict for a request to read', (c) => (first(c.inbox_reads).expect = 'wrong-person'), /^inbox_reads read: expects "wrong-person", and/],
    ['another inbox for a request to delete', (c) => (first(c.inbox_deletes).author = c.parties['bea']?.public ?? ''), /^inbox_deletes delete: author is /],
    ['other signing bytes of a request to delete', (c) => (first(c.inbox_deletes).signing_hex = '00'), /^inbox_deletes delete: signing_hex is /],
    ['another version of the file', (c) => Object.assign(c, { v: 2 }), /^v is not 1$/],
  ])('gives one problem for %s', (_name, edit, sentence) => {
    expect(instanceVectorProblems(edited(edit))).toEqual([expect.stringMatching(sentence)])
  })

  it.each([null, 'vectors', [], {}])('gives problems for %j, and never an empty list', (value) => {
    expect(instanceVectorProblems(value).length).toBeGreaterThan(0)
  })
})
