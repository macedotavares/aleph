import { describe, expect, it } from 'vitest'
import type { NodeVersion } from '@aleph/shared'
import { versionLine } from './version-line.js'

const version = (v: Partial<NodeVersion>): NodeVersion => ({ commit: 'c', at: 0, writer: 'aleph', self: false, changed: 0, first: false, ...v })

describe('what the History bar says of a version (H2)', () => {
  it('names the first version as where history starts', () => {
    expect(versionLine(version({ first: true, self: true }))).toBe('History starts')
  })

  it('says what changed in a whole phrase per case, Aleph’s own versions naming no source', () => {
    expect(versionLine(version({ self: true }))).toBe('This node')
    expect(versionLine(version({ self: true, changed: 1 }))).toBe('This node and 1 under it')
    expect(versionLine(version({ self: true, changed: 1200 }))).toBe('This node and 1,200 under it')
    expect(versionLine(version({ changed: 1 }))).toBe('1 node under it')
    expect(versionLine(version({ changed: 3 }))).toBe('3 nodes under it')
    expect(versionLine(version({}))).toBe('Nodes under it then')
  })

  it('says where an outside edit’s and the phone’s versions came from', () => {
    expect(versionLine(version({ writer: 'outside', self: true }))).toBe('This node, outside Aleph')
    expect(versionLine(version({ writer: 'outside', changed: 2 }))).toBe('2 nodes under it, outside Aleph')
    expect(versionLine(version({ writer: 'phone', self: true, changed: 1 }))).toBe('This node and 1 under it, on the phone')
    expect(versionLine(version({ writer: 'phone' }))).toBe('Nodes under it then, on the phone')
  })

  it('says who made a shared node’s version, you last, and which one it was shared with (SN5)', () => {
    expect(versionLine(version({ by: ['Ana Lima'], self: true, changed: 2 }))).toBe('Ana Lima: this node and 2 under it')
    expect(versionLine(version({ by: [null], changed: 1 }))).toBe('You: 1 node under it')
    expect(versionLine(version({ by: [null, 'Ana Lima'], self: true }))).toBe('Ana Lima and you: this node')
    expect(versionLine(version({ by: ['Ana Lima', '', null], changed: 3 }))).toBe('Ana Lima, Someone and you: 3 nodes under it')
    expect(versionLine(version({ by: ['Ana Lima'], first: true, self: true }))).toBe('Shared')
  })
})
