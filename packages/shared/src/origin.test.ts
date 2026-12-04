import { describe, expect, it } from 'vitest'
import { originWords, parseOrigin } from './origin.js'

describe('where a block came from', () => {
  it('reads each origin the drawer holds, with or without the mark of an edit', () => {
    expect(parseOrigin('pasted')).toEqual({ from: 'pasted', edited: false })
    expect(parseOrigin('phone, edited')).toEqual({ from: 'phone', edited: true })
    expect(parseOrigin('mcp Note Helper')).toEqual({ from: 'app', app: 'Note Helper', edited: false })
    expect(parseOrigin('mcp Note Helper, edited')).toEqual({ from: 'app', app: 'Note Helper', edited: true })
    expect(parseOrigin('imported')).toEqual({ from: 'other', edited: false })
  })

  it('says it in words for the tooltip', () => {
    expect(originWords('pasted', undefined)).toBe('Pasted.')
    expect(originWords('phone', '')).toBe('Captured on the phone.')
    expect(originWords('mcp Note Helper, edited', undefined)).toBe('Written by Note Helper, then edited by you.')
    expect(originWords('imported, edited', undefined)).toBe('From imported, edited, then edited by you.')
  })

  it('adds the app that changed the block since the last edit, with or without an origin', () => {
    expect(originWords('pasted', 'Note Helper')).toBe('Pasted. Changed by Note Helper since your last edit.')
    expect(originWords(undefined, 'Note Helper')).toBe('Changed by Note Helper since your last edit.')
  })

  it('says nothing for a block typed by hand that no app changed', () => {
    expect(originWords(undefined, undefined)).toBeNull()
    expect(originWords('', '')).toBeNull()
  })
})
