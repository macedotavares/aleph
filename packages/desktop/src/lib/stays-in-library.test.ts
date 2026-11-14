import { describe, expect, it } from 'vitest'
import { staysInLibraryText } from './stays-in-library.js'

describe('the toast for a node kept in the Library by what names it', () => {
  it('counts field values and mentions by kind, a zero left out', () => {
    expect(staysInLibraryText('Irene Duarte', { values: 10, mentions: 2 })).toBe('Irene Duarte stays in the Library, named by 10 field values and 2 mentions')
    expect(staysInLibraryText('Joaquim', { values: 1, mentions: 0 })).toBe('Joaquim stays in the Library, named by 1 field value')
    expect(staysInLibraryText('', { values: 0, mentions: 1 })).toBe('Untitled stays in the Library, named by 1 mention')
  })
})
