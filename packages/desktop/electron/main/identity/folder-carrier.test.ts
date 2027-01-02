import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeviceApproval, DeviceRecord, DeviceRequest, PublicKeyHex, SignedProfile } from '@aleph/shared'
import { makeDeviceStatement, makeHolder, makeProfile, makeRemoval, makeRequest, publicKeyOf, requestWordOf, sealPersonKey, signProfile } from '@aleph/identity'
import { ASK_BUDGET, folderCarrier, NAME_BUDGET, READ_BUDGET } from './folder-carrier'
import { FILE_LIMIT } from './folder-file'
import { closeScans, keptScans } from './folder-scan'
import { placeholderOf } from '../../../test-support/icloud-placeholders.js'

// What the carrier asks of the system about files kept online only: iCloud is
// never really asked, and each judgement of a file's flags is counted.
const system = vi.hoisted(() => ({ asked: [] as string[], judged: 0 }))
vi.mock('../platform.js', async (original) => {
  const real = await original<typeof import('../platform.js')>()
  return {
    ...real,
    askCloudForFile: (...files: string[]) => {
      system.asked.push(...files)
    },
    isOnlineOnly: (file: string) => {
      system.judged += 1
      return real.isOnlineOnly(file)
    },
  }
})

// Each path the carrier examines and each file it reads, in order.
const files = vi.hoisted(() => ({ examined: [] as string[], read: [] as string[] }))
vi.mock('./folder-file.js', async (original) => {
  const real = await original<typeof import('./folder-file.js')>()
  return {
    ...real,
    fileAt: (path: string) => {
      files.examined.push(path)
      return real.fileAt(path)
    },
    readFileAt: (path: string) => {
      files.read.push(path)
      return real.readFileAt(path)
    },
  }
})

// Fixed test values: hashes of fixed texts, never a real key.
const seedOfText = (text: string): Uint8Array => new Uint8Array(createHash('sha256').update(text).digest())
const PERSON_SEED = seedOfText('aleph test person 1')
const OTHER_SEED = seedOfText('aleph test person 2')
const DEVICE_SEED = seedOfText('aleph test device 1')
const CODE = seedOfText('aleph test code key')
const PERSON = publicKeyOf(PERSON_SEED)
const OTHER = publicKeyOf(OTHER_SEED)
const DEVICE = publicKeyOf(DEVICE_SEED)
const ELSEWHERE_SEED = seedOfText('aleph test device 2')
const ELSEWHERE = publicKeyOf(ELSEWHERE_SEED)
const T0 = Date.parse('2026-12-23T10:00:00Z')

const statement = makeDeviceStatement(PERSON_SEED, DEVICE, T0)
const record: DeviceRecord = { v: 1, statement, name: 'Bea’s laptop', platform: 'mac', seal: null }
/** The record with the person's key sealed for its device, as an approval carries it. */
const approval: DeviceApproval = { ...record, key: sealPersonKey(PERSON_SEED, DEVICE) }
const removal = makeRemoval(PERSON_SEED, DEVICE, T0)
const holder = makeHolder(PERSON_SEED, DEVICE, T0)
const request: DeviceRequest = makeRequest(DEVICE_SEED, CODE, { name: 'Bea’s laptop', platform: 'mac' }, T0)
/** The word the device's request is filed under, and another word. */
const WORD = requestWordOf(DEVICE)
const OTHER_WORD = WORD === 'zoo' ? 'abandon' : 'zoo'

/** A request of another device whose word is the device's own: about 2,048 keys are tried. */
function sameWordRequest(): DeviceRequest {
  for (let n = 0; n < 50_000; n++) {
    const seed = seedOfText(`aleph test same word ${n}`)
    if (requestWordOf(publicKeyOf(seed)) === WORD) return makeRequest(seed, CODE, { name: 'Mallory’s laptop', platform: 'mac' }, T0)
  }
  throw new Error('no key with the word')
}

const roots: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  system.asked.length = 0
  system.judged = 0
  files.examined.length = 0
  files.read.length = 0
  closeScans()
  expect(keptScans()).toBe(0)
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

    expect(carrier.listPersons()).toEqual([PERSON])
    expect(carrier.listRecords(PERSON)).toEqual([record])
    expect(carrier.approval(DEVICE)).toBeNull()
    expect(readdirSync(at(ws, 'requests'))).toEqual([`${WORD}.json`])
    expect(carrier.requestAt(WORD, T0)).toEqual({ request, alive: true })
    expect(carrier.requestAt(OTHER_WORD, T0)).toBeNull()
    expect(carrier.record(PERSON, DEVICE)).toEqual(record)
    expect(carrier.removal(PERSON, DEVICE)).toEqual(removal)
    expect(carrier.holder(PERSON, DEVICE)).toEqual(holder)
    expect(carrier.removal(PERSON, ELSEWHERE)).toBeNull()
    carrier.deleteRequest(DEVICE)
    expect(carrier.requestAt(WORD, T0)).toBeNull()
    expect(carrier.complete()).toBe(true)
  })

  it('writes over a file that holds no valid document, staged and renamed, and leaves nothing beside it', () => {
    const ws = workspace()
    const planted: Array<[string[], string]> = [
      [['requests', `${WORD}.json`], '{ "v": 1, '],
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
    expect([carrier.requestAt(WORD, T0)?.request, carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE), carrier.holder(PERSON, DEVICE)]).toEqual([
      request,
      record,
      removal,
      holder,
    ])
    expect(readdirSync(at(ws, 'requests'))).toEqual([`${WORD}.json`])
    for (const folder of [
      [PERSON, 'devices'],
      [PERSON, 'removals'],
      [PERSON, 'holders'],
    ]) {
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
    expect([carrier.listPersons(), carrier.requestAt(WORD, T0), carrier.record(PERSON, DEVICE)]).toEqual([[], null, null])
    carrier.writeRequest(request)
    expect(carrier.requestAt(WORD, T0 + 31 * 60_000)).toEqual({ request, alive: false })
  })

  it('ignores a file whose name disagrees with its content', () => {
    const ws = workspace()
    plant(ws, ['requests', `${OTHER_WORD}.json`], JSON.stringify(request))
    plant(ws, [PERSON, 'devices', `${ELSEWHERE}.json`], JSON.stringify(record))
    plant(ws, [OTHER, 'devices', `${DEVICE}.json`], JSON.stringify(record))
    plant(ws, [OTHER, 'removals', `${DEVICE}.json`], JSON.stringify(removal))
    const carrier = folderCarrier(ws)
    expect(carrier.requestAt(OTHER_WORD, T0)).toBeNull()
    expect(carrier.record(PERSON, ELSEWHERE)).toBeNull()
    expect(carrier.record(OTHER, DEVICE)).toBeNull()
    expect(carrier.removal(OTHER, DEVICE)).toBeNull()
  })

  it('ignores a document whose signature fails, or a removal offered as a record', () => {
    const ws = workspace()
    plant(ws, ['requests', `${WORD}.json`], JSON.stringify({ ...request, name: 'Mallory’s laptop' }))
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], JSON.stringify({ ...record, statement: { ...statement, issued_at: '2026-12-23T10:00:01Z' } }))
    plant(ws, [PERSON, 'removals', `${DEVICE}.json`], JSON.stringify({ ...removal, sig: statement.sig }))
    plant(ws, [PERSON, 'devices', `${ELSEWHERE}.json`], JSON.stringify({ ...record, statement: makeRemoval(PERSON_SEED, ELSEWHERE, T0) }))
    const carrier = folderCarrier(ws)
    expect([carrier.requestAt(WORD, T0), carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE), carrier.record(PERSON, ELSEWHERE)]).toEqual([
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
    plant(ws, ['requests', `${WORD}.json`], '{ "v": 1, ')
    mkdirSync(at(ws, PERSON, 'devices', `${DEVICE}.json`), { recursive: true })
    const outside = join(ws, 'removal.json')
    writeFileSync(outside, JSON.stringify(removal))
    mkdirSync(at(ws, PERSON, 'removals'), { recursive: true })
    symlinkSync(outside, at(ws, PERSON, 'removals', `${DEVICE}.json`))
    const carrier = folderCarrier(ws)
    expect([carrier.requestAt(WORD, T0), carrier.record(PERSON, DEVICE), carrier.removal(PERSON, DEVICE)]).toEqual([null, null, null])
  })

  it('lists only names that are keys, and person folders only where a folder’s name is a key', () => {
    const ws = workspace()
    plant(ws, [PERSON, 'devices', 'notes.txt'], 'a note')
    plant(ws, [PERSON, 'devices', `${DEVICE.toUpperCase()}.json`], '{}')
    plant(ws, [PERSON, 'devices', `.${DEVICE}.json.icloud`], '')
    plant(ws, ['notes'], 'a file in the root')
    plant(ws, [OTHER], 'a file named like a person')
    const carrier = folderCarrier(ws)
    // iCloud's placeholder of a file kept online only names its key, and its read asks for it and finds nothing yet.
    expect(carrier.listRecords(PERSON)).toEqual([])
    expect(carrier.listPersons()).toEqual([PERSON])
  })

  // A document under iCloud's placeholder (macOS 13) or Nextcloud's (#1942) is away: examined at its own path, never
  // read, and asked for only from iCloud. A hidden `.<key>.json` with no suffix is no placeholder, and no document.
  for (const service of ['iCloud', 'Nextcloud'] as const) {
    it(`takes a record under ${service}’s placeholder as away, ${service === 'iCloud' ? 'asks iCloud for it' : 'asks no one for it'}, and a stray hidden .<key>.json as no document`, async () => {
      const ws = workspace()
      const path = at(ws, PERSON, 'devices', `${DEVICE}.json`)
      mkdirSync(join(path, '..'), { recursive: true })
      writeFileSync(placeholderOf(path, service), ' ')
      plant(ws, [PERSON, 'devices', `.${ELSEWHERE}.json`], JSON.stringify(record))
      expect(folderCarrier(ws).listRecords(PERSON)).toEqual([])
      expect(files.examined).toContain(path)
      expect(files.examined.some((examined) => examined.includes(ELSEWHERE))).toBe(false)
      expect(files.read).toEqual([])
      await new Promise((settle) => setTimeout(settle, 0))
      expect(system.asked).toEqual(service === 'iCloud' ? [path] : [])
    })
  }

  it(`reads at most ${READ_BUDGET} files a pass that it has not read at their present stat, and reads one again once it changes`, () => {
    const ws = workspace()
    for (let n = 0; n < READ_BUDGET + 10; n++) plant(ws, [PERSON, 'devices', hexName(n)], '{}')
    const first = folderCarrier(ws)
    expect(first.listRecords(PERSON)).toEqual([])
    expect(first.complete()).toBe(false)
    const second = folderCarrier(ws)
    second.listRecords(PERSON)
    expect(second.complete()).toBe(true)
    // Unchanged, the junk costs a stat each and no read, so a new record is read at once.
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], JSON.stringify(record))
    const third = folderCarrier(ws)
    expect(third.listRecords(PERSON)).toEqual([record])
    expect(third.complete()).toBe(true)
    // A file that changes is read again: here it stops verifying.
    plant(ws, [PERSON, 'devices', `${DEVICE}.json`], JSON.stringify({ ...record, name: 'x'.repeat(65) }))
    expect(folderCarrier(ws).listRecords(PERSON)).toEqual([])
  })

  it(`examines at most ${NAME_BUDGET} names a pass, says when it stopped short, and still answers a lookup by path`, () => {
    const ws = workspace()
    for (let n = 0; n < NAME_BUDGET + 1; n++) mkdirSync(at(ws, hexName(n).slice(0, 64)), { recursive: true })
    folderCarrier(ws).writeRecord(record)
    const carrier = folderCarrier(ws)
    expect(carrier.listPersons()).toHaveLength(NAME_BUDGET)
    expect(carrier.complete()).toBe(false)
    expect(carrier.record(PERSON, DEVICE)).toEqual(record)
    expect(carrier.removal(PERSON, DEVICE)).toBeNull()
  })

  it('examines each of 10,000 names in a person’s devices once, over 3 passes that go on where the last one stopped', () => {
    const ws = workspace()
    // Folders named like documents: each is examined, and none needs a read.
    for (let n = 0; n < 10_000; n++) mkdirSync(at(ws, PERSON, 'devices', hexName(n)), { recursive: true })
    folderCarrier(ws).writeRecord(record)
    files.examined.length = 0
    const found: DeviceRecord[] = []
    for (let pass = 0; pass < 3; pass++) {
      const carrier = folderCarrier(ws)
      found.push(...carrier.newRecords(PERSON))
      expect(carrier.complete()).toBe(pass === 2)
    }
    const examined = files.examined.filter((path) => path.startsWith(at(ws, PERSON, 'devices')))
    expect(examined).toHaveLength(10_001)
    expect(new Set(examined).size).toBe(10_001)
    expect(found).toEqual([record])
    expect(keptScans()).toBe(0)
  })

  it(`hands an entry it can't read in this pass to the next: ${READ_BUDGET + 10} files that need a read are read in two passes`, () => {
    const ws = workspace()
    for (let n = 0; n < READ_BUDGET + 10; n++) plant(ws, [PERSON, 'devices', hexName(n)], '{}')
    const first = folderCarrier(ws)
    expect(first.newRecords(PERSON)).toEqual([])
    expect(first.complete()).toBe(false)
    const readFirst = files.read.splice(0)
    const lastOfFirst = files.examined.splice(0).at(-1)
    expect(readFirst).toHaveLength(READ_BUDGET)
    const second = folderCarrier(ws)
    second.newRecords(PERSON)
    expect(second.complete()).toBe(true)
    expect(files.examined[0]).toBe(lastOfFirst)
    expect(new Set([...readFirst, ...files.read]).size).toBe(READ_BUDGET + 10)
  })

  it('lists a person’s removals the same way, whether or not their devices are known', () => {
    const ws = workspace()
    const carrier = folderCarrier(ws)
    carrier.writeRemoval(removal)
    expect(folderCarrier(ws).newRemovals(PERSON)).toEqual([removal])
    expect(folderCarrier(ws).newRemovals(OTHER)).toEqual([])
  })

  it('keeps no listing once it ends, after closeScans, or once a carrier is made for another folder', () => {
    const ws = workspace()
    for (let n = 0; n < NAME_BUDGET + 10; n++) mkdirSync(at(ws, PERSON, 'removals', hexName(n)), { recursive: true })
    folderCarrier(ws).newRemovals(PERSON)
    expect(keptScans()).toBe(1)
    folderCarrier(ws).newRemovals(PERSON)
    expect(keptScans()).toBe(0)
    folderCarrier(ws).newRemovals(PERSON)
    expect(keptScans()).toBe(1)
    closeScans()
    expect(keptScans()).toBe(0)
    folderCarrier(ws).newRemovals(PERSON)
    expect(keptScans()).toBe(1)
    folderCarrier(workspace())
    expect(keptScans()).toBe(0)
  })

  it('finds the approval of a device by its path, whatever the root holds, after the listings used the allowance', () => {
    const ws = workspace()
    for (let n = 0; n < NAME_BUDGET + 10; n++) mkdirSync(at(ws, hexName(n).slice(0, 64)), { recursive: true })
    const carrier = folderCarrier(ws)
    expect(carrier.writeApproval(approval)).toBe('written')
    carrier.listPersons()
    expect(carrier.complete()).toBe(false)
    expect([carrier.approval(DEVICE), carrier.approval(ELSEWHERE)]).toEqual([approval, null])
    carrier.deleteApproval(DEVICE)
    expect(carrier.approval(DEVICE)).toBeNull()
  })

  it('writes an approval over one of another person’s at its path, and leaves its own person’s', () => {
    const ws = workspace()
    const others: DeviceApproval = {
      ...record,
      statement: makeDeviceStatement(OTHER_SEED, DEVICE, T0),
      name: 'Mallory’s laptop',
      key: sealPersonKey(OTHER_SEED, DEVICE),
    }
    plant(ws, ['approvals', `${DEVICE}.json`], JSON.stringify(others))
    const carrier = folderCarrier(ws)
    // Any reader takes an approval of the device by any person: the waiting computer can't know which yet.
    expect(carrier.approval(DEVICE)).toEqual(others)
    expect(carrier.writeApproval(approval)).toBe('written')
    expect(carrier.approval(DEVICE)).toEqual(approval)
    const later: DeviceApproval = { ...approval, statement: makeDeviceStatement(PERSON_SEED, DEVICE, T0 + 1000) }
    expect(carrier.writeApproval(later)).toBe('exists')
    expect(carrier.approval(DEVICE)).toEqual(approval)
  })

  it.each([
    ['no key', record],
    ['a key that is no box', { ...record, key: 'a'.repeat(124) }],
    ['a key of another type', { ...record, key: 92 }],
  ])('reads a record with %s at an approval’s path as no approval, and writes one over it', (_, planted) => {
    const ws = workspace()
    plant(ws, ['approvals', `${DEVICE}.json`], JSON.stringify(planted))
    const carrier = folderCarrier(ws)
    expect(carrier.approval(DEVICE)).toBeNull()
    expect(carrier.writeApproval(approval)).toBe('written')
    expect(carrier.approval(DEVICE)).toEqual(approval)
  })

  it('writes and deletes nothing outside the folder for a key that is not one', () => {
    const ws = workspace()
    const outside = join(ws, 'keep.json')
    writeFileSync(outside, 'kept')
    const carrier = folderCarrier(ws)
    carrier.deleteRequest('../../keep')
    carrier.deleteApproval('../../keep')
    expect(carrier.requestAt('../../keep', T0)).toBeNull()
    expect(carrier.writeApproval({ ...approval, statement: { ...statement, subject: '../../keep' } })).toBe('failed')
    expect(carrier.writeRequest({ ...request, device: '../../keep' })).toBe('failed')
    expect(carrier.writeRemoval({ ...removal, issuer: '..' })).toBe('failed')
    expect(carrier.writeRecord({ ...record, statement: { ...statement, subject: '../x' } })).toBe('failed')
    expect(carrier.listRecords('..')).toEqual([])
    expect(readFileSync(outside, 'utf8')).toBe('kept')
    expect(existsSync(at(ws))).toBe(false)
  })

  it('writes a request over another device’s request filed under the same word, and deletes only its own', () => {
    const ws = workspace()
    const other = sameWordRequest()
    const carrier = folderCarrier(ws)
    expect(carrier.writeRequest(other)).toBe('written')
    expect(carrier.requestAt(WORD, T0)?.request).toEqual(other)
    // The device's request takes the path; once there, another write leaves it.
    expect(carrier.writeRequest(request)).toBe('written')
    expect(carrier.writeRequest(request)).toBe('exists')
    expect(carrier.requestAt(WORD, T0)?.request).toEqual(request)
    // A device's delete leaves another's request at its word.
    carrier.deleteRequest(other.device)
    expect(carrier.requestAt(WORD, T0)?.request).toEqual(request)
    carrier.deleteRequest(DEVICE)
    expect(readdirSync(at(ws, 'requests'))).toEqual([])
  })

  it('looks a request up only at a word of the list, and examines no path for other text', () => {
    const ws = workspace()
    folderCarrier(ws).writeRequest(request)
    files.examined.length = 0
    const carrier = folderCarrier(ws)
    for (const word of ['../requests/x', WORD.toUpperCase(), `${WORD}.json`, DEVICE, '']) expect(carrier.requestAt(word, T0)).toBeNull()
    expect(files.examined).toEqual([])
    expect(carrier.requestAt(WORD, T0)?.request).toEqual(request)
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

  it('never writes through a link planted at the staged name a write over a bad file once used', () => {
    const ws = workspace()
    const path = at(ws, PERSON, 'removals', `${DEVICE}.json`)
    plant(ws, [PERSON, 'removals', `${DEVICE}.json`], '{ "not": "a removal" }')
    // A file outside the identity folder that the user can write to.
    const target = join(ws, 'kept.txt')
    writeFileSync(target, 'kept')
    symlinkSync(target, `${path}.${process.pid}.writing`)
    const carrier = folderCarrier(ws)
    expect(carrier.writeRemoval(removal)).toBe('written')
    expect(readFileSync(target, 'utf8')).toBe('kept')
    expect(carrier.removal(PERSON, DEVICE)).toEqual(removal)
  })

  for (const level of ['person', 'devices'] as const) {
    it(`writes nothing when the ${level} folder is a link to a folder outside the workspace`, () => {
      const ws = workspace()
      const outside = mkdtempSync(join(tmpdir(), 'aleph-identity-outside-'))
      roots.push(outside)
      const link = level === 'person' ? at(ws, PERSON) : at(ws, PERSON, 'devices')
      mkdirSync(join(link, '..'), { recursive: true })
      symlinkSync(outside, link)
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      expect(folderCarrier(ws).writeRecord(record)).toBe('failed')
      expect(readdirSync(outside)).toEqual([])
    })
  }

  it(`asks for at most ${ASK_BUDGET} planted placeholders a pass, and for one at a known removal’s path in the same pass`, async () => {
    const ws = workspace()
    for (let n = 0; n < 1000; n++) plant(ws, [PERSON, 'devices', `.${hexName(n)}.icloud`], '')
    plant(ws, [PERSON, 'removals', `.${DEVICE}.json.icloud`], '')
    const carrier = folderCarrier(ws)
    expect(carrier.listRecords(PERSON)).toEqual([])
    expect(carrier.removal(PERSON, DEVICE)).toBeNull()
    // The files asked for in one turn are sent together once it ends.
    await new Promise((settle) => setTimeout(settle, 0))
    expect(system.asked.length).toBeLessThanOrEqual(ASK_BUDGET + 1)
    expect(system.asked).toContain(at(ws, PERSON, 'removals', `${DEVICE}.json`))
    expect(carrier.complete()).toBe(false)
    // Asked once, a file is not asked for again within the minute.
    folderCarrier(ws).removal(PERSON, DEVICE)
    await new Promise((settle) => setTimeout(settle, 0))
    expect(system.asked.filter((file) => file.includes('removals'))).toHaveLength(1)
  })

  it.skipIf(process.platform !== 'darwin')(`asks the system about at most ${ASK_BUDGET} planted sparse files a pass`, () => {
    const ws = workspace()
    for (let n = 0; n < 100; n++) {
      plant(ws, [PERSON, 'devices', hexName(n)], '')
      truncateSync(at(ws, PERSON, 'devices', hexName(n)), 600)
    }
    const carrier = folderCarrier(ws)
    expect(carrier.listRecords(PERSON)).toEqual([])
    expect(system.judged).toBeLessThanOrEqual(ASK_BUDGET)
    expect(carrier.complete()).toBe(false)
  })
})

describe('the display name’s card in the folder', () => {
  /** A card of `author`'s, signed by `deviceSeed`'s device under the statement `person` made of it. */
  function cardOf(author: PublicKeyHex, personSeed: Uint8Array, deviceSeed: Uint8Array, name: string, issuedAt: number): SignedProfile {
    const device = publicKeyOf(deviceSeed)
    return signProfile(makeProfile({ author, name, issuedAt }), deviceSeed, { device, statement: makeDeviceStatement(personSeed, device, T0) })
  }
  const first = cardOf(PERSON, PERSON_SEED, DEVICE_SEED, 'Bea Costa', T0)
  const later = cardOf(PERSON, PERSON_SEED, DEVICE_SEED, 'Bea C.', T0 + 60_000)

  it('writes a card under its author and reads it back, writes a later card over an earlier one, and never the reverse', () => {
    const ws = workspace()
    expect(folderCarrier(ws).profile(PERSON, [])).toBeNull()
    expect(folderCarrier(ws).writeProfile(first, [])).toBe('written')
    expect(folderCarrier(ws).profile(PERSON, [])).toEqual(first)
    expect(folderCarrier(ws).writeProfile(first, [])).toBe('exists')
    expect(folderCarrier(ws).writeProfile(later, [])).toBe('written')
    expect(folderCarrier(ws).profile(PERSON, [])).toEqual(later)
    expect(folderCarrier(ws).writeProfile(first, [])).toBe('exists')
    expect(folderCarrier(ws).profile(PERSON, [])).toEqual(later)
    // Written over through a staged file renamed into place, which leaves nothing beside it.
    expect(readdirSync(at(ws, PERSON))).toEqual(['profile.json'])
  })

  it(`reads no card that is another person’s, whose signature fails, or that is over ${FILE_LIMIT} bytes, and writes over each`, () => {
    const ws = workspace()
    const others = cardOf(OTHER, OTHER_SEED, ELSEWHERE_SEED, 'Mallory', T0 + 120_000)
    const text = JSON.stringify(first)
    for (const planted of [
      JSON.stringify(others),
      JSON.stringify({ ...later, profile: { ...later.profile, name: 'Mallory' } }),
      text + ' '.repeat(FILE_LIMIT),
    ]) {
      plant(ws, [PERSON, 'profile.json'], planted)
      expect(folderCarrier(ws).profile(PERSON, [])).toBeNull()
      expect(folderCarrier(ws).writeProfile(first, [])).toBe('written')
      expect(folderCarrier(ws).profile(PERSON, [])).toEqual(first)
    }
  })

  it('reads no card whose signer the removals name, and writes an earlier card over it', () => {
    const ws = workspace()
    const fromElsewhere = cardOf(PERSON, PERSON_SEED, ELSEWHERE_SEED, 'Bea Costa', T0)
    expect(folderCarrier(ws).writeProfile(later, [])).toBe('written')
    expect(folderCarrier(ws).profile(PERSON, [removal])).toBeNull()
    expect(folderCarrier(ws).writeProfile(fromElsewhere, [])).toBe('exists')
    expect(folderCarrier(ws).writeProfile(fromElsewhere, [removal])).toBe('written')
    expect(folderCarrier(ws).profile(PERSON, [removal])).toEqual(fromElsewhere)
  })

  it('reads and writes nothing outside the folder for an author that is not a key', () => {
    const ws = workspace()
    expect(folderCarrier(ws).profile('..', [])).toBeNull()
    expect(folderCarrier(ws).writeProfile({ ...first, profile: { ...first.profile, author: '..' } }, [])).toBe('failed')
    expect(existsSync(at(ws))).toBe(false)
  })
})
