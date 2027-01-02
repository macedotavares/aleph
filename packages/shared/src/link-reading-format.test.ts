// The shapes of a link's reading copy and of the request for it. Every value is invented.

import { describe, expect, it } from 'vitest'
import { linkReadingProblems, linkReadProblems } from './link-reading-format.js'

const KEY = 'a1'.repeat(32)
const SIG = 'ab'.repeat(64)
const READ = { read: { v: 1, room: KEY, relay: 'wss://relay.example/v1/relay', asked_at: '2027-01-02T14:06:10Z' }, sig: SIG }

describe('the request to read a node by its link', () => {
  it('passes, with fields it doesn’t know', () => {
    expect(linkReadProblems(READ)).toEqual([])
    expect(linkReadProblems({ ...READ, later: 1, read: { ...READ.read, later: [] } })).toEqual([])
  })

  it('is refused for each member that isn’t one', () => {
    expect(linkReadProblems('read')).toEqual(['the request is not an object'])
    expect(linkReadProblems({ sig: SIG })).toEqual(['read is not an object'])
    expect(linkReadProblems({ read: { v: 2, room: 'x', relay: 'https://relay.example', asked_at: 'now' }, sig: 'ab' })).toEqual([
      'read.v is not 1',
      'read.room is not 64 lowercase hex characters',
      "read.relay is not a relay's address the app connects to",
      'read.asked_at is not a time such as 2027-01-02T14:06:10Z',
      'sig is not 128 lowercase hex characters',
    ])
  })
})

describe('a reading copy', () => {
  it('is refused for a version, a time, a card or blocks that aren’t ones', () => {
    expect(linkReadingProblems(null)).toEqual(['the reading copy is not an object'])
    const problems = linkReadingProblems({ v: 2, made_at: '14:05', card: 'Bea', blocks: 'none' })
    expect(problems.slice(0, 2)).toEqual(['v is not 1', 'made_at is not a time such as 2027-01-02T14:05:00Z'])
    expect(problems.some((problem) => problem.startsWith('card: '))).toBe(true)
    expect(problems.some((problem) => problem.startsWith('blocks'))).toBe(true)
  })
})
