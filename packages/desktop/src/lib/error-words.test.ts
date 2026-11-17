import { describe, expect, it } from 'vitest'
import { errorWords } from './error-words.js'

describe('an error in words for a toast', () => {
  it('takes off the bridge’s and the service’s prefixes', () => {
    const err = new Error("Error invoking remote method 'aleph:name_place_here': AppError: InvalidInput: Aleph doesn’t know where this computer is yet.")
    expect(errorWords(err, 'fallback')).toBe('Aleph doesn’t know where this computer is yet.')
    expect(errorWords(new Error('NotFound: a block'), 'fallback')).toBe('a block')
  })

  it('falls back for what isn’t an error, or says nothing', () => {
    expect(errorWords('nope', 'The place couldn’t be named.')).toBe('The place couldn’t be named.')
    expect(errorWords(new Error("Error invoking remote method 'aleph:x': Error: "), 'fallback')).toBe('fallback')
  })
})
