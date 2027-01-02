// The browser's reader of a live node, held to the vectors, and its roster to every roster the app's is held to.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseLinkPart } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { checkLinkRead } from '../link-reading.js'
import type { SharedNodeVectors } from '../shared-node-vector-build.js'
import { makeLinkRead, openReading, type LiveAnswer } from './index.js'
import { rosterIn } from './read-log.js'
import { removedBy } from './signatures.js'

const vectors = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../shared/fixtures/shared-node-vectors.json'), 'utf8')) as SharedNodeVectors
const secretOf = (link: number): Uint8Array => parseLinkPart(vectors.links[link]?.part ?? '')?.secret ?? new Uint8Array(32)
const [first] = vectors.link_readings
if (first === undefined) throw new Error('the vectors hold no reading copy')
const live = first.kept.answer as LiveAnswer

describe('a room’s log in a browser', () => {
  it.each(vectors.rosters.map((vector) => [vector.name, vector] as const))('gives the roster the app reads, %s', async (_name, vector) => {
    expect(await rosterIn(vector.room, vector.controls, await removedBy(vector.removals))).toEqual(vector.expect)
  })

  it('takes no removal that its person didn’t sign', async () => {
    const [removal] = vectors.rosters.flatMap(({ removals }) => removals)
    if (removal === undefined) throw new Error('the vectors hold no removal')
    expect((await removedBy([removal])).size).toBe(1)
    const others = [null, 'removal', { ...removal, subject: live.issuer }, { ...removal, purpose: 'device' }]
    expect((await removedBy(others)).size).toBe(0)
  })
})

describe('the copy a page reads', () => {
  it.each(vectors.link_readings.map((vector) => [vector.name, vector] as const))('%s', async (_name, { kept, given, expect: verdict, card_name, blocks }) => {
    const check = await openReading({ ...kept, answer: kept.answer as LiveAnswer }, given, secretOf(0))
    expect(check.ok ? 'ok' : check.reason).toBe(verdict)
    if (!check.ok) return
    expect(check.reading.card?.profile.name ?? null).toBe(card_name)
    expect(check.reading.blocks.map(({ content }) => content)).toEqual(blocks)
  })

  it('opens with no other link, and is none of an answer that isn’t one', async () => {
    const kept = { ...first.kept, answer: live }
    expect(await openReading(kept, first.given, secretOf(1))).toEqual({ ok: false, reason: 'wrong-key' })
    for (const none of [null, [], {}, { controls: [], removals: [] }, { ...first.given, reading: undefined }])
      expect((await openReading(kept, none, secretOf(0))).ok).toBe(false)
  })
})

describe('the request to read', () => {
  const AT = Date.parse('2026-12-27T14:06:00Z')
  const known = { relay: live.relay, now: AT, linkOf: (room: string) => (room === live.issuer ? live.link.public : null) }

  it('that a browser signs passes the relay’s check, at its own relay and time', async () => {
    const request = await makeLinkRead(live, secretOf(0), AT)
    const said = (over: Partial<typeof known>, value: unknown = request): string => {
      const check = checkLinkRead(value, { ...known, ...over })
      return check.ok ? check.room : check.reason
    }
    expect(said({})).toBe(live.issuer)
    expect(said({ now: AT + 5 * 60_000 })).toBe(live.issuer)
    expect(said({ now: AT + 5 * 60_000 + 1000 })).toBe('wrong-time')
    expect(said({ now: AT - 5 * 60_000 - 1000 })).toBe('wrong-time')
    expect(said({ relay: 'wss://another.example/v1/relay' })).toBe('wrong-relay')
    // No such link holds: a room unknown here, one for named people, and one whose link only views read alike.
    expect(said({ linkOf: () => null })).toBe('no-link')
    expect(said({}, await makeLinkRead(live, secretOf(1), AT))).toBe('no-link')
    expect(said({}, { ...request, read: { ...request.read, asked_at: '2026-12-27T14:06:01Z' } })).toBe('no-link')
    for (const none of [null, {}, { read: request.read }, { ...request, sig: 'ab' }, { ...request, read: { ...request.read, room: 'x' } }])
      expect(said({}, none)).toBe('malformed')
  })
})
