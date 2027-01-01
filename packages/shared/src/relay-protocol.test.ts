import { describe, expect, it } from 'vitest'
import { protocolBetween, RELAY_PROTOCOLS } from './relay-protocol.js'

describe('the version an Aleph and a relay speak together', () => {
  it('is the newest both know', () => {
    expect(protocolBetween(RELAY_PROTOCOLS, RELAY_PROTOCOLS)).toBe(RELAY_PROTOCOLS.newest)
    expect(protocolBetween({ oldest: 1, newest: 3 }, { oldest: 2, newest: 5 })).toBe(3)
    expect(protocolBetween({ oldest: 2, newest: 5 }, { oldest: 1, newest: 2 })).toBe(2)
  })

  it('is none when one side is behind all the other speaks, and names that side', () => {
    expect(protocolBetween({ oldest: 1, newest: 1 }, { oldest: 2, newest: 3 })).toBe('aleph-older')
    expect(protocolBetween({ oldest: 2, newest: 3 }, { oldest: 1, newest: 1 })).toBe('relay-older')
  })
})
