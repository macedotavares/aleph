// The three-way merge by heading (LR1, docs/plans/live-reload.md): Aleph's
// unsaved edit and an edit made to the file outside Aleph in the same second
// both land.

import { describe, expect, it } from 'vitest'
import { mergeOrg, mergeSequence } from './merge.js'

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-19 Mon 09:00]\n${extra}:END:\n`

const BASE = `#+title: Aleph
* Root
${drawer('root')}** Home
${drawer('home')}*** Inbox
${drawer('inbox')}**** first entry
${drawer('e1')}**** second entry
${drawer('e2')}*** Meeting
${drawer('meeting')}**** [[ref:e1][first entry]]
**** what we said
${drawer('said')}A note under it.
*** Person  :pessoa:
${drawer('person', ':empresa: [[id:acme][Acme]]\n')}**** Acme
${drawer('acme', ':KIND: value\n')}** Library
${drawer('library')}`

let n = 0
const opts = () => ({ newId: () => `new-${++n}`, conflictNote: 'Changed outside Aleph at 14:03; Aleph’s edit kept above' })
const merge = (base: string, ours: string, theirs: string) => mergeOrg(base, ours, theirs, opts())

describe('mergeOrg', () => {
  it('gives back the text when nothing changed, line for line', () => {
    expect(merge(BASE, BASE, BASE).text).toBe(BASE)
  })

  it('takes a side that alone changed a block', () => {
    const ours = BASE.replace('**** first entry', '**** first entry, typed in Aleph')
    const theirs = BASE.replace('**** second entry', '**** second entry, written in Emacs')
    const out = merge(BASE, ours, theirs)
    expect(out.text).toBe(
      BASE.replace('**** first entry', '**** first entry, typed in Aleph').replace('**** second entry', '**** second entry, written in Emacs'),
    )
    expect(out.conflicts).toEqual([])
  })

  it('keeps a row added on each side under the same parent, Aleph’s first', () => {
    const ours = BASE.replace(`${drawer('e2')}`, `${drawer('e2')}**** typed in Aleph\n${drawer('mine')}`)
    const theirs = BASE.replace(`${drawer('e2')}`, `${drawer('e2')}**** appended by Claude\n`)
    const { text } = merge(BASE, ours, theirs)
    expect(text).toContain(`**** second entry\n${drawer('e2')}**** typed in Aleph\n${drawer('mine')}**** appended by Claude\n*** Meeting`)
  })

  it('takes a heading with no id from outside, with its children', () => {
    const theirs = BASE.replace('** Library', '*** Written in Emacs\n**** under it\n** Library')
    const { text } = merge(BASE, BASE, theirs)
    expect(text).toBe(theirs)
  })

  it('takes a deletion on one side when the other left the block alone', () => {
    const theirs = BASE.replace(`**** second entry\n${drawer('e2')}`, '')
    const ours = BASE.replace('*** Meeting', '*** Meeting today')
    const { text } = merge(BASE, ours, theirs)
    expect(text).not.toContain('second entry')
    expect(text).toContain('*** Meeting today')
  })

  it('keeps a block deleted on one side and changed on the other, as changed', () => {
    const theirs = BASE.replace(`**** second entry\n${drawer('e2')}`, '')
    const ours = BASE.replace('**** second entry', '**** second entry, edited')
    expect(merge(BASE, ours, theirs).text).toContain('**** second entry, edited')
  })

  it('keeps Aleph’s lines on a block both sides changed, and the file’s beside it as a copy', () => {
    const ours = BASE.replace('A note under it.', 'A note, typed in Aleph.')
    const theirs = BASE.replace('A note under it.', 'A note, written in Emacs.')
    const { text, conflicts } = mergeOrg(BASE, ours, theirs, { newId: () => 'copy-1', conflictNote: 'Changed outside Aleph at 14:03; Aleph’s edit kept above' })
    expect(conflicts).toEqual(['said'])
    expect(text).toContain(
      `**** what we said\n${drawer('said')}A note, typed in Aleph.\n` +
        `**** what we said\n${drawer('copy-1')}A note, written in Emacs.\n` +
        `***** Changed outside Aleph at 14:03; Aleph’s edit kept above\n*** Person`,
    )
  })

  it('moves a block moved on one side, at its new level', () => {
    // Claude files the second entry under the meeting.
    const theirs = BASE.replace(`**** second entry\n${drawer('e2')}`, '').replace('A note under it.\n', `A note under it.\n***** second entry\n${drawer('e2')}`)
    const ours = BASE.replace('**** first entry', '**** first entry, typed')
    const { text } = merge(BASE, ours, theirs)
    expect(text).toContain(`A note under it.\n***** second entry\n${drawer('e2')}*** Person`)
    expect(text.match(/second entry/g)).toHaveLength(1)
    expect(text).toContain('**** first entry, typed')
  })

  it('puts a block moved on both sides where Aleph put it', () => {
    // The file files it in the Library; Aleph moved it under the meeting.
    const theirs = `${BASE.replace(`**** second entry\n${drawer('e2')}`, '')}*** second entry\n${drawer('e2')}`
    const ours = BASE.replace(`**** second entry\n${drawer('e2')}`, '').replace('A note under it.\n', `A note under it.\n***** second entry\n${drawer('e2')}`)
    const { text } = merge(BASE, ours, theirs)
    expect(text.match(/second entry/g)).toHaveLength(1)
    expect(text).toContain(`A note under it.\n***** second entry\n`)
  })

  it('keeps placement lines and a value heading in their lists', () => {
    // Aleph relabels the clone line; the file gains a field value on Person.
    const ours = BASE.replace('**** [[ref:e1][first entry]]', '**** [[ref:e1][first entry, renamed]]')
    const theirs = BASE.replace(':empresa: [[id:acme][Acme]]\n', ':empresa: [[id:acme][Acme]]\n:cidade: Lisboa\n')
    const { text } = merge(BASE, ours, theirs)
    expect(text).toContain('*** Meeting\n' + drawer('meeting') + '**** [[ref:e1][first entry, renamed]]\n**** what we said')
    expect(text).toContain(':cidade: Lisboa\n:END:\n**** Acme\n' + drawer('acme', ':KIND: value\n'))
  })

  it('takes a change to the text before the first heading', () => {
    const theirs = BASE.replace('#+title: Aleph', '#+title: Aleph\n#+startup: overview')
    expect(merge(BASE, BASE, theirs).text).toBe(theirs)
  })
})

describe('mergeSequence', () => {
  it('keeps both sides’ insertions and deletions', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'x', 'b', 'c'], ['a', 'b', 'y'])).toEqual(['a', 'x', 'b', 'y'])
  })

  it('takes a reorder made on one side', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'b', 'c', 'x'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b', 'x'])
  })

  it('puts Aleph’s insertion first when both insert at the same place', () => {
    expect(mergeSequence(['a', 'b'], ['a', 'mine', 'b'], ['a', 'theirs', 'b'])).toEqual(['a', 'mine', 'theirs', 'b'])
  })
})

// The sequence rules at their edges (O8 of the test audit): who leads, what each side's deletion does, where
// the other side's insertions go, and what two empty lists give.
describe('mergeSequence at its edges', () => {
  it('leads with Aleph’s order when both sides reordered', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['b', 'a', 'c'], ['c', 'b', 'a'])).toEqual(['b', 'a', 'c'])
  })

  it('leads with the file’s order when only the file reordered, Aleph’s insertion after its nearest key', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'm', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'm', 'b'])
  })

  it('takes the other side’s deletion, and keeps a key the leading side removed gone', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'c'])
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'c'], ['a', 'b', 'c'])).toEqual(['a', 'c'])
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'c'], ['a', 'c'])).toEqual(['a', 'c'])
  })

  it('puts the other side’s insertions after their nearest preceding key, and one that begins its list first', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'x', 'b', 'y', 'c'])).toEqual(['a', 'x', 'b', 'y', 'c'])
    expect(mergeSequence(['a', 'b'], ['a', 'b'], ['x', 'a', 'b'])).toEqual(['x', 'a', 'b'])
  })

  it('keeps both sides’ insertions into an empty list, Aleph’s first, and gives an empty list for none', () => {
    expect(mergeSequence([], ['mine'], ['theirs'])).toEqual(['mine', 'theirs'])
    expect(mergeSequence([], [], [])).toEqual([])
    expect(mergeSequence(['a'], [], [])).toEqual([])
  })

  it('ends the merged list with an insertion that ended the other side’s', () => {
    expect(mergeSequence(['a', 'b'], ['a', 'm', 'b'], ['a', 'b', 'z'])).toEqual(['a', 'm', 'b', 'z'])
  })
})

describe('mergeOrg at its edges', () => {
  it('takes lines both sides changed to the same lines, with no conflict', () => {
    const both = BASE.replace('A note under it.', 'A note both wrote.')
    const out = merge(BASE, both, both)
    expect(out.text).toBe(both)
    expect(out.conflicts).toEqual([])
  })

  it('keeps a block deleted on both sides gone', () => {
    const gone = BASE.replace(`**** second entry\n${drawer('e2')}`, '')
    const out = merge(BASE, gone, gone)
    expect(out.text).toBe(gone)
    expect(out.conflicts).toEqual([])
  })

  it('keeps a row new on each side, under different parents', () => {
    const ours = BASE.replace(drawer('e1'), `${drawer('e1')}***** typed under the first entry\n${drawer('mine')}`)
    const theirs = BASE.replace('A note under it.\n', 'A note under it.\n***** written under the note\n')
    const { text } = merge(BASE, ours, theirs)
    expect(text).toContain(`**** first entry\n${drawer('e1')}***** typed under the first entry\n${drawer('mine')}**** second entry`)
    expect(text).toContain('A note under it.\n***** written under the note\n*** Person')
  })

  it('takes a block moved on one side among its new siblings, after the sibling it followed and Aleph’s row at the same place', () => {
    // The file moves the first entry under the meeting, after the clone line, and Aleph adds a row there too.
    const theirs = BASE.replace(`**** first entry\n${drawer('e1')}`, '').replace(
      '**** [[ref:e1][first entry]]\n',
      `**** [[ref:e1][first entry]]\n**** first entry\n${drawer('e1')}`,
    )
    const ours = BASE.replace('**** what we said', '**** typed in Aleph\n' + drawer('mine') + '**** what we said')
    const { text } = merge(BASE, ours, theirs)
    expect(text.match(/\*\*\*\* first entry\n/g)).toHaveLength(1)
    const at = (needle: string) => text.indexOf(needle)
    // The clone line, then Aleph's row and the moved block at the same place (Aleph's first), then the note's row.
    expect(at('**** [[ref:e1][first entry]]')).toBeLessThan(at('**** typed in Aleph'))
    expect(at('**** typed in Aleph')).toBeLessThan(at('**** first entry\n'))
    expect(at('**** first entry\n')).toBeLessThan(at('**** what we said'))
  })
})
