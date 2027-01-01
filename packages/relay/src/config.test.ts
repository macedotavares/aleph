// The relay's variables: the defaults the plan lists, every wrong value named in one error, and
// the delay held to this machine. Every value is invented.

import { describe, expect, it } from 'vitest'
import { readStandalone, relayAddressOf, relayConfigOf } from './config.js'

const KEY = 'a'.repeat(64)

describe('the relay’s configuration', () => {
  it('starts from the plan’s limits, listed rooms and no delay', () => {
    const { config, problems } = relayConfigOf({}, 'https://relay.example')
    expect(problems).toEqual([])
    expect(config).toEqual({
      open: 'listed',
      keys: [],
      delayMs: 0,
      limits: { record: 1_048_576, checkpoint: 16_777_216, room: 67_108_864, members: 64, joined: 500, knocks: 16, knock: 4096, rooms: 100 },
    })
  })

  it('reads the keys, the mode and each limit', () => {
    const { config } = relayConfigOf(
      { ALEPH_RELAY_OPEN: 'open', ALEPH_RELAY_KEYS: ` ${KEY}, `, ALEPH_RELAY_MAX_MEMBERS: '8', ALEPH_RELAY_MAX_ROOMS: '' },
      'http://localhost:3002',
    )
    expect(config).toMatchObject({ open: 'open', keys: [KEY], limits: { members: 8, rooms: 100 } })
  })

  it('names every variable that is wrong', () => {
    const { problems } = relayConfigOf({ ALEPH_RELAY_OPEN: 'everyone', ALEPH_RELAY_KEYS: 'ana', ALEPH_RELAY_MAX_KNOCKS: '0' }, 'https://relay.example')
    expect(problems).toEqual([
      'ALEPH_RELAY_OPEN must be listed or open.',
      'ALEPH_RELAY_KEYS must hold keys of 64 lowercase hex characters, separated by commas.',
      `ALEPH_RELAY_MAX_KNOCKS must be a whole number from 1 to ${Number.MAX_SAFE_INTEGER}.`,
    ])
  })

  it('takes a delay only for an address on this machine', () => {
    expect(relayConfigOf({ ALEPH_RELAY_DELAY_MS: '50' }, 'http://localhost:3002')).toMatchObject({ config: { delayMs: 50 }, problems: [] })
    expect(relayConfigOf({ ALEPH_RELAY_DELAY_MS: '50' }, 'https://relay.example').problems).toEqual([
      'ALEPH_RELAY_DELAY_MS is for measuring on this machine, so it needs an address on localhost or 127.0.0.1.',
    ])
  })

  it('gives the relay alone its port, interface and folder, and refuses to start without the folder', () => {
    expect(readStandalone({ ALEPH_DATA_DIR: '/srv/relay', PORT: '0' })).toMatchObject({ port: 0, host: '127.0.0.1', dataDir: '/srv/relay', publicOrigin: null })
    expect(readStandalone({ ALEPH_DATA_DIR: '/srv/relay', ALEPH_PUBLIC_ORIGIN: 'https://relay.example' }).publicOrigin).toBe('https://relay.example')
    expect(() => readStandalone({ ALEPH_PUBLIC_ORIGIN: 'http://relay.example' })).toThrow(
      "The relay can't start:\nALEPH_PUBLIC_ORIGIN must be https, unless its host is localhost or 127.0.0.1.\nALEPH_DATA_DIR isn't set.",
    )
  })

  it('names the relay’s address from the server’s origin', () => {
    expect(relayAddressOf('https://aleph.example')).toBe('wss://aleph.example/v1/relay')
    expect(relayAddressOf('http://localhost:3001')).toBe('ws://localhost:3001/v1/relay')
  })
})
