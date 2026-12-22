// A built row's editor text and the error its last build left (backlog #31,
// docs/plans/built-text.md D11): each reason shows its one token, and words
// that speak of the row, a reason of the tag's formula naming the tag.

import { describe, expect, it } from 'vitest'
import type { BuiltText } from '@aleph/shared'
import { builtErrorOf, editorTextOf } from './built-row.js'

const built: BuiltText = { tag: 't', typed: 'Kickoff', place: 'around', before: 'Meet: ', after: '', error: null }

describe('a built row', () => {
  it('holds its typed text in its editor, and any other row its text', () => {
    expect(editorTextOf({ content: 'Meet: Kickoff', built })).toBe('Kickoff')
    expect(editorTextOf({ content: 'Review' })).toBe('Review')
  })

  it('shows each reason’s token, with words about the row', () => {
    expect(builtErrorOf('cycle', 'meeting')).toEqual({ code: '#REF!', words: 'This node’s text names a node whose text names this one.' })
    expect(builtErrorOf('division-by-zero', 'meeting')).toEqual({ code: '#DIV/0!', words: 'This formula divides by zero.' })
    expect(builtErrorOf('title', 'meeting').words).toMatch(/^#meeting’s formula reads beyond the row it builds\./u)
    expect(builtErrorOf('parse', 'meeting')).toMatchObject({ code: '#ERROR!', words: expect.stringMatching(/^#meeting’s formula isn’t finished/u) as string })
    expect(builtErrorOf('trashed', 'meeting').code).toBe('#REF!')
  })
})
