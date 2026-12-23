import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeviceRecord, DeviceRequest } from '@aleph/shared'
import { makeDeviceStatement, makeHolder, makeRemoval, makeRequest, publicKeyOf } from '@aleph/identity'
import { FILE_LIMIT, FOLDER_LIMIT, folderCarrier, PERSON_LIMIT } from './folder-carrier'

// Fixed test values: hashes of fixed texts, never a real key.
const seedOfText = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text).digest())
const PERSON_SEED = seedOfText('aleph test person 1')
const OTHER_SEED = seedOfText('aleph test person 2')
const DEVICE_SEED = seedOfText('aleph test device 1')
const CODE = seedOfText('aleph test code key')
const PERSON = publicKeyOf(PERSON_SEED)
const OTHER = publicKeyOf(OTHER_SEED)
const DEVICE = publicKeyOf(DEVICE_SEED)
const ELSEWHERE = publicKeyOf(seedOfText('aleph test device 2'))
const T0 = Date.parse('2026-12-23T10:00:00Z')

const statement = makeDeviceStatement(PERSON_SEED, DEVICE, T0)
const record: DeviceRecord = { v: 1, statement, name: 'Bea’s laptop', platform: 'mac', seal: null }
const removal = makeRemoval(PERSON_SEED, DEVICE, T0)
const holder = makeHolder(PERSON_SEED, DEVICE, T0)
const request: DeviceRequest = makeRequest(DEVICE_SEED, CODE, { name: 'Bea’s laptop', platform: 'mac' }, T0)

const roots: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-identity-carrier-'))
  roots.push(root)
  return root
}

const at = (ws: string, ...parts: string[]): string => join(ws, '.aleph', 'identity', ...parts)

/** Writes `text` at `parts` under the identity folder, as anyone who can write to the folder could. */
function plant(ws: string, parts: string[], text: string): void {
  const file = at(ws, ...parts)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, text)
}

const hexName = (n: number): string => `${createHash('sha256').update(String(n)).digest('hex')}.json`

describe('the folder carrier', () => {
  it('writes each document once, never over a valid file, and reads it back', () => {
    const ws = workspace()
    const carrier = folderCarrier(ws)
    expect([carrier.writeRequest(request), carrier.writeRecord(record), carrier.writeRemoval(removal), carrier.writeHolder(holder)]).toEqual([
      'written',
      'written',
      'written',
      'written',
    ])
    const written = readFileSync(at(ws, PERSON, 'devices', `${DEVICE}.json`), 'utf8')
    expect(carrier.writeRecord({ ...record, name: 'Mallory’s laptop' })).toBe('exists')
    expect(readFileSync(at(ws, PERSON, 'devices', `${DEVICE}.json`), 'utf8')).toBe(written)

    expect(carrier.persons()).toEqual([PERSON])
    expect([carrier.requestKeys(), carrier.recordKeys(PERSON), carrier.removalKeys(PERSON), carrier.holderKeys(PERSON)]).toEqual([
      [DEVICE],
      [DEVICE],
      [DEVICE],
      [DEVICE],
    ])
    expect(carrier.request(DEVICE, T0)).toEqual({ request, alive: true })
    expect(carrier.record(PERSON, DEVICE)).toEqual(record)
    expect(carrier.removal(PERSON, DEVICE)).toEqual(removal)
    expect(carrier.holder(PERSON, DEVICE)).toEqual(holder)
    expect(carrier.removal(PERSON, ELSEWHERE)).toBeNull()
    carrier.deleteRequest(DEVICE)
    expect(carrier.requestKeys()).toEqual([])
  })

  it('writes over a file that holds no valid document, staged and renamed, and leaves nothing beside it', () => {
    const ws = workspace()
    const planted: Array<[string[], string]> = [
      [['requests', `${DEVICE}.json`], '{ "v": 1, '],
      [[PERSON, 'devices', `${DEVICE}.json`], JSON.stringify({ ...record, statement: { ...statement, issued_at: '2026-12-23T10:00:01Z' } })],
      [[PERSON, 'removals', `${DEVICE}.json`], JSON.stringify(holder)],
      [[PERSON, 'holders', `${DEVICE}.json`], JSON.stringify(makeHolder(OTHER_SEED, DEVICE, T0))],
    ]
    for (const [parts, text] of planted) plant(ws, parts, text)
    const carrier = folderCarrier(ws)
    expect([carrier.writeRequest(request), carrier.writeRecord(record), carrier.writeRemoval(removal), carrier.writeHolder(holder)]).toEqual([
      'written',
      'written',
      'written',
      'written',
    ])
    expect([carrier.request(DEVICE, T0)?.request, carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE), carrier.holder(PERSON, DEVICE)]).toEqual([
      request,
      record,
      removal,
      holder,
    ])
    for (const folder of [['requests'], [PERSON, 'devices'], [PERSON, 'removals'], [PERSON, 'holders']]) {
      expect(readdirSync(at(ws, ...folder))).toEqual([`${DEVICE}.json`])
    }
  })

  it('writes over a file too large to read, and answers a folder in a file’s place as failed', () => {
    const ws = workspace()
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], ' '.repeat(FILE_LIMIT + 1))
    mkdirSync(at(ws, PERSON, 'holders', `${DEVICE}.json`), { recursive: true })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const carrier = folderCarrier(ws)
    expect(carrier.writeRecord(record)).toBe('written')
    expect(carrier.record(PERSON, DEVICE)).toEqual(record)
    expect(carrier.writeHolder(holder)).toBe('failed')
  })

  it('reads a request that ran out as not alive, and an empty folder as holding nothing', () => {
    const ws = workspace()
    const carrier = folderCarrier(ws)
    expect([carrier.persons(), carrier.requestKeys(), carrier.request(DEVICE, T0), carrier.record(PERSON, DEVICE)]).toEqual([[], [], null, null])
    carrier.writeRequest(request)
    expect(carrier.request(DEVICE, T0 + 31 * 60_000)).toEqual({ request, alive: false })
  })

  it('ignores a file whose name disagrees with its content', () => {
    const ws = workspace()
    plant(ws, ['requests', `${ELSEWHERE}.json`], JSON.stringify(request))
    plant(ws, [PERSON, 'devices', `${ELSEWHERE}.json`], JSON.stringify(record))
    plant(ws, [OTHER, 'devices', `${DEVICE}.json`], JSON.stringify(record))
    plant(ws, [OTHER, 'removals', `${DEVICE}.json`], JSON.stringify(removal))
    const carrier = folderCarrier(ws)
    expect(carrier.request(ELSEWHERE, T0)).toBeNull()
    expect(carrier.record(PERSON, ELSEWHERE)).toBeNull()
    expect(carrier.record(OTHER, DEVICE)).toBeNull()
    expect(carrier.removal(OTHER, DEVICE)).toBeNull()
  })

  it('ignores a document whose signature fails, or a removal offered as a record', () => {
    const ws = workspace()
    plant(ws, ['requests', `${DEVICE}.json`], JSON.stringify({ ...request, name: 'Mallory’s laptop' }))
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], JSON.stringify({ ...record, statement: { ...statement, issued_at: '2026-12-23T10:00:01Z' } }))
    plant(ws, [PERSON, 'removals', `${DEVICE}.json`], JSON.stringify({ ...removal, sig: statement.sig }))
    plant(ws, [PERSON, 'devices', `${ELSEWHERE}.json`], JSON.stringify({ ...record, statement: makeRemoval(PERSON_SEED, ELSEWHERE, T0) }))
    const carrier = folderCarrier(ws)
    expect([carrier.request(DEVICE, T0), carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE), carrier.record(PERSON, ELSEWHERE)]).toEqual([
      null,
      null,
      null,
      null,
    ])
  })

  it(`ignores a file larger than ${FILE_LIMIT} bytes, even one that verifies`, () => {
    const ws = workspace()
    const text = JSON.stringify(record)
    // The limit is in bytes: the name's apostrophe takes three.
    const bytes = Buffer.byteLength(text)
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], text + ' '.repeat(FILE_LIMIT + 1 - bytes))
    expect(folderCarrier(ws).record(PERSON, DEVICE)).toBeNull()
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], text + ' '.repeat(FILE_LIMIT - bytes))
    expect(folderCarrier(ws).record(PERSON, DEVICE)).toEqual(record)
  })

  it('ignores a file that is not JSON, a folder in a file’s place, and a link', () => {
    const ws = workspace()
    plant(ws, ['requests', `${DEVICE}.json`], '{ "v": 1, ')
    mkdirSync(at(ws, PERSON, 'devices', `${DEVICE}.json`), { recursive: true })
    const outside = join(ws, 'removal.json')
    writeFileSync(outside, JSON.stringify(removal))
    mkdirSync(at(ws, PERSON, 'removals'), { recursive: true })
    symlinkSync(outside, at(ws, PERSON, 'removals', `${DEVICE}.json`))
    const carrier = folderCarrier(ws)
    expect([carrier.request(DEVICE, T0), carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE)]).toEqual([null, null, null])
  })

  it(`lists at most ${FOLDER_LIMIT} names a folder and ${PERSON_LIMIT} person folders, and only names that are keys`, () => {
    const ws = workspace()
    for (let n = 0; n < FOLDER_LIMIT + 10; n++) plant(ws, ['requests', hexName(n)], '{}')
    plant(ws, [PERSON, 'devices', 'notes.txt'], 'a note')
    plant(ws, [PERSON, 'devices', `${DEVICE.toUpperCase()}.json`], '{}')
    plant(ws, [PERSON, 'devices', `.${DEVICE}.json.icloud`], '')
    for (let n = 0; n < PERSON_LIMIT + 2; n++) mkdirSync(at(ws, hexName(n).slice(0, 64)))
    plant(ws, ['notes'], 'a file in the root')
    const carrier = folderCarrier(ws)
    expect(carrier.requestKeys()).toHaveLength(FOLDER_LIMIT)
    // iCloud's placeholder of a file kept online only names its key, which a read then asks for.
    expect(carrier.recordKeys(PERSON)).toEqual([DEVICE])
    expect(carrier.persons()).toHaveLength(PERSON_LIMIT)
    expect(carrier.persons()).not.toContain('requests')
  })

  it('writes and deletes nothing outside the folder for a key that is not one', () => {
    const ws = workspace()
    const outside = join(ws, 'keep.json')
    writeFileSync(outside, 'kept')
    const carrier = folderCarrier(ws)
    carrier.deleteRequest('../../keep')
    expect(carrier.writeRequest({ ...request, device: '../../keep' })).toBe('failed')
    expect(carrier.writeRemoval({ ...removal, issuer: '..' })).toBe('failed')
    expect(carrier.writeRecord({ ...record, statement: { ...statement, subject: '../x' } })).toBe('failed')
    expect(carrier.recordKeys('..')).toEqual([])
    expect(readFileSync(outside, 'utf8')).toBe('kept')
    expect(existsSync(at(ws))).toBe(false)
  })

  it('answers a write that fails as failed, and logs its code alone', () => {
    const ws = workspace()
    mkdirSync(at(ws, 'requests'), { recursive: true })
    chmodSync(at(ws, 'requests'), 0o500)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      expect(folderCarrier(ws).writeRequest(request)).toBe('failed')
    } finally {
      chmodSync(at(ws, 'requests'), 0o700)
    }
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(DEVICE)
  })
})
