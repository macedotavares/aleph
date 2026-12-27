import { describe, expect, it } from 'vitest'
import { addressOf, originOf } from './published-address.js'

describe('a published address', () => {
  it('reaches an instance over https, and over http only on this computer', () => {
    expect(originOf('pub.alephweb.org')).toBe('https://pub.alephweb.org')
    expect(originOf('localhost:3001')).toBe('http://localhost:3001')
    expect(originOf('127.0.0.1:3001')).toBe('http://127.0.0.1:3001')
    expect(originOf('localhost.example')).toBe('https://localhost.example')
  })

  it('writes the origin, the handle and the node', () => {
    expect(addressOf('instance.test', 'ana', 'list')).toBe('https://instance.test/@ana/list')
    expect(addressOf('localhost:3001', 'ana', 'list')).toBe('http://localhost:3001/@ana/list')
  })
})
