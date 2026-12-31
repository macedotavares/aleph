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

  it("names the list a registration shows it under, a name other than the list's own winning", () => {
    const reads = new ListReads()
    reads.register('a', { within: 'a' })
    expect(reads.optsOf('a')).toEqual({ within: 'a' })
    reads.register('a', { within: 'page' })
    reads.register('a', { within: 'a' })
    expect(reads.optsOf('a')).toEqual({ within: 'page' })
  })

  it('reads a list no registration names with no options', () => {
    expect(new ListReads().optsOf('a')).toEqual({})
  })

  it('stops counting a registration taken away', () => {
    const reads = new ListReads()
    reads.register('a', {})
    const away = reads.register('a', { whole: true, within: 'page' })
    away()
    expect(reads.optsOf('a')).toEqual({})
  })
})
