// Which instance publishing talks to (the N4 plan's §4.7 and D16). Every address is invented
// but the default's.

import { describe, expect, it } from 'vitest'
import { defaultInstance, domainOf, originOf } from './config.js'

describe('domainOf', () => {
  it.each(['Pub.alephweb.org', 'https://pub.alephweb.org/', 'pub.alephweb.org/@ana', '  HTTP://pub.alephweb.org?from=a  '])(
    'reads pub.alephweb.org in %j',
    (typed) => {
      expect(domainOf(typed)).toBe('pub.alephweb.org')
    },
  )

  it.each(['ftp://x', '', 'https://', 'ana@pub.alephweb.org', 'two words'])('finds no domain in %j', (typed) => {
    expect(domainOf(typed)).toBeNull()
  })
})

describe('originOf', () => {
  it('reaches this computer over http, and every other host over https', () => {
    expect(originOf('localhost:3001')).toBe('http://localhost:3001')
    expect(originOf('127.0.0.1:3001')).toBe('http://127.0.0.1:3001')
    expect(originOf('pub.alephweb.org')).toBe('https://pub.alephweb.org')
    expect(originOf('localhost.example')).toBe('https://localhost.example')
  })
})

describe('defaultInstance', () => {
  it('is ALEPH_INSTANCE when that is a domain, and pub.alephweb.org otherwise', () => {
    expect(defaultInstance({ ALEPH_INSTANCE: 'localhost:3001' })).toBe('localhost:3001')
    expect(defaultInstance({ ALEPH_INSTANCE: 'https://aleph.example' })).toBe('pub.alephweb.org')
    expect(defaultInstance({ ALEPH_INSTANCE: '' })).toBe('pub.alephweb.org')
    expect(defaultInstance({})).toBe('pub.alephweb.org')
  })
})
