import { describe, expect, it } from 'vitest'
import type { RemoteFailure, RemoteHead, RemoteReference, RemoteState } from '@aleph/shared'
import * as words from './remote-words.js'

// The words of other people's nodes (docs/plans/n5-remote-nodes.md, 4.8 and
// step 8): every state and every failure has its words, none holds a word the
// voice guide leaves out, the numbers are the limits', and a day is named as
// the Calendar names it.

const LIST: RemoteReference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
const NOW = new Date(2026, 11, 27, 15, 30).getTime()
const EARLIER = new Date(2026, 11, 24, 10, 0).getTime()
const ROW = { id: LIST.id, content: 'Reading list', note: null, task: null, tags: [], moreTags: 0, icon: null, rows: 12, fields: 1 }

const head = (state: RemoteState, more: Partial<RemoteHead> = {}): RemoteHead => ({
  reference: LIST,
  state,
  row: ROW,
  name: 'Reading list',
  author: { handle: 'ana', name: 'Ana Lima', domain: 'instance.test' },
  readAt: EARLIER,
  ...more,
})

const STATES: Record<RemoteState, true> = {
  reading: true,
  shown: true,
  unreachable: true,
  unpublished: true,
  withheld: true,
  left: true,
  unchecked: true,
  removed: true,
  newer: true,
  missing: true,
  'not-instance': true,
  'not-allowed': true,
  'too-large': true,
  'too-many-signers': true,
}

const FAILURES: Record<RemoteFailure, true> = {
  'not-an-address': true,
  unreachable: true,
  'not-instance': true,
  'no-name': true,
  missing: true,
  unpublished: true,
  withheld: true,
  left: true,
  unchecked: true,
  removed: true,
  newer: true,
  'too-large': true,
}

const states = Object.keys(STATES) as RemoteState[]
const failures = Object.keys(FAILURES) as RemoteFailure[]
const failed = (failure: RemoteFailure) => words.resolveFailure({ ok: false, failure, domain: 'instance.test', handle: 'ana' })

/** Every string the module can say: the constants, and each sentence's function on stand-in values. */
function everyString(): string[] {
  const out: string[] = []
  const take = (value: unknown): void => {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'object' && value !== null) Object.values(value).forEach(take)
  }
  take({ ...words })
  for (const state of states) {
    out.push(words.markTip(head(state, { since: '2026-12-24T10:00:00Z' }), NOW))
    out.push(words.stateLine(head(state, { since: '2026-12-24T10:00:00Z' }), NOW) ?? '')
    out.push(words.stateLine(head(state, { row: null, author: null }), NOW) ?? '')
  }
  out.push(
    ...failures.map(failed),
    words.readAgo(NOW - 30_000, NOW),
    words.readAgo(NOW - 3 * 60_000, NOW),
    words.readAgo(NOW - 2 * 3_600_000, NOW),
    words.readAgo(EARLIER, NOW),
    words.cutHint(5_000),
    words.moreTags(12),
    words.CHECKED.same(EARLIER, NOW),
    words.CHECKED.changed(head('shown'), NOW),
    words.typedRow('ana', 'instance.test'),
  )
  return out.filter((line) => line !== '')
}

describe('the words of a reference', () => {
  it('holds no code word, no straight quote and no doubled space', () => {
    const all = everyString()
    expect(all.length).toBeGreaterThan(60)
    for (const line of all) {
      expect(line).not.toMatch(/block|remote|fetch|cache|['"]|\s{2}/iu)
    }
  })

  it('has a line under the row for every state that draws no node, and none for the states that draw one', () => {
    const silent = states.filter((state) => words.stateLine(head(state), NOW) === null)
    expect(silent).toEqual(['reading', 'shown', 'not-allowed'])
  })

  it('has a toast for every failure, removed among them', () => {
    for (const failure of failures) expect(failed(failure)).toMatch(/^Couldn’t read that address as a node: .+\.$/u)
    expect(failed('removed')).toBe('Couldn’t read that address as a node: the computer that signed it was removed from its author’s devices.')
    expect(failed('no-name')).toBe('Couldn’t read that address as a node: instance.test has no author named ana.')
    expect(words.resolveFailure({ ok: false, failure: 'unreachable', domain: null, handle: null })).toBe(
      'Couldn’t read that address as a node: its instance didn’t answer.',
    )
  })

  it('says who wrote the node and when it was read', () => {
    expect(words.markTip(head('shown', { readAt: NOW - 3 * 60_000 }), NOW)).toBe('By Ana Lima (@ana@instance.test). Read 3 minutes ago.')
    expect(words.markTip(head('reading'), NOW)).toBe('Reading from instance.test…')
    expect(words.markTip(head('shown', { author: { handle: 'ana', name: 'Ana Lima', domain: 'other.test', movedFrom: 'instance.test' } }), NOW)).toBe(
      'By Ana Lima (@ana@other.test). Moved from instance.test.',
    )
    expect(words.markTip(head('shown', { author: { handle: null, name: null, domain: 'instance.test' }, readAt: NOW }), NOW)).toBe(
      'By aaaa aaaa aaaa aaaa. Read a moment ago.',
    )
  })

  it('names the day of a state as the Calendar does, and the time of a copy read today', () => {
    const since = new Date(2026, 11, 24, 12).toISOString()
    expect(words.stateLine(head('unpublished', { since, row: null }), NOW)).toBe('Ana Lima unpublished this node on Thursday, 24 December.')
    expect(words.stateLine(head('unpublished', { since }), NOW)).toBe(
      'Ana Lima stopped sharing this node on Thursday, 24 December. This copy no longer changes.',
    )
    expect(words.stateLine(head('left', { since, author: null, row: null }), NOW)).toBe('Its author left instance.test on Thursday, 24 December.')
    expect(words.stateLine(head('unreachable'), NOW)).toBe('instance.test didn’t answer. This is the copy read on Thursday, 24 December.')
    expect(words.stateLine(head('unreachable', { readAt: new Date(2026, 11, 27, 9, 5).getTime() }), NOW)).toBe(
      'instance.test didn’t answer. This is the copy read at 09:05.',
    )
    expect(words.stateLine(head('unreachable', { row: null }), NOW)).toBe(
      'instance.test didn’t answer, so this node can’t be read yet. Aleph tries again when you come back to this page.',
    )
    expect(words.CHECKED.same(EARLIER, NOW)).toBe('No changes since Thursday, 24 December')
    expect(words.CHECKED.changed(head('shown'), NOW)).toBe('Read Ana Lima’s changes')
  })

  it('takes its numbers from the limits, with thousands separated', () => {
    expect(words.OVER.answer).toBe('Aleph reads 1,000 nodes at a time. Open the link for the rest.')
    expect(words.OVER.kept).toBe('Aleph keeps 5,000 nodes of one published node. Open the link for the rest.')
    expect(words.OVER.depth).toBe('Aleph shows 50 levels of a published node. Open the link for the rest.')
    expect(words.cutHint(5_000)).toBe('Aleph shows the first 5,000 characters. Open the link for the rest.')
  })

  it('names the toolbar’s entries and the instances’ group as section 4.8 does', () => {
    expect(Object.values(words.MENU)).toEqual([
      'Open link',
      'Copy address',
      'Show node',
      'Hide node',
      'Check for changes',
      'Update name',
      'Read as a node',
      'Remove link',
    ])
    expect(words.INSTANCES.group).toBe('Instances')
    expect(words.INSTANCES.help).toMatch(/learns your IP address, which node you asked for and when\.$/u)
  })
})
