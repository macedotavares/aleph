// The configuration (the N3 plan's section 4.11): its defaults, what it refuses, and the
// committed `.env.example`, which has to start an instance on a developer's machine.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readConfig } from './config.js'
import { ana } from './test-support/parties.js'

const required = { ALEPH_PUBLIC_ORIGIN: 'https://aleph.example', ALEPH_DATA_DIR: '/data', ALEPH_SOURCE_URL: 'https://example.org/source' }
const read = (env: Record<string, string> = {}) => readConfig({ ...required, ...env })

const DEFAULT_LIMITS = {
  block_bytes: 1_048_576,
  request_bytes: 8_388_608,
  blocks_per_author: 100_000,
  bytes_per_author: 536_870_912,
  names_per_author: 5,
  items_per_write: 1000,
  removals_per_person: 100,
  invitation_bytes: 12_288,
  invitations_per_inbox: 200,
  invitations_per_sender: 100,
}

describe('the configuration', () => {
  it('has a default for everything but the origin, the data folder and the source', () => {
    expect(read()).toEqual({
      port: 3001,
      host: '127.0.0.1',
      publicOrigin: 'https://aleph.example',
      dataDir: '/data',
      sourceUrl: 'https://example.org/source',
      settings: {
        domain: 'aleph.example',
        registration: 'listed',
        registrationKeys: [],
        reservedNames: read().settings.reservedNames,
        barredKeys: [],
        limits: DEFAULT_LIMITS,
        waits: { seconds: 25, perPerson: 16 },
      },
      relay: null,
    })
    expect(read().settings.reservedNames).toHaveLength(17)
    expect(read().settings.reservedNames).toEqual(expect.arrayContaining(['admin', 'support', 'webmaster']))
  })

  it('names every required variable that is missing, in one error', () => {
    expect(() => readConfig({ ALEPH_DATA_DIR: '' })).toThrow(/ALEPH_PUBLIC_ORIGIN isn't set\.\nALEPH_DATA_DIR isn't set\.\nALEPH_SOURCE_URL isn't set\./)
  })

  it.each([
    ['https://aleph.example', 'aleph.example', 'https://aleph.example'],
    ['https://Aleph.Example/', 'aleph.example', 'https://aleph.example'],
    ['https://aleph.example:8443', 'aleph.example:8443', 'https://aleph.example:8443'],
    ['http://localhost:3001', 'localhost:3001', 'http://localhost:3001'],
    ['http://127.0.0.1:3001', '127.0.0.1:3001', 'http://127.0.0.1:3001'],
  ])('takes the origin %s', (origin, domain, publicOrigin) => {
    const config = read({ ALEPH_PUBLIC_ORIGIN: origin })
    expect([config.settings.domain, config.publicOrigin]).toEqual([domain, publicOrigin])
  })

  it.each([
    'https://aleph.example/notes',
    'https://aleph.example?a=1',
    'https://aleph.example#a',
    'https://someone@aleph.example',
    'aleph.example',
    'ftp://aleph.example',
    'https://aleph_one.example',
    'http://aleph.example',
    'http://192.168.0.4:3001',
  ])('refuses the origin %s', (origin) => {
    expect(() => read({ ALEPH_PUBLIC_ORIGIN: origin })).toThrow('ALEPH_PUBLIC_ORIGIN must be')
  })

  it('refuses a registration that is neither word, and takes `open`', () => {
    expect(read({ ALEPH_REGISTRATION: 'open' }).settings.registration).toBe('open')
    expect(() => read({ ALEPH_REGISTRATION: 'anyone' })).toThrow('ALEPH_REGISTRATION must be listed or open.')
  })

  it('reads the keys and the names of a list, and refuses a key that is not 64 hex characters', () => {
    const config = read({ ALEPH_REGISTRATION_KEYS: ` ${ana.key}, ${'b'.repeat(64)} ,`, ALEPH_RESERVED_NAMES: 'root, shop' })
    expect(config.settings.registrationKeys).toEqual([ana.key, 'b'.repeat(64)])
    expect(config.settings.reservedNames).toEqual(['root', 'shop'])
    for (const key of ['a'.repeat(63), 'A'.repeat(64), 'ana']) {
      expect(() => read({ ALEPH_REGISTRATION_KEYS: `${ana.key},${key}` })).toThrow('ALEPH_REGISTRATION_KEYS must hold')
    }
  })

  it.each([
    ['ALEPH_MAX_BLOCK_BYTES', 'block_bytes'],
    ['ALEPH_MAX_REQUEST_BYTES', 'request_bytes'],
    ['ALEPH_MAX_BLOCKS_PER_AUTHOR', 'blocks_per_author'],
    ['ALEPH_MAX_BYTES_PER_AUTHOR', 'bytes_per_author'],
    ['ALEPH_MAX_NAMES_PER_AUTHOR', 'names_per_author'],
    ['ALEPH_MAX_ITEMS_PER_WRITE', 'items_per_write'],
    ['ALEPH_MAX_REMOVALS_PER_PERSON', 'removals_per_person'],
    ['ALEPH_MAX_INVITATION_BYTES', 'invitation_bytes'],
    ['ALEPH_MAX_INVITATIONS_PER_INBOX', 'invitations_per_inbox'],
    ['ALEPH_MAX_INVITATIONS_PER_SENDER', 'invitations_per_sender'],
  ])('reads %s as a positive whole number', (name, limit) => {
    expect(read({ [name]: '7' }).settings.limits).toEqual({ ...DEFAULT_LIMITS, [limit]: 7 })
    for (const value of ['0', '-1', '1.5', '1e3', 'many', '9007199254740993']) {
      expect(() => read({ [name]: value })).toThrow(`${name} must be a whole number from 1 to`)
    }
  })

  it('takes 1,000 items for a write and refuses more', () => {
    expect(read({ ALEPH_MAX_ITEMS_PER_WRITE: '1000' }).settings.limits.items_per_write).toBe(1000)
    expect(() => read({ ALEPH_MAX_ITEMS_PER_WRITE: '1001' })).toThrow('ALEPH_MAX_ITEMS_PER_WRITE must be a whole number from 1 to 1000.')
  })

  it('takes 1,000 invitations for an inbox and refuses more, since a read answers the whole inbox', () => {
    expect(read({ ALEPH_MAX_INVITATIONS_PER_INBOX: '1000' }).settings.limits.invitations_per_inbox).toBe(1000)
    expect(() => read({ ALEPH_MAX_INVITATIONS_PER_INBOX: '1001' })).toThrow('ALEPH_MAX_INVITATIONS_PER_INBOX must be a whole number from 1 to 1000.')
  })

  it('holds a wait for a change in an inbox up to 50 seconds, under the idle timeout of the common proxies', () => {
    expect(read({ ALEPH_INBOX_WAIT_SECONDS: '50', ALEPH_INBOX_WAITS_PER_PERSON: '1000' }).settings.waits).toEqual({ seconds: 50, perPerson: 1000 })
    expect(() => read({ ALEPH_INBOX_WAIT_SECONDS: '51' })).toThrow('ALEPH_INBOX_WAIT_SECONDS must be a whole number from 1 to 50.')
    expect(() => read({ ALEPH_INBOX_WAITS_PER_PERSON: '0' })).toThrow('ALEPH_INBOX_WAITS_PER_PERSON must be a whole number from 1 to 1000.')
  })

  it('reads the keys the operator barred, and refuses one that is not 64 hex characters', () => {
    expect(read().settings.barredKeys).toEqual([])
    expect(read({ ALEPH_BARRED_KEYS: ` ${ana.key}, ${'b'.repeat(64)} ,` }).settings.barredKeys).toEqual([ana.key, 'b'.repeat(64)])
    expect(() => read({ ALEPH_BARRED_KEYS: 'someone' })).toThrow('ALEPH_BARRED_KEYS must hold keys of 64 lowercase hex characters, separated by commas.')
  })

  it('runs the relay of shared nodes only when ALEPH_RELAY is on, with the relay’s own variables', () => {
    expect(read({ ALEPH_RELAY: 'off' }).relay).toBeNull()
    expect(read({ ALEPH_RELAY: 'on', ALEPH_RELAY_OPEN: 'open', ALEPH_RELAY_MAX_MEMBERS: '8' }).relay).toMatchObject({
      open: 'open',
      limits: { members: 8 },
      delayMs: 0,
    })
    expect(() => read({ ALEPH_RELAY: 'yes' })).toThrow('ALEPH_RELAY must be on or off.')
    expect(() => read({ ALEPH_RELAY: 'on', ALEPH_RELAY_DELAY_MS: '50' })).toThrow('ALEPH_RELAY_DELAY_MS is for measuring on this machine')
  })

  it('takes a port from 0 to 65535 and a host', () => {
    expect(read({ PORT: '0', HOST: '0.0.0.0' })).toMatchObject({ port: 0, host: '0.0.0.0' })
    expect(() => read({ PORT: '65536' })).toThrow('PORT must be a whole number from 0 to 65535.')
  })

  it('reads the committed `.env.example`, whose values are the defaults', () => {
    const example = readFileSync(resolve(import.meta.dirname, '../../../.env.example'), 'utf8')
    const env = Object.fromEntries(
      example
        .split('\n')
        .filter((line) => /^[A-Z_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    )
    expect(Object.keys(env).sort()).toEqual(
      [
        'ALEPH_BARRED_KEYS',
        'ALEPH_DATA_DIR',
        'ALEPH_INBOX_WAITS_PER_PERSON',
        'ALEPH_INBOX_WAIT_SECONDS',
        'ALEPH_MAX_BLOCKS_PER_AUTHOR',
        'ALEPH_MAX_BLOCK_BYTES',
        'ALEPH_MAX_BYTES_PER_AUTHOR',
        'ALEPH_MAX_INVITATIONS_PER_INBOX',
        'ALEPH_MAX_INVITATIONS_PER_SENDER',
        'ALEPH_MAX_INVITATION_BYTES',
        'ALEPH_MAX_ITEMS_PER_WRITE',
        'ALEPH_MAX_NAMES_PER_AUTHOR',
        'ALEPH_MAX_REMOVALS_PER_PERSON',
        'ALEPH_MAX_REQUEST_BYTES',
        'ALEPH_PUBLIC_ORIGIN',
        'ALEPH_REGISTRATION',
        'ALEPH_RELAY',
        'ALEPH_RELAY_DELAY_MS',
        'ALEPH_RELAY_KEYS',
        'ALEPH_RELAY_MAX_CHECKPOINT_BYTES',
        'ALEPH_RELAY_MAX_JOINED',
        'ALEPH_RELAY_MAX_KNOCKS',
        'ALEPH_RELAY_MAX_KNOCK_BYTES',
        'ALEPH_RELAY_MAX_MEMBERS',
        'ALEPH_RELAY_MAX_RECORD_BYTES',
        'ALEPH_RELAY_MAX_ROOMS',
        'ALEPH_RELAY_MAX_ROOM_BYTES',
        'ALEPH_RELAY_OPEN',
        'ALEPH_REGISTRATION_KEYS',
        'ALEPH_RESERVED_NAMES',
        'ALEPH_SOURCE_URL',
        'HOST',
        'PORT',
      ].sort(),
    )
    const config = readConfig(env)
    expect(config.settings).toEqual({ ...read().settings, domain: 'localhost:3001' })
    expect(config).toMatchObject({ port: 3001, host: '127.0.0.1', dataDir: './instance-data' })
  })
})
