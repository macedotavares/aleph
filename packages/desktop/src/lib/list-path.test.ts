// A list's place on screen (`lib/list-path.ts`, #1828): a row goes on from the
// place above it only when it is one of that list's own rows.

import { describe, expect, it } from 'vitest'
import { listsOf, pathUnder } from './list-path.js'

const row = (id: string, parentId: string | null) => ({ block: { id }, placement: { parentId } })

describe("a list's place on screen", () => {
  it('goes on from the place above for a row of that list', () => {
    expect(pathUnder('week', row('meeting', 'week'))).toBe('week/meeting')
    expect(pathUnder('week/meeting', row('talk', 'meeting'))).toBe('week/meeting/talk')
    expect(listsOf('week/meeting/talk')).toEqual(['week', 'meeting', 'talk'])
  })

  it('starts a place of its own for a row placed elsewhere: a search result, a peek, a reference, a value', () => {
    expect(pathUnder('week/host', row('alpha', 'home'))).toBe('alpha')
    expect(pathUnder('week', { block: { id: 'value' } })).toBe('value')
  })

  it('starts a place of its own with no place above', () => {
    expect(pathUnder('', row('pin', 'home'))).toBe('pin')
    expect(listsOf('')).toEqual([])
  })
})
