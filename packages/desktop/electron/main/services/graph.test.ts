// Helpers of graph.ts: a label cut by characters, a character being a Unicode scalar value, so an emoji counts once;
// the rule that a row holding one link and nothing else is a mention, which the Graph draws as no node of its own; and
// the id of a tag's node, which saved positions key on (MA3, docs/test-audit.md).

import { describe, expect, it } from 'vitest'
import { isPureMentionBlock, tagNodeId, truncateChars } from './graph.js'

const UUID = '11111111-2222-3333-4444-555555555555'

describe('truncateChars', () => {
  it('counts characters, not UTF-16 units', () => {
    // Each emoji is one character but two UTF-16 units, so a slice-based
    // implementation would keep only two of them and could split a pair.
    const emoji = '🌍🌎🌏🌐🌑'
    expect(truncateChars(emoji, 4)).toBe('🌍🌎🌏🌐…')
    expect(Array.from(truncateChars(emoji, 4))).toHaveLength(5)
  })

  it('leaves multibyte text shorter than the limit untouched', () => {
    expect(truncateChars('Åsa — Ünïcodé', 80)).toBe('Åsa — Ünïcodé')
    expect(truncateChars('', 80)).toBe('')
  })

  it('appends the ellipsis only when something was dropped', () => {
    expect(truncateChars('abcd', 4)).toBe('abcd')
    expect(truncateChars('abcde', 4)).toBe('abcd…')
  })
})

describe('isPureMentionBlock', () => {
  it('accepts a lone link, labelled or bare, with surrounding whitespace', () => {
    expect(isPureMentionBlock(`[[id:${UUID}][Marta]]`)).toBe(true)
    expect(isPureMentionBlock(`[[id:${UUID}]]`)).toBe(true)
    expect(isPureMentionBlock(`  [[id:${UUID}][Marta]]\n`)).toBe(true)
  })

  it('rejects a link with any other content around it', () => {
    expect(isPureMentionBlock(`met [[id:${UUID}][Marta]]`)).toBe(false)
    expect(isPureMentionBlock(`[[id:${UUID}][Marta]] today`)).toBe(false)
    expect(isPureMentionBlock(`[[id:${UUID}][Marta]][[id:${UUID}][Ana]]`)).toBe(false)
  })

  it('rejects malformed and non-link content', () => {
    expect(isPureMentionBlock('')).toBe(false)
    expect(isPureMentionBlock('plain text')).toBe(false)
    expect(isPureMentionBlock(`[[id:${UUID}][unclosed`)).toBe(false)
    expect(isPureMentionBlock('[[id:short]]')).toBe(false)
  })

  it('accepts a multibyte label', () => {
    expect(isPureMentionBlock(`[[id:${UUID}][Sofía 🌍]]`)).toBe(true)
  })
})

describe('tagNodeId', () => {
  it('produces the literal pseudo-node id saved positions key on', () => {
    expect(tagNodeId('person')).toBe('tag:person')
  })
})
