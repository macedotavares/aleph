import { describe, expect, it } from 'vitest'
import { backtickPieces, findBacktickSpans } from './org-code.js'

describe('the backticks the editor reads as typed', () => {
  it('pair up from the left, each pair a span that takes in both marks', () => {
    expect(findBacktickSpans('run `npm install` now')).toEqual([{ start: 4, end: 17, mark: '`' }])
    expect(findBacktickSpans('`a` and `b`')).toEqual([
      { start: 0, end: 3, mark: '`' },
      { start: 8, end: 11, mark: '`' },
    ])
  })

  it('leave an empty pair, a pair padded with a space and a lone backtick as text', () => {
    expect(findBacktickSpans('``')).toEqual([])
    expect(findBacktickSpans('` a`')).toEqual([])
    expect(findBacktickSpans('`a `')).toEqual([])
    expect(findBacktickSpans('one ` alone')).toEqual([])
  })

  it('leave Org’s own markers as text, which the writer escapes', () => {
    expect(findBacktickSpans('~x~ and =y=')).toEqual([])
  })

  it('cut a text into its text and its code, the code marked as Org writes it', () => {
    expect(backtickPieces('run `npm install` now')).toEqual([
      { kind: 'text', text: 'run ' },
      { kind: 'code', text: 'npm install', mark: '~' },
      { kind: 'text', text: ' now' },
    ])
    expect(backtickPieces('`a``b`')).toEqual([
      { kind: 'code', text: 'a', mark: '~' },
      { kind: 'code', text: 'b', mark: '~' },
    ])
    expect(backtickPieces('plain')).toEqual([{ kind: 'text', text: 'plain' }])
    expect(backtickPieces('')).toEqual([])
  })
})
