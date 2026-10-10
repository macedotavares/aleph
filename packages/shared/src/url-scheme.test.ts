import { describe, expect, it } from 'vitest'
import { blockUrl, parseBlockUrl } from './url-scheme.js'

const ID = 'aa000000-0000-4000-a000-000900000001'

describe('the aleph:// URL scheme', () => {
  it('writes a block as aleph://id/<uuid>, and reads it back', () => {
    expect(blockUrl(ID)).toBe(`aleph://id/${ID}`)
    expect(parseBlockUrl(blockUrl(ID))).toBe(ID)
  })

  it('takes a trailing slash, the scheme and host in any case, and an encoded id, as written', () => {
    expect(parseBlockUrl(`aleph://id/${ID}/`)).toBe(ID)
    expect(parseBlockUrl(`ALEPH://ID/${ID}`)).toBe(ID)
    expect(parseBlockUrl(`aleph://id/${encodeURIComponent(ID)}`)).toBe(ID)
    // An id a file gave, kept as written: any one word.
    expect(parseBlockUrl('aleph://id/ms000000-0000-4000-a000-000000000001')).toBe('ms000000-0000-4000-a000-000000000001')
    expect(parseBlockUrl(blockUrl('a note/with slash'))).toBe('a note/with slash')
  })

  it('reads nothing from another scheme, another host, or no id', () => {
    expect(parseBlockUrl(`https://id/${ID}`)).toBeNull()
    expect(parseBlockUrl(`aleph://open/${ID}`)).toBeNull()
    expect(parseBlockUrl('aleph://id/')).toBeNull()
    expect(parseBlockUrl('aleph://id/a/b')).toBeNull()
    expect(parseBlockUrl('not a url')).toBeNull()
  })
})
