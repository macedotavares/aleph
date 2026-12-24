import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeDeviceStatement, publicKeyOf } from '@aleph/identity'
import { READ_BUDGET } from './folder-carrier'
import { testComputer, viewIn } from './test-support'

// What a tick costs over a folder flooded by someone who can write to it:
// every read of a file of the identity folder goes through `readFileAt`,
// which this test counts.

const reads = vi.hoisted(() => ({ count: 0 }))
vi.mock('./folder-file.js', async (original) => {
  const real = await original<typeof import('./folder-file.js')>()
  return {
    ...real,
    readFileAt: (...args: Parameters<typeof real.readFileAt>) => {
      reads.count += 1
      return real.readFileAt(...args)
    },
  }
})

// Fixed test values: hashes of fixed texts, never a real key.
const seedOfText = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text).digest())
const T0 = Date.parse('2026-12-23T10:00:00Z')
const PERSONS = 4
const RECORDS = 200

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** A workspace whose identity folder holds `PERSONS` person folders of `RECORDS` signed records each, every one under a key the attacker made. */
function flooded(): { root: string; ws: string } {
  const root = mkdtempSync(join(tmpdir(), 'aleph-identity-flood-'))
  roots.push(root)
  const ws = join(root, 'workspace')
  for (let p = 0; p < PERSONS; p++) {
    const person = seedOfText(`aleph test flood person ${p}`)
    const dir = join(ws, '.aleph', 'identity', publicKeyOf(person), 'devices')
    mkdirSync(dir, { recursive: true })
    for (let d = 0; d < RECORDS; d++) {
      const device = publicKeyOf(seedOfText(`aleph test flood device ${p} ${d}`))
      const statement = makeDeviceStatement(person, device, T0)
      writeFileSync(join(dir, `${device}.json`), JSON.stringify({ v: 1, statement, name: 'Mallory’s desktop', platform: 'mac', seal: null }))
    }
  }
  return { root, ws }
}

describe('a flooded folder', () => {
  it(`reads at most ${READ_BUDGET} files a pass at first, and next to none once it has read the folder unchanged`, async () => {
    const { root, ws } = flooded()
    const computer = testComputer({ root, name: 'Ana’s laptop', workspace: () => ws, clock: () => T0 })
    reads.count = 0
    await computer.service.tick()
    // The pass's budget, and one lookup by path of a removal that isn't there for each person found.
    expect(reads.count).toBeLessThanOrEqual(READ_BUDGET + PERSONS)
    for (let tick = 0; tick < (PERSONS * RECORDS) / READ_BUDGET; tick++) await computer.service.tick()
    reads.count = 0
    await computer.service.tick()
    expect(reads.count).toBeLessThanOrEqual(PERSONS)
    // Several people's records compete, so the folder names no computer.
    expect(viewIn(await computer.service.view(), 'none').folderIdentity).toEqual({ person: null, madeOn: null })
  })
})
