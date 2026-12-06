// The three-way merges a computer that seeded apart makes as it joins the workspace's document again (backlog #1378):
// a key it changed since its seed takes its value, any other keeps the joined one.

import { describe, expect, it } from 'vitest'
import type { DocumentEntry } from '@aleph/shared'
import type { BlockRecord, SettingsRow } from './reader.js'
import { mergeList, mergeRecord, mergeRows } from './three-way.js'

const rec = (own: Record<string, string | number>, tags: string[] = [], fields: Record<string, unknown> = {}): BlockRecord => ({
  own,
  tags,
  fields: new Map(Object.entries(fields)) as BlockRecord['fields'],
})
const e = (b: string, more: Partial<DocumentEntry> = {}): DocumentEntry => ({ b, ...more })
const row = (key: string, v: number): SettingsRow => ({ key, value: { v } })

describe('mergeRecord', () => {
  const base = rec({ text: 'Seed', kind: 'plain', updated: 1 })

  it('takes theirs where mine is the seed, and mine where theirs is', () => {
    const changed = rec({ text: 'Changed', kind: 'plain', updated: 2 })
    expect(mergeRecord(base, base, changed)).toEqual({ value: changed })
    expect(mergeRecord(base, changed, base)).toEqual({ value: changed })
  })

  it('keeps a delete of mine, a block of mine, and an edit of mine that brings a block back', () => {
    const edited = rec({ text: 'Mine', kind: 'plain', updated: 2 })
    expect(mergeRecord(base, null, rec({ text: 'Theirs', kind: 'plain', updated: 3 }))).toEqual({ value: null })
    expect(mergeRecord(null, edited, rec({ text: 'Theirs' }))).toEqual({ value: edited })
    expect(mergeRecord(base, edited, null)).toEqual({ value: edited })
  })

  it('keeps both where each side changed other keys of one record', () => {
    const mine = rec({ text: 'Seed', kind: 'task', updated: 1 })
    const theirs = rec({ text: 'Theirs', kind: 'plain', updated: 3 })
    expect(mergeRecord(base, mine, theirs)).toEqual({ value: rec({ text: 'Theirs', kind: 'task', updated: 3 }) })
  })

  it('keeps mine where both changed one key that is no text', () => {
    const mine = rec({ text: 'Seed', kind: 'task', updated: 1 })
    const theirs = rec({ text: 'Seed', kind: 'code', updated: 1 })
    expect(mergeRecord(base, mine, theirs).value?.own['kind']).toBe('task')
  })

  it('keeps a key mine took away, and one theirs added', () => {
    const mine = rec({ text: 'Seed', updated: 1 })
    const theirs = rec({ text: 'Seed', kind: 'plain', updated: 1, note: 'Added there' })
    expect(mergeRecord(base, mine, theirs).value?.own).toEqual({ text: 'Seed', updated: 1, note: 'Added there' })
  })

  it('gives both texts where both changed the text, keeping theirs in the record', () => {
    const mine = rec({ text: 'Mine', kind: 'task', updated: 5 })
    const theirs = rec({ text: 'Theirs', kind: 'plain', updated: 3 })
    expect(mergeRecord(base, mine, theirs)).toEqual({ value: rec({ text: 'Theirs', kind: 'task', updated: 3 }), text: { mine: 'Mine', theirs: 'Theirs' } })
  })

  it('merges tags as sets: those mine took away go, those mine added come', () => {
    const b = rec({ text: 'A' }, ['t1', 't2'])
    const mine = rec({ text: 'A' }, ['t2', 't3'])
    const theirs = rec({ text: 'B' }, ['t1', 't2', 't4'])
    expect(mergeRecord(b, mine, theirs).value?.tags).toEqual(['t2', 't3', 't4'])
  })

  it('merges fields key by key', () => {
    const b = rec({ text: 'A' }, [], { f1: { v: 1 }, f2: { v: 2 } })
    const mine = rec({ text: 'A' }, [], { f1: { v: 10 }, f2: { v: 2 } })
    const theirs = rec({ text: 'B' }, [], { f1: { v: 1 }, f3: { v: 3 } })
    expect(Object.fromEntries(mergeRecord(b, mine, theirs).value?.fields ?? [])).toEqual({ f1: { v: 10 }, f3: { v: 3 } })
  })
})

describe('mergeList', () => {
  it('takes theirs where mine is the seed, and mine where theirs is', () => {
    const base = [e('a'), e('b')]
    const other = [e('b'), e('a')]
    expect(mergeList(base, base, other)).toEqual(other)
    expect(mergeList(base, other, base)).toEqual(other)
  })

  it('keeps both children where each side added one, mine after the entry it followed', () => {
    const base = [e('a'), e('b'), e('c')]
    const mine = [e('a'), e('b'), e('m', { from: 'x', t: 5, p: 'dev' }), e('c')]
    const theirs = [e('c'), e('a'), e('b'), e('t')]
    expect(mergeList(base, mine, theirs)).toEqual([e('c'), e('a'), e('b'), e('m', { from: 'x', t: 5, p: 'dev' }), e('t')])
  })

  it('puts a child of mine at the start when no entry before it stands', () => {
    const base = [e('a')]
    const mine = [e('m'), e('a')]
    const theirs = [e('a'), e('t')]
    expect(mergeList(base, mine, theirs)).toEqual([e('m'), e('a'), e('t')])
  })

  it('drops a child mine removed that theirs reordered', () => {
    const base = [e('a'), e('b'), e('c')]
    const mine = [e('a'), e('c')]
    const theirs = [e('c'), e('b'), e('a')]
    expect(mergeList(base, mine, theirs)).toEqual([e('c'), e('a')])
  })

  it('sets the reference mark mine changed', () => {
    const base = [e('a'), e('b')]
    const mine = [e('a', { r: 1 }), e('b')]
    const theirs = [e('b'), e('a'), e('t')]
    expect(mergeList(base, mine, theirs)).toEqual([e('b'), e('a', { r: 1 }), e('t')])
  })
})

describe('mergeRows', () => {
  it('keeps the rows added on each side, and mine where both changed one', () => {
    const base = [row('k1', 1), row('k2', 2)]
    const mine = [row('k1', 10), row('k2', 2), row('m', 5)]
    const theirs = [row('k1', 100), row('k2', 20), row('t', 6)]
    expect(mergeRows(base, mine, theirs)).toEqual([row('k1', 10), row('k2', 20), row('m', 5), row('t', 6)])
  })

  it('keeps a row mine removed out', () => {
    expect(mergeRows([row('k', 1)], [], [row('k', 1), row('t', 2)])).toEqual([row('t', 2)])
  })
})
