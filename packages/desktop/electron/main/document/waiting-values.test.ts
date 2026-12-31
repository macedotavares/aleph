// The pieces a value waiting for its node is made of (backlog #2128, docs/plans/value-waits-for-its-node.md): the mark
// a deleted record leaves, a waiting item kept in its place, a holder's record read with what waits, and the list the
// store keeps. Two computers: `devices-value-waits.test.ts`.

import { describe, expect, it } from 'vitest'
import { dayBlockId, type DocumentField } from '@aleph/shared'
import { deletedIn } from './doc-read.js'
import { loro, type Loro } from './loro.js'
import type { BlockRecord } from './reader.js'
import { waitingInPlace } from './waiting.js'
import { holdersAwaiting, noteWaitingValues, readWaitingValues, withWaitingValues } from './waiting-values.js'

const ROW = 'fd000000-0000-4000-a000-000000000001'

describe("deletedIn, a record deleted as against one never held (#1956's mark)", () => {
  const made = (doc: Loro.LoroDoc, id: string) => {
    doc.getMap('blocks').ensureMergeableMap(id).set('text', 'x')
    doc.commit()
  }
  const madeAndDeleted = (id: string) => {
    const doc = new loro.LoroDoc()
    made(doc, id)
    doc.getMap('blocks').delete(id)
    doc.commit()
    return doc
  }

  it('reads true for a record made, then deleted', () => {
    expect(deletedIn(madeAndDeleted(ROW), ROW)).toBe(true)
  })

  it('reads false for a record never written, and for one that is there', () => {
    const doc = new loro.LoroDoc()
    expect(deletedIn(doc, ROW)).toBe(false)
    made(doc, ROW)
    expect(deletedIn(doc, ROW)).toBe(false)
  })

  it('reads false for a day, which comes back with its first row', () => {
    const day = dayBlockId(2026, 9, 30)
    expect(deletedIn(madeAndDeleted(day), day)).toBe(false)
  })
})

describe('waitingInPlace, what waits kept where the document has it', () => {
  const kept = (cur: string[], target: string[]) =>
    waitingInPlace(
      cur,
      target,
      (x) => x,
      (x) => x.startsWith('w'),
    )

  it('puts each waiting item after the one it follows in the document, or first', () => {
    expect(kept(['w1', 'x', 'w2', 'y'], ['x', 'y', 'z'])).toEqual(['w1', 'x', 'w2', 'y', 'z'])
  })

  it('follows the nearest item the index still holds, past one it took out', () => {
    expect(kept(['x', 'gone', 'w1'], ['x', 'z'])).toEqual(['x', 'w1', 'z'])
  })

  it('leaves out an item gone from the index that waits for nothing', () => {
    expect(kept(['x', 'gone'], ['x'])).toEqual(['x'])
  })
})

describe('withWaitingValues, a holder read with the values that wait', () => {
  const record = (fields: Record<string, DocumentField>): BlockRecord => ({ own: { text: 'Film 1' }, tags: [], fields: new Map(Object.entries(fields)) })
  const none = () => false

  it('brings back a field whose only value waits at its place, the fields numbered again', () => {
    const doc = record({ F: { v: [{ ref: 'n' }], o: 0 }, G: { v: ['x'], o: 1 } })
    expect(withWaitingValues(record({ G: { v: ['x'], o: 0 } }), ['n'], () => doc, none)).toEqual(doc)
  })

  it('keeps a waiting value between the two it stands between', () => {
    const doc = record({ F: { v: [{ ref: 'a' }, { ref: 'n' }, { ref: 'b' }], o: 0 } })
    expect(withWaitingValues(record({ F: { v: [{ ref: 'a' }, { ref: 'b' }], o: 0 } }), ['n'], () => doc, none)).toEqual(doc)
  })

  it('brings back a value with its label', () => {
    const doc = record({ F: { v: [{ ref: 'n', label: '2026-11-26' }], o: 0 } })
    expect(withWaitingValues(record({}), ['n'], () => doc, none)).toEqual(doc)
  })

  it('leaves out a value whose block the index holds by now', () => {
    const index = record({})
    const doc = record({ F: { v: [{ ref: 'n' }], o: 0 } })
    expect(
      withWaitingValues(
        index,
        ['n'],
        () => doc,
        (id) => id === 'n',
      ),
    ).toBe(index)
  })

  it('gives null for a holder the index lacks, and the same record when none waits', () => {
    const doc = record({ F: { v: [{ ref: 'n' }], o: 0 } })
    expect(withWaitingValues(null, ['n'], () => doc, none)).toBeNull()
    const index = record({})
    expect(withWaitingValues(index, undefined, () => doc, none)).toBe(index)
  })
})

describe('the values that wait, as the store keeps them', () => {
  const fakeStore = () => {
    const kept = new Map<string, string>()
    const writes: Array<string | null> = []
    return {
      writes,
      meta: (key: string) => kept.get(key) ?? null,
      setMeta: (key: string, value: string | null) => {
        writes.push(value)
        if (value === null) kept.delete(key)
        else kept.set(key, value)
      },
    }
  }

  it('names the holders that wait for a block', () => {
    const waits = new Map([
      ['h1', ['n', 'm']],
      ['h2', ['m']],
    ])
    expect(holdersAwaiting(waits, new Set(['n']))).toEqual(['h1'])
    expect(holdersAwaiting(waits, new Set(['m']))).toEqual(['h1', 'h2'])
    expect(holdersAwaiting(waits, new Set(['other']))).toEqual([])
  })

  it('writes a value that waits once, and drops the holder once nothing of it waits', () => {
    const store = fakeStore()
    const late = new Map([['h', ['n']]])
    expect(noteWaitingValues(store, ['h'], late)).toEqual(late)
    expect(readWaitingValues(store)).toEqual(late)
    expect(store.writes).toHaveLength(1)
    noteWaitingValues(store, ['h'], late)
    noteWaitingValues(store, ['another'], new Map())
    expect(store.writes).toHaveLength(1)
    expect(noteWaitingValues(store, ['h'], new Map()).size).toBe(0)
    expect(store.writes.at(-1)).toBeNull()
    expect(readWaitingValues(store).size).toBe(0)
  })
})
