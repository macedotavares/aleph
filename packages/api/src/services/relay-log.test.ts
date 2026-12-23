import { mkdtempSync, rmSync, readdirSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openRelayLog } from './relay-log.js'

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)

describe('openRelayLog', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'aleph-relay-log-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('numbers appended records from 1 and returns them in order', () => {
    const log = openRelayLog(dir)
    expect(log.append('room-a', bytes(1, 2, 3))).toBe(1)
    expect(log.append('room-a', bytes(4))).toBe(2)
    expect(log.append('room-b', bytes(9, 9))).toBe(1)
    expect(log.after('room-a', 0)).toEqual({ seq: 1, update: bytes(1, 2, 3) })
    expect(log.after('room-a', 1)).toEqual({ seq: 2, update: bytes(4) })
    expect(log.after('room-a', 2)).toBeNull()
    expect(log.after('room-b', 0)).toEqual({ seq: 1, update: bytes(9, 9) })
    expect(log.after('room-c', 0)).toBeNull()
  })

  it('returns the same records from a second log opened on the same folder', () => {
    const first = openRelayLog(dir)
    first.append('room-a', bytes(7, 7))
    first.append('room-a', bytes(8))
    const second = openRelayLog(dir)
    expect(second.after('room-a', 0)).toEqual({ seq: 1, update: bytes(7, 7) })
    expect(second.after('room-a', 1)).toEqual({ seq: 2, update: bytes(8) })
    expect(second.append('room-a', bytes(5))).toBe(3)
  })

  it('drops a record cut short by a crash and keeps appending in line', () => {
    const first = openRelayLog(dir)
    first.append('room-a', bytes(1, 2))
    appendFileSync(path.join(dir, 'room-a.log'), Buffer.from([0, 0, 0, 9, 1]))
    const second = openRelayLog(dir)
    expect(second.after('room-a', 1)).toBeNull()
    expect(second.append('room-a', bytes(3))).toBe(2)
    expect(openRelayLog(dir).after('room-a', 1)).toEqual({ seq: 2, update: bytes(3) })
  })

  it('keeps one file per room', () => {
    const log = openRelayLog(dir)
    log.append('room-a', bytes(1))
    log.append('room-b', bytes(1))
    expect(readdirSync(dir).sort()).toEqual(['room-a.log', 'room-b.log'])
  })

  it('resolves a wait when another caller appends', async () => {
    const log = openRelayLog(dir)
    const waiting = log.wait('room-a', 0, 5000)
    log.append('room-a', bytes(6))
    await expect(waiting).resolves.toEqual({ seq: 1, update: bytes(6) })
  })

  it('resolves a wait at once when the record exists, and with null after the time', async () => {
    const log = openRelayLog(dir)
    log.append('room-a', bytes(1))
    await expect(log.wait('room-a', 0, 5000)).resolves.toEqual({ seq: 1, update: bytes(1) })
    await expect(log.wait('room-a', 1, 20)).resolves.toBeNull()
  })

  it('ends a wait when its signal aborts', async () => {
    const log = openRelayLog(dir)
    const gone = new AbortController()
    const waiting = log.wait('room-a', 0, 5000, gone.signal)
    gone.abort()
    await expect(waiting).resolves.toBeNull()
    expect(log.append('room-a', bytes(1))).toBe(1)
  })

  it.each(['../x', 'a/b', '', 'a.b', 'a b', 'x'.repeat(81)])('refuses the room name %j', (room) => {
    const log = openRelayLog(dir)
    expect(() => log.append(room, bytes(1))).toThrow('Invalid room name')
    expect(() => log.after(room, 0)).toThrow('Invalid room name')
  })
})
