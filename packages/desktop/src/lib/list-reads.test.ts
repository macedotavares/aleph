// How each list on screen is read (`lib/list-reads.ts`): the options of every
// registration of a list, read together.

import { describe, expect, it } from 'vitest'
import { ListReads, readsOfList } from './list-reads.js'

describe('the options a list is read with', () => {
  it('reads a list whole where any registration asks it', () => {
    const reads = new ListReads()
    reads.register('a', {})
    reads.register('a', { whole: true })
    expect(reads.optsOf('a')).toEqual({ whole: true })
    expect(readsOfList('a', undefined, reads.optsOf('a'))).toEqual([{ parentId: 'a', at: { index: 0 }, count: Number.MAX_SAFE_INTEGER }])
  })

  it("reads the Library's orphans alone where any registration asks it", () => {
    const reads = new ListReads()
    reads.register('lib', {})
    reads.register('lib', { orphansOnly: true })
    expect(reads.optsOf('lib')).toEqual({ orphansOnly: true })
  })

  it('names every place a list shows, each once, in the order registered (#1828)', () => {
    const reads = new ListReads()
    reads.register('a', { within: ['page/a'] })
    expect(reads.optsOf('a')).toEqual({ within: ['page/a'] })
    reads.register('a', { within: ['a'] })
    reads.register('a', { within: ['page/a'] })
    expect(reads.optsOf('a')).toEqual({ within: ['page/a', 'a'] })
    expect(readsOfList('a', undefined, reads.optsOf('a'))[0]?.within).toEqual([['page', 'a'], ['a']])
  })

  it('gives the lists above each list registered, over all its places', () => {
    const reads = new ListReads()
    reads.register('page', { within: ['page'] })
    reads.register('b', { within: ['page/a/b'] })
    reads.register('b', { within: ['b'] })
    reads.register('c', {})
    expect(reads.under()).toEqual(
      new Map<string, Set<string>>([
        ['page', new Set()],
        ['b', new Set(['page', 'a'])],
        ['c', new Set()],
      ]),
    )
  })

  it("gives a row's own list the places of the list that shows it, and none where that list names none", () => {
    const reads = new ListReads()
    reads.register('a', { within: ['page/a', 'a'] })
    expect(reads.placesUnder('a', 'b')).toEqual(['page/a/b', 'a/b'])
    expect(reads.placesUnder('elsewhere', 'b')).toBeUndefined()
  })

  it('reads a list no hook registered at the places lent to it, until its own registration', () => {
    const reads = new ListReads()
    reads.lend('b', ['page/a/b'])
    expect(reads.optsOf('b')).toEqual({ within: ['page/a/b'] })
    reads.register('b', { within: ['b'] })
    expect(reads.optsOf('b')).toEqual({ within: ['b'] })
    reads.lend('b', ['page/a/b'])
    expect(reads.optsOf('b')).toEqual({ within: ['b'] })
  })

  it('reads a list no registration names with no options', () => {
    expect(new ListReads().optsOf('a')).toEqual({})
  })

  it('stops counting a registration taken away', () => {
    const reads = new ListReads()
    reads.register('a', {})
    const away = reads.register('a', { whole: true, within: ['page/a'] })
    away()
    expect(reads.optsOf('a')).toEqual({})
  })
})
