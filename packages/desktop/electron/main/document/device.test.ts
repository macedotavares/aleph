// This computer's device file in app data (backlog #1346): written whole, so a write cut short (a crash, a full disk)
// leaves the id it held. A file left half written read as no file, and the next open made a new id: a ghost device in
// Settings, its old logs never pruned.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deviceIdentity } from './device.js'

const computer = vi.hoisted(() => ({ name: 'Desk A', crash: false }))

vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  computerName: () => computer.name,
}))

// While `crash` is set, a write lands half its text at its path and throws, as a process stopped mid-write leaves it.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const writeFileSync: typeof fs.writeFileSync = (path, data, options) => {
    if (!computer.crash) {
      fs.writeFileSync(path, data, options)
      return
    }
    const text = typeof data === 'string' ? data : ''
    fs.writeFileSync(path, text.slice(0, Math.floor(text.length / 2)))
    throw new Error('the write was cut short')
  }
  return { ...fs, default: { ...fs, writeFileSync }, writeFileSync }
})

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-device-'))
  computer.name = 'Desk A'
  computer.crash = false
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('deviceIdentity', () => {
  it('keeps its id through a write cut short', () => {
    const { id } = deviceIdentity(dir)
    // The computer renamed, and the write of the new name cut short.
    computer.name = 'Desk B'
    computer.crash = true
    expect(() => deviceIdentity(dir)).toThrow('the write was cut short')
    computer.crash = false
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(deviceIdentity(dir)).toEqual({ id, name: 'Desk B' })
    } finally {
      errors.mockRestore()
    }
  })
})
