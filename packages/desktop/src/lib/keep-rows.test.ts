// A list fetched again keeps the objects of the rows that didn't change,
// so the memoized rows render nothing again (VZ1, stage 1).

import { describe, expect, it } from 'vitest'
import { present, type BlockReferences, type BlockWithPlacement, type ReferenceEntry } from '@aleph/shared'
import { keepUnchangedReferences, keepUnchangedRows, samePlaces } from './keep-rows.js'

function row(id: string, content: string, position = 'a0'): BlockWithPlacement {
  return {
    block: { id, content, type: null, kind: null, createdAt: 1, updatedAt: 1 },
    placement: { id: `p-${id}`, blockId: id, parentId: 'home', position, createdAt: 1 } as BlockWithPlacement['placement'],
    placementCount: 1,
    referenceCount: 1,
  }
}

describe('keepUnchangedRows', () => {
  it('keeps the object of a row that is as it was, and takes the one that changed', () => {
    const prev = [row('a', 'one'), row('b', 'two'), row('c', 'three')]
    const next = [row('a', 'one'), row('b', 'two, edited'), row('c', 'three')]
    const kept = keepUnchangedRows(prev, next)
    expect(kept).not.toBe(prev)
    expect(kept[0]).toBe(prev[0])
    expect(kept[1]).toBe(next[1])
    expect(kept[2]).toBe(prev[2])
  })

  it('returns the list it had when every row is as it was, in the same order', () => {
    const prev = [row('a', 'one'), row('b', 'two')]
    expect(keepUnchangedRows(prev, [row('a', 'one'), row('b', 'two')])).toBe(prev)
    // A new order is a new list, of the old objects.
    const swapped = keepUnchangedRows(prev, [row('b', 'two'), row('a', 'one')])
    expect(swapped).not.toBe(prev)
    expect(swapped[0]).toBe(prev[1])
  })

  it('takes a row whose place moved, and a row the list had not', () => {
    const prev = [row('a', 'one'), row('b', 'two')]
    const next = [row('a', 'one', 'a1'), row('b', 'two'), row('d', 'four')]
    const kept = keepUnchangedRows(prev, next)
    expect(kept[0]).toBe(next[0])
    expect(kept[1]).toBe(prev[1])
    expect(kept[2]).toBe(next[2])
    expect(keepUnchangedRows([], next)).toBe(next)
  })
})

const entry = (id: string, content: string): ReferenceEntry => ({ ...row(id, content), ancestors: [] })

function refs(mentionedIn: ReferenceEntry[], tagged: ReferenceEntry[] = []): BlockReferences {
  return {
    mentionedIn,
    mentionedInTotal: mentionedIn.length,
    clonedIn: [],
    clonedInTotal: 0,
    appearsAsProperty: [{ propertyName: 'company', propertyId: 'def', entries: tagged, total: tagged.length }],
    usedByTags: [],
    extendedBy: [],
    clippings: [],
    clipDocument: null,
    clippedFrom: [],
    otherClippings: [],
  }
}

describe('keepUnchangedReferences', () => {
  it('keeps every entry as it was, in every section, and the read itself when nothing changed', () => {
    const prev = refs([entry('a', 'one'), entry('b', 'two')], [entry('c', 'three')])
    expect(keepUnchangedReferences(prev, refs([entry('a', 'one'), entry('b', 'two')], [entry('c', 'three')]))).toBe(prev)
    const next = keepUnchangedReferences(prev, refs([entry('a', 'one'), entry('b', 'two, edited')], [entry('c', 'three')]))
    expect(next).not.toBe(prev)
    expect(next.mentionedIn[0]).toBe(prev.mentionedIn[0])
    expect(present(next.mentionedIn[1]).block.content).toBe('two, edited')
    expect(next.appearsAsProperty[0]).toBe(prev.appearsAsProperty[0])
    const field = keepUnchangedReferences(prev, refs([entry('a', 'one'), entry('b', 'two')], [entry('c', 'three'), entry('d', 'four')]))
    expect(field.mentionedIn).toBe(prev.mentionedIn)
    expect(present(field.appearsAsProperty[0]).entries[0]).toBe(present(prev.appearsAsProperty[0]).entries[0])
  })
})

describe('samePlaces', () => {
  it('reads two lists as the same rows at the same places, whatever else changed', () => {
    expect(samePlaces([row('a', 'one'), row('b', 'two')], [row('a', 'one, edited'), row('b', 'two')])).toBe(true)
    expect(samePlaces([row('a', 'one'), row('b', 'two')], [row('b', 'two'), row('a', 'one')])).toBe(false)
    expect(samePlaces([row('a', 'one')], [row('a', 'one', 'a1')])).toBe(false)
  })
})
