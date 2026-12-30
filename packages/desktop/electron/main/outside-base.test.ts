// The base of an edit made outside Aleph (backlog #1855, docs/plans/outside-edit-merge.md): which files began on
// another version than the one the index records, and the texts a merge then takes as its base.

import { describe, expect, it } from 'vitest'
import { mergeBases, outsideMarksOf, staleBases } from './outside-base.js'
import type { OutsideMark } from './org-file-state.js'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
const D = 'd'.repeat(40)
const PATH = 'home.org'
const none = (): OutsideMark | undefined => undefined

describe('staleBases', () => {
  it('finds none when the mark names the version the index records', () => {
    expect(staleBases(new Map([[PATH, { base: A, valid: false }]]), new Map([[PATH, { blob: A }]]), none)).toEqual(new Map())
  })

  it('takes the version an older mark names', () => {
    expect(staleBases(new Map([[PATH, { base: A, valid: false }]]), new Map([[PATH, { blob: B }]]), none)).toEqual(new Map([[PATH, A]]))
  })

  it('takes the last outside save for a mark it came in with, once Aleph has written since', () => {
    const last = () => ({ mark: A, blob: C })
    expect(staleBases(new Map([[PATH, { base: A, valid: false }]]), new Map([[PATH, { blob: D }]]), last)).toEqual(new Map([[PATH, C]]))
  })

  it('finds none for that mark when Aleph wrote nothing since the last outside save', () => {
    const last = () => ({ mark: A, blob: C })
    expect(staleBases(new Map([[PATH, { base: A, valid: false }]]), new Map([[PATH, { blob: C }]]), last)).toEqual(new Map())
  })

  it('finds none for a file the index records no write of, a mark that names its text, or no mark', () => {
    expect(staleBases(new Map([[PATH, { base: A, valid: false }]]), new Map(), none)).toEqual(new Map())
    expect(staleBases(new Map([[PATH, { base: A, valid: true }]]), new Map([[PATH, { blob: B }]]), none)).toEqual(new Map())
    expect(staleBases(new Map([[PATH, { base: null, valid: false }]]), new Map([[PATH, { blob: B }]]), none)).toEqual(new Map())
  })
})

describe('mergeBases', () => {
  const held = new Map([
    [PATH, '#+title: Films\n* Root\n** Seen\n'],
    ['library/2026-10.org', '* Library\n'],
  ])
  const ours = new Map([[PATH, '#+title: Films\n* Root\n** Seen\n** To see\n']])

  it('takes the version History holds for a stale file, and Aleph’s last write for the rest', () => {
    const out = mergeBases(held, ours, new Map([[PATH, A]]), (blob) => (blob === A ? '#+title: Films\n* Root\n' : null))
    expect(out.texts).toEqual(new Map([...held, [PATH, '#+title: Films\n* Root\n']]))
    expect(out.missing).toEqual([])
  })

  it('takes the lines before the first heading of Aleph’s text for one History lacks, and names it', () => {
    const out = mergeBases(held, ours, new Map([[PATH, A]]), () => null)
    expect(out.texts.get(PATH)).toBe('#+title: Films\n')
    expect(out.texts.get('library/2026-10.org')).toBe('* Library\n')
    expect(out.missing).toEqual([PATH])
  })
})

describe('outsideMarksOf', () => {
  it('keeps the mark of each file whose mark no longer names its text', () => {
    const files: Array<[string, { mark: { base: string | null; valid: boolean }; blob: string } | null]> = [
      [PATH, { mark: { base: A, valid: false }, blob: C }],
      ['valid.org', { mark: { base: B, valid: true }, blob: B }],
      ['bare.org', { mark: { base: null, valid: false }, blob: D }],
      ['gone.org', null],
    ]
    expect(outsideMarksOf(files)).toEqual(new Map([[PATH, { mark: A, blob: C }]]))
  })
})
