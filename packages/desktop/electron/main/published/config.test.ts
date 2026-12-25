// Which instance publishing talks to (the N4 plan's §4.7 and D16). Every address is invented
// but the default's.

import { describe, expect, it } from 'vitest'
import { defaultInstance, domainOf, originOf } from './config.js'

describe('domainOf', () => {
  it.each(['Aleph.so', 'https://aleph.so/', 'aleph.so/@ana', '  HTTP://aleph.so?from=a  '])('reads aleph.so in %j', (typed) => {
    expect(domainOf(typed)).toBe('aleph.so')
  })

  it.each(['ftp://x', '', 'https://', 'ana@aleph.so', 'two words'])('finds no domain in %j', (typed) => {
    expect(domainOf(typed)).toBeNull()
  })
})

describe('originOf', () => {
  it('reaches this computer over http, and every other host over https', () => {
    expect(originOf('localhost:3001')).toBe('http://localhost:3001')
    expect(originOf('127.0.0.1:3001')).toBe('http://127.0.0.1:3001')
    expect(originOf('aleph.so')).toBe('https://aleph.so')
    expect(originOf('localhost.example')).toBe('https://localhost.example')
  })
})

describe('defaultInstance', () => {
  it('is ALEPH_INSTANCE when that is a domain, and aleph.so otherwise', () => {
    expect(defaultInstance({ ALEPH_INSTANCE: 'localhost:3001' })).toBe('localhost:3001')
    expect(defaultInstance({ ALEPH_INSTANCE: 'https://aleph.example' })).toBe('aleph.so')
    expect(defaultInstance({ ALEPH_INSTANCE: '' })).toBe('aleph.so')
    expect(defaultInstance({})).toBe('aleph.so')
  })
})
