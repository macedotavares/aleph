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
    const ours = BASE.replace(drawer('e2'), `${drawer('e2')}**** typed in Aleph\n${drawer('mine')}`)
    const theirs = BASE.replace(drawer('e2'), `${drawer('e2')}**** appended by Claude\n`)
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

  it('puts Aleph’s insertion first when both insert at the same place, also when the file’s order leads', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'm', 'b', 'c'], ['c', 'a', 't', 'b'])).toEqual(['c', 'a', 'm', 't', 'b'])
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

describe('mergeOrg, the paths the cases above leave', () => {
  const small = (...blocks: string[]) => `* Root\n${drawer('root')}${blocks.join('')}`
  const block = (level: number, title: string, id: string, body = '') => `${'*'.repeat(level)} ${title}\n${drawer(id)}${body}`

  it('reads a line that begins with an asterisk but is no heading as text of the block above', () => {
    const base = small(block(2, 'Notes', 'notes', '*emphasised* and more\n'))
    const theirs = base.replace('*emphasised*', '*stressed*')
    expect(merge(base, base, theirs).text).toBe(theirs)
  })

  it('finds a heading’s id after its planning line, and takes a drawer left unclosed for one with no id', () => {
    const planned = small('** Task\nSCHEDULED: <2026-12-05 Sat>\n:PROPERTIES:\n:ID: task\n:END:\n')
    const ours = planned.replace('** Task', '** Task, Aleph’s')
    const theirs = planned.replace('** Task', '** Task, the file’s')
    // The id is the key, so both renames change the same block: a conflict, and the file's lines kept as a copy.
    const out = merge(planned, ours, theirs)
    expect(out.conflicts).toEqual(['task'])
    const open = small('** Open\n:PROPERTIES:\n:FOO: 1\n')
    const added = `${open}:BAR: 2\n`
    expect(merge(open, open, added).text).toBe(added)
  })

  it('stops a drawer at the next heading, so an id below it is no id of the heading above', () => {
    const base = small('** Open\n:PROPERTIES:\n', block(2, 'Other', 'other'))
    const ours = base.replace('** Open', '** Open in Aleph')
    const theirs = base.replace('** Open', '** Open in Emacs')
    // Neither heading has an id of its own, so a rename is a block gone and one new, never a conflict.
    const out = merge(base, ours, theirs)
    expect(out.conflicts).toEqual([])
    expect(out.text).toContain('Open in Aleph')
    expect(out.text).toContain('Open in Emacs')
    expect(out.text).toContain(drawer('other'))
  })

  it('keeps a placement line to a node in its list, apart from a reference to it', () => {
    const base = small(block(2, 'Target', 'target'), '** [[id:target][Target]]\n', '** [[ref:target][Target]]\n')
    // Aleph takes the reference line away and the file takes the placement line away: both are gone.
    const ours = base.replace('** [[ref:target][Target]]\n', '')
    const theirs = base.replace('** [[id:target][Target]]\n', '')
    const { text } = merge(base, ours, theirs)
    expect(text).not.toContain('[[ref:target]')
    expect(text).not.toContain('[[id:target]')
    expect(text).toContain(drawer('target'))
  })

  it('keeps two headings with the same words under one parent as two blocks', () => {
    const base = small('** twice\n', '** twice\nnote\n')
    const theirs = base.replace('note', 'note, edited')
    const out = merge(base, base, theirs)
    expect(out.text).toBe(theirs)
    expect(out.text.match(/\*\* twice/g)).toHaveLength(2)
  })

  it('takes a block Aleph deleted when the file left it alone, and keeps one both changed that has no id as Aleph’s', () => {
    const base = small(block(2, 'Keep', 'keep'), block(2, 'Drop', 'drop'), '** Plain\nfirst line\n')
    const ours = base.replace(block(2, 'Drop', 'drop'), '').replace('first line', 'Aleph’s line')
    const theirs = base.replace('first line', 'the file’s line')
    const out = merge(base, ours, theirs)
    expect(out.text).not.toContain('Drop')
    expect(out.text).toContain('Aleph’s line')
    expect(out.text).not.toContain('the file’s line')
    expect(out.conflicts).toEqual([])
  })

  it('keeps Aleph’s lines before the first heading when both sides changed them, with no copy', () => {
    const base = `#+title: One\n${small(block(2, 'Row', 'row'))}`
    const ours = base.replace('#+title: One', '#+title: Aleph’s')
    const theirs = base.replace('#+title: One', '#+title: The file’s')
    const out = merge(base, ours, theirs)
    expect(out.text).toBe(ours)
    expect(out.conflicts).toEqual([])
  })

  it('puts a block the file moved where Aleph left it, in the file’s order, when its new parent is gone', () => {
    // The file moves the second block under the first; Aleph deletes the first (and with it the list the move landed in).
    const base = small(block(2, 'First', 'first'), block(2, 'Second', 'second'), block(2, 'Third', 'third'))
    const theirs = base.replace(block(2, 'Second', 'second'), '').replace(block(2, 'First', 'first'), block(2, 'First', 'first') + block(3, 'Second', 'second'))
    const ours = base.replace(block(2, 'First', 'first'), '')
    const { text } = merge(base, ours, theirs)
    expect(text.match(/Second/g)).toHaveLength(1)
    expect(text.indexOf('Third')).toBeLessThan(text.indexOf('Second'))
    expect(text).not.toContain('** First')
  })

  // Before #2109 both went to the end of the file, outside the outline, where a load gives them no place.
  describe('two moves that would leave rows under one another and none under the root', () => {
    const [garden, seeds, tools] = [block(2, 'Garden', 'garden'), block(2, 'Seeds', 'seeds'), block(2, 'Tools', 'tools')]
    const under = (stars: number, title: string) => block(stars, title, title.toLowerCase())

    it('keeps both, Aleph’s move standing, whichever row each side moved', () => {
      const base = small(garden, seeds, tools)
      const gardenUnder = small(seeds, under(3, 'Garden'), tools)
      const seedsUnder = small(garden, under(3, 'Seeds'), tools)
      expect(merge(base, gardenUnder, seedsUnder).text).toBe(gardenUnder)
      expect(merge(base, seedsUnder, gardenUnder).text).toBe(seedsUnder)
    })

    it('keeps all three of a longer loop, with a row the file added between them', () => {
      const base = small(garden, seeds, tools)
      // Aleph: Garden under Seeds. The file: Seeds under Tools, and Tools under a new row under Garden.
      const ours = small(seeds, under(3, 'Garden'), tools)
      const theirs = small(garden, under(3, 'New'), under(4, 'Tools'), under(5, 'Seeds'))
      const { text } = merge(base, ours, theirs)
      expect(text).toBe(small(seeds, under(3, 'Garden'), under(4, 'New'), under(5, 'Tools')))
    })
  })

  it('ends the merged text with a newline when either side’s text does, and with none when neither does', () => {
    const base = small(block(2, 'Row', 'row'))
    const bare = base.replace(/\n$/, '')
    expect(merge(base, bare, bare).text.endsWith('\n')).toBe(false)
    expect(merge(base, bare, base).text.endsWith('\n')).toBe(true)
    expect(merge(base, base, bare).text.endsWith('\n')).toBe(true)
  })

  it('puts an insertion whose preceding keys are gone after the nearest one that stays', () => {
    expect(mergeSequence(['a', 'b', 'c'], ['a', 'c'], ['a', 'b', 'x', 'c'])).toEqual(['a', 'x', 'c'])
    expect(mergeSequence(['a', 'b', 'c', 'd'], ['a', 'd'], ['a', 'b', 'c', 'x', 'd'])).toEqual(['a', 'x', 'd'])
  })
})

describe('mergeOrg, a heading typed outside that Aleph named since the base (backlog #2085)', () => {
  // Typed in another app with no id; Aleph read it and gave it an id that no save has written yet.
  const small = (...blocks: string[]) => `* Root\n${drawer('root')}${blocks.join('')}`
  const named = (title: string, id: string, body = '') => `** ${title}\n${drawer(id)}${body}`
  const base = small('** Buy mil\n', '** Water the plants\n')
  const ours = small(named('Buy mil', 'given-1'), named('Water the plants', 'given-2'))

  it('keeps one row when the file renames it, at its place', () => {
    const out = merge(base, ours, small('** Buy milk\n', '** Water the plants\n'))
    expect(out.text).toBe(small('** Buy milk\n', named('Water the plants', 'given-2')))
    expect(out.conflicts).toEqual([])
  })

  it('keeps one row, with the id Aleph gave it, when the file adds a note or a child under it', () => {
    expect(merge(base, ours, small('** Buy mil\nThe oat one.\n', '** Water the plants\n')).text).toBe(
      small(named('Buy mil', 'given-1', 'The oat one.\n'), named('Water the plants', 'given-2')),
    )
    expect(merge(base, ours, small('** Buy mil\n*** Semi-skimmed\n', '** Water the plants\n')).text).toBe(
      small(named('Buy mil', 'given-1', '*** Semi-skimmed\n'), named('Water the plants', 'given-2')),
    )
  })

  it('pairs two headings of the same words in order', () => {
    const twins = small('** Buy mil\n', '** Buy mil\n')
    const out = merge(twins, small(named('Buy mil', 'given-1'), named('Buy mil', 'given-2')), small('** Buy mil\n', '** Buy milk\n'))
    expect(out.text).toBe(small(named('Buy mil', 'given-1'), '** Buy milk\n'))
  })

  it('keeps a row typed in Aleph with the same words as a new row', () => {
    const typed = small(named('Buy mil', 'given-1'), named('Buy mil', 'typed-in-aleph'), named('Water the plants', 'given-2'))
    expect(merge(base, typed, base).text).toBe(typed)
  })

  it('keeps Aleph’s lines and the file’s beside them as a copy when both changed its note', () => {
    const out = mergeOrg(
      base,
      ours.replace(drawer('given-1'), `${drawer('given-1')}Typed in Aleph.\n`),
      small('** Buy mil\nTyped in Emacs.\n', '** Water the plants\n'),
      {
        newId: () => 'copy-1',
        conflictNote: 'Changed outside Aleph at 14:03; Aleph’s edit kept above',
      },
    )
    expect(out.conflicts).toEqual(['given-1'])
    expect(out.text).toContain(`** Buy mil\n${drawer('given-1')}Typed in Aleph.\n** Buy mil\n${drawer('copy-1')}Typed in Emacs.\n*** Changed outside Aleph`)
  })
})

// Backlog #2080: a heading one side takes away (Aleph sending it to the Trash, an editor deleting it) while the other
// changes it, or adds or changes a row under it. The heading comes back whole, where it stood.
describe('mergeOrg, a heading one side took away while the other wrote under it (backlog #2080)', () => {
  const INBOX = `*** Inbox\n${drawer('inbox')}**** first entry\n${drawer('e1')}**** second entry\n${drawer('e2')}`

  it('brings back a heading Aleph deleted that the file added a row under, with every row it had, where it stood', () => {
    const ours = BASE.replace(INBOX, '')
    const theirs = BASE.replace(drawer('e2'), `${drawer('e2')}**** written in Emacs\n`)
    expect(merge(BASE, ours, theirs).text).toBe(theirs)
  })

  it('brings back a heading the file deleted that Aleph added a row under, with every row it had', () => {
    const ours = BASE.replace(drawer('e2'), `${drawer('e2')}**** typed in Aleph\n${drawer('mine')}`)
    const theirs = BASE.replace(INBOX, '')
    expect(merge(BASE, ours, theirs).text).toBe(ours)
  })

  it('brings back every heading above a row the file added two levels under a heading Aleph deleted, and their other rows', () => {
    const ours = BASE.replace(INBOX, '')
    const theirs = BASE.replace(drawer('e2'), `${drawer('e2')}***** under the second entry\n`)
    expect(merge(BASE, ours, theirs).text).toBe(theirs)
  })

  it('brings back a block Aleph deleted that the file changed, where it stood', () => {
    const ours = BASE.replace(`**** first entry\n${drawer('e1')}`, '')
    const theirs = BASE.replace('**** first entry\n', '**** first entry, retyped in Emacs\n')
    const { text } = merge(BASE, ours, theirs)
    expect(text).toContain(`*** Inbox\n${drawer('inbox')}**** first entry, retyped in Emacs\n${drawer('e1')}**** second entry`)
  })

  it('leaves a row the file moved under a heading Aleph deleted under the parent Aleph left it in', () => {
    const ours = BASE.replace(`**** what we said\n${drawer('said')}A note under it.\n`, '')
    const theirs = BASE.replace(`**** first entry\n${drawer('e1')}`, '').replace('A note under it.\n', `A note under it.\n***** first entry\n${drawer('e1')}`)
    const { text } = merge(BASE, ours, theirs)
    expect(text.slice(text.indexOf('*** Inbox'), text.indexOf('*** Meeting'))).toContain(`**** first entry\n${drawer('e1')}`)
    expect(text.match(/^\*+ first entry$/gm)).toHaveLength(1)
    expect(text).not.toContain('what we said')
  })

  // A garden with two beds, the first with rows at two depths, between two rows of its own level.
  const at = (level: number, title: string, body = '') => `${'*'.repeat(level)} ${title}\n${drawer(title.toLowerCase())}${body}`
  const small = (...blocks: string[]) => `* Root\n${drawer('root')}${blocks.join('')}`
  const NORTH = at(3, 'North') + at(4, 'Leeks') + at(4, 'Kale')
  const SOUTH = at(3, 'South') + at(4, 'Figs')
  const GARDEN = at(2, 'Garden') + NORTH + SOUTH
  const base = small(at(2, 'Before'), GARDEN, at(2, 'After'))
  const without = (text: string, ...blocks: string[]) => blocks.reduce((t, b) => t.replace(b, ''), text)
  /** The same merge with the sides swapped, which gives the same text when no list has insertions from both. */
  const bothWays = (one: string, other: string) => {
    const { text } = merge(base, one, other)
    expect(merge(base, other, one).text, 'the other way round').toBe(text)
    return text
  }

  it('brings back the rows under a heading whose own lines the other side changed, on either side', () => {
    const changed = base.replace(at(2, 'Garden'), at(2, 'Garden', 'Water it twice a week.\n'))
    expect(bothWays(without(base, GARDEN), changed)).toBe(changed)
  })

  it('brings back the topmost heading taken away, with its other branches, for a row changed at the bottom', () => {
    const changed = base.replace(at(4, 'Kale'), at(4, 'Kale', 'Sow in May.\n'))
    expect(bothWays(without(base, GARDEN), changed)).toBe(changed)
  })

  it('leaves out a row the side that wrote under the heading deleted', () => {
    const changed = without(base, at(4, 'Leeks'), SOUTH).replace(at(4, 'Kale'), at(4, 'Kale') + at(4, 'Chard'))
    expect(bothWays(without(base, GARDEN), changed)).toBe(changed)
  })

  it('leaves a row the side that took the heading away had moved out of it where that side has it, once', () => {
    const taken = without(base, GARDEN).replace(at(2, 'Before'), at(2, 'Before') + at(3, 'Leeks'))
    const changed = base.replace(at(4, 'Kale'), at(4, 'Kale') + at(4, 'Chard'))
    expect(bothWays(taken, changed)).toBe(
      small(at(2, 'Before'), at(3, 'Leeks'), at(2, 'Garden'), at(3, 'North'), at(4, 'Kale'), at(4, 'Chard'), SOUTH, at(2, 'After')),
    )
  })

  it('leaves a row moved under the heading where the side that took the heading away has it, also when the heading comes back', () => {
    const changed = without(base, at(2, 'After')).replace(at(4, 'Kale'), at(4, 'Kale') + at(4, 'After') + at(4, 'Chard'))
    expect(bothWays(without(base, GARDEN), changed)).toBe(base.replace(at(4, 'Kale'), at(4, 'Kale') + at(4, 'Chard')))
  })

  it('keeps a row deleted by itself gone, under a heading both sides keep, beside one that comes back', () => {
    const changed = base.replace(at(4, 'Figs'), at(4, 'Figs', 'Prune in winter.\n'))
    expect(bothWays(without(base, at(4, 'Leeks'), SOUTH), changed)).toBe(without(changed, at(4, 'Leeks')))
  })

  it('stands each row that comes back after the nearest row before it in the base, before the rows added there', () => {
    // Each side deletes a row the other changed, and Aleph adds one after North.
    const ours = without(base, at(4, 'Kale')).replace(at(4, 'Leeks'), at(4, 'Leeks', 'Kept by Aleph.\n') + at(4, 'Chard'))
    const theirs = without(base, at(4, 'Leeks')).replace(at(4, 'Kale'), at(4, 'Kale', 'Kept outside.\n'))
    expect(merge(base, ours, theirs).text).toBe(
      base.replace(at(4, 'Leeks') + at(4, 'Kale'), at(4, 'Leeks', 'Kept by Aleph.\n') + at(4, 'Kale', 'Kept outside.\n') + at(4, 'Chard')),
    )
  })

  it('keeps the file’s lines beside a row both changed, when the file moved it under a heading Aleph deleted', () => {
    const ours = without(base, GARDEN).replace(at(2, 'After'), at(2, 'After', 'Typed in Aleph.\n'))
    const theirs = without(base, at(2, 'After')).replace(at(4, 'Figs'), at(4, 'Figs') + at(4, 'After', 'Written outside.\n'))
    const out = mergeOrg(base, ours, theirs, { newId: () => 'copy-1', conflictNote: 'Changed outside' })
    expect(out.text).toBe(small(at(2, 'Before'), at(2, 'After', 'Typed in Aleph.\n'), `** After\n${drawer('copy-1')}Written outside.\n*** Changed outside\n`))
  })

  it('leaves a row each side moved under a heading the other deleted under the nearest heading above it that stays', () => {
    const ours = without(base, at(2, 'After'), SOUTH).replace(at(4, 'Kale'), at(4, 'Kale') + at(5, 'After'))
    const theirs = without(base, at(2, 'After'), NORTH).replace(at(4, 'Figs'), at(4, 'Figs') + at(5, 'After'))
    expect(merge(base, ours, theirs).text).toBe(small(at(2, 'Before'), at(2, 'Garden'), at(3, 'After')))
  })

  it('keeps two rows in the outline when the file moved one under a heading Aleph deleted, and the other under that one', () => {
    // Leeks stays under North, where Aleph has it, so North can't go under Leeks: it stays where Aleph has it too.
    const theirs = without(base, NORTH).replace(at(2, 'After'), at(2, 'After') + at(3, 'Leeks') + at(4, 'North') + at(5, 'Kale', 'Sow in May.\n'))
    expect(merge(base, without(base, at(2, 'After')), theirs).text).toBe(
      small(at(2, 'Before'), at(2, 'Garden'), SOUTH, at(3, 'North'), at(4, 'Kale', 'Sow in May.\n'), at(4, 'Leeks')),
    )
  })
})

describe('mergeOrg against the version an edit outside Aleph started from, or a base that holds no row (backlog #1855)', () => {
  const at = (level: number, title: string) => `${'*'.repeat(level)} ${title}\n${drawer(title.toLowerCase().replace(/ /gu, '-'))}`
  const GARDEN = at(2, 'Garden') + at(3, 'Beds') + at(4, 'Prune the roses')
  const base = `#+title: Aleph\n* Root\n${drawer('root')}${at(2, 'Before')}${GARDEN}${at(2, 'After')}`
  /** What a base holds when History lacks the version: the text's lines before its first heading. */
  const NO_ROW = '#+title: Aleph\n'
  // Aleph added "Order seeds" two levels under Garden; the editor deleted Garden on its older copy.
  const ours = base.replace(at(4, 'Prune the roses'), at(4, 'Prune the roses') + at(4, 'Order seeds'))
  const theirs = base.replace(GARDEN, '')

  it('brings back a heading the editor deleted two levels above a row Aleph added, whole, with the version as base', () => {
    expect(merge(base, ours, theirs).text).toBe(ours)
  })

  it('keeps the heading and both its rows with a base that holds no row', () => {
    expect(merge(NO_ROW, ours, theirs).text).toBe(ours)
  })

  it('removes no row of either side with a base that holds no row', () => {
    const aleph = BASE.replace(`**** second entry\n${drawer('e2')}`, '').replace(drawer('e1'), `${drawer('e1')}**** typed in Aleph\n${drawer('mine')}`)
    const file = BASE.replace(`**** what we said\n${drawer('said')}A note under it.\n`, '').replace('** Library', '*** written in Emacs\n** Library')
    const out = merge(NO_ROW, aleph, file)
    for (const row of ['**** first entry\n', '**** typed in Aleph\n', '**** second entry\n', '**** what we said\n', '*** written in Emacs\n'])
      expect(out.text).toContain(row)
    expect(out.conflicts).toEqual([])
  })

  it('keeps Aleph’s lines on a row whose text differs, with a base that holds no row, and the file’s beside them as one copy', () => {
    const file = BASE.replace('**** first entry\n', '**** first entry, retyped in Emacs\n')
    const out = merge(NO_ROW, BASE, file)
    expect(out.conflicts).toEqual(['e1'])
    expect(out.text.match(/^\*+ first entry$/gmu)).toHaveLength(1)
    expect(out.text.match(/^\*+ first entry, retyped in Emacs$/gmu)).toHaveLength(1)
    expect(out.text).toContain(`**** first entry\n${drawer('e1')}**** first entry, retyped in Emacs\n`)
  })
})
