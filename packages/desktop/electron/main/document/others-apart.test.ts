// Which computers in the folder count as apart from this one (backlog #1952): by their facts, or by a log's head,
// whichever sync brought first.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DocumentFolder, type DeviceFile, type LogFile } from './folder.js'
import { othersApart, type OthersFolder } from './others-apart.js'
import type { Heard } from './store.js'

const T = Date.UTC(2026, 10, 5, 12)
const MINE = '11'
const OTHER = '22'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-others-apart-'))
  writeFileSync(join(root, 'home.org'), '')
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const here = (mine: string | null = MINE, heard?: Partial<Heard>, now = T) =>
  othersApart(
    new DocumentFolder(root, 'a'),
    { heard: () => (heard === undefined ? undefined : { size: 0, mtime: 0, offset: 0, folded: 0, ...heard }) },
    { mine, now },
  )
const facts = (more: Partial<DeviceFile> = {}) => {
  new DocumentFolder(root, 'b').writeDevice({ name: 'b', kind: 'desktop', ...more })
}
const log = (seed: string | null) => {
  new DocumentFolder(root, 'b').append([[0, new Uint8Array([1, 2, 3])]], T, 'UTC', seed)
}
const text = (name: string, body: string) => {
  mkdirSync(join(root, '.aleph', 'devices', 'b'), { recursive: true })
  writeFileSync(join(root, '.aleph', 'devices', 'b', name), body)
}

describe('othersApart', () => {
  it('counts nobody alone, or beside a computer of the same seed', () => {
    expect(here()).toBe(false)
    facts({ seed: MINE })
    log(MINE)
    expect(here()).toBe(false)
  })

  it('counts a computer whose facts name another seed, closed and with no base too', () => {
    facts({ seed: OTHER, seededAt: T, seen: 0 })
    expect(here()).toBe(true)
  })

  it('counts a computer by its log, with its facts still to come, or naming this seed already', () => {
    log(OTHER)
    expect(here()).toBe(true)
    facts({ seed: MINE })
    expect(here()).toBe(true)
  })

  it('counts a log for nothing while it holds only its head, as a computer that joined leaves it', () => {
    facts({ seed: MINE })
    log(OTHER)
    const b = new DocumentFolder(root, 'b')
    b.writeFolded(b.logFile(T, 'UTC').path, [], OTHER)
    expect(here()).toBe(false)
  })

  it('counts a phone, facts and logs that name no seed, and a document with none as together', () => {
    facts({ kind: 'phone', seed: OTHER })
    expect(here()).toBe(false)
    facts()
    log(null)
    expect(here()).toBe(false)
    facts({ seed: OTHER })
    expect(here(null)).toBe(false)
  })

  it('counts a computer that joined again until its log is heard as far as its mark', () => {
    facts({ seed: MINE, rejoined: null })
    expect(here(MINE, { offset: 900 }), 'its log still to take what it wrote apart').toBe(true)
    facts({ seed: MINE, rejoined: { day: '2026-11/05', end: 400 } })
    expect(here(), 'its log not here').toBe(true)
    expect(here(MINE, { offset: 16, folded: 1 }), 'the log its join left empty').toBe(true)
    expect(here(MINE, { offset: 399 })).toBe(true)
    expect(here(MINE, { offset: 400 })).toBe(false)
    expect(here(MINE, { offset: 200, folded: 1 }), 'the day folded since, heard whole').toBe(false)
  })

  it('keeps a mark through a read and a write of the facts, and reads no other shape as one', () => {
    facts({ seed: MINE, rejoined: { day: '2026-11/05', end: 400 } })
    expect(new DocumentFolder(root, 'a').readDevice('b')?.rejoined).toEqual({ day: '2026-11/05', end: 400 })
    text('device.json', '{ "name": "b", "kind": "desktop", "rejoined": "soon" }')
    expect(new DocumentFolder(root, 'a').readDevice('b')).toEqual({ name: 'b', kind: 'desktop' })
  })

  it('counts facts that are there and won’t read as apart, until they do', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    text('device.json', '{ "name": "b", "ki')
    expect(here()).toBe(true)
    rmSync(join(root, '.aleph', 'devices', 'b', 'device.json'))
    text('.device.json.icloud', '')
    expect(here()).toBe(true)
    rmSync(join(root, '.aleph', 'devices', 'b', '.device.json.icloud'))
    facts({ seed: MINE })
    expect(here()).toBe(false)
  })
})

const DAY = 24 * 3600 * 1000

/** What the folder tells of one other computer: its facts (null for a file that won't read), its file's times, and its logs. */
interface Told {
  facts?: DeviceFile | null
  /** Its `device.json`: when it was written, and when it last changed on this computer's disk; null for one that gives neither. */
  file?: { written: number; changed: number } | null
  logs?: Array<Partial<LogFile> & { day: string }>
  /** The seed each log names. */
  logSeed?: string
}
const A_LOG = { path: '/gone', size: 400, mtime: T, changedHere: T }
const told = ({ facts = null, file = { written: T, changed: T }, logs = [], logSeed = OTHER }: Told): OthersFolder => ({
  others: () => ['b'],
  readDevice: () => facts,
  hasFacts: () => true,
  deviceTimes: () => file,
  logs: () => logs.map((l) => ({ ...A_LOG, ...l })),
  logHead: () => ({ folded: false, seed: logSeed }),
})
/** Whether Clean up waits for that computer at `now`, this one having heard none of its logs. */
const waits = (t: Told, now: number) => othersApart(told(t), { heard: () => undefined }, { mine: MINE, now })
const named = (more: Partial<DeviceFile> = {}): DeviceFile => ({ name: 'b', kind: 'desktop', seed: OTHER, seen: 0, ...more })

describe('how long a computer that is apart holds Clean up (#1430)', () => {
  const ways: Array<[string, Told]> = [
    ['its facts naming another seed', { facts: named() }],
    ['a log of its naming another seed', { facts: named({ seed: MINE }), logs: [{ day: '2026-11/04' }] }],
    ['joined again, its log still to take what it wrote apart', { facts: named({ seed: MINE, rejoined: null }) }],
    ['joined again, its log not heard', { facts: named({ seed: MINE, rejoined: { day: '2026-11/04', end: 400 } }) }],
    ['facts that won’t read', { facts: null }],
  ]

  it.each(ways)('waits 90 days after it was last seen, and again once it is seen: %s', (_, way) => {
    expect(waits(way, T + 89 * DAY)).toBe(true)
    expect(waits(way, T + 91 * DAY)).toBe(false)
    const back = T + 200 * DAY
    expect(waits({ ...way, file: { written: back, changed: back } }, back + DAY), 'seen again').toBe(true)
  })

  it('takes the latest sign of it, whichever file carries it', () => {
    const now = T + 200 * DAY
    const lately = now - DAY
    const old = { facts: named(), logs: [{ day: '2026-11/04' }] }
    expect(waits(old, now)).toBe(false)
    expect(waits({ ...old, facts: named({ seen: lately }) }, now), 'its last run').toBe(true)
    expect(waits({ ...old, facts: named({ used: lately }) }, now), 'its last write').toBe(true)
    expect(waits({ ...old, file: { written: lately, changed: T } }, now), 'its facts written').toBe(true)
    expect(waits({ ...old, file: { written: T, changed: lately } }, now), 'its facts arrived').toBe(true)
    expect(waits({ ...old, logs: [{ day: '2026-11/04', mtime: lately }] }, now), 'a log written').toBe(true)
    expect(waits({ ...old, logs: [{ day: '2026-11/04', changedHere: lately }] }, now), 'a log arrived').toBe(true)
    const kept = { day: '2027-05/22', size: 0, mtime: 0, changedHere: 0, away: 'icloud' }
    expect(waits({ ...old, logs: [kept] }, now), 'a log kept online only, by its day').toBe(true)
  })

  it('counts from the day its files came where its own clock is wrong', () => {
    const [behind, ahead] = [T - 400 * DAY, T + 4000 * DAY]
    for (const clock of [behind, ahead]) {
      const t = { facts: named({ seen: clock, used: clock }), file: { written: clock, changed: T }, logs: [{ day: '2099-01/01', mtime: clock }] }
      expect(waits(t, T + 89 * DAY)).toBe(true)
      expect(waits(t, T + 91 * DAY)).toBe(false)
    }
  })

  it('waits where no time tells: a file that came at a time still ahead, or gives none', () => {
    const now = T + 200 * DAY
    expect(waits({ facts: named(), file: { written: T, changed: now + DAY } }, now), 'its facts').toBe(true)
    expect(waits({ facts: named(), logs: [{ day: '2026-11/04', changedHere: now + DAY }] }, now), 'a log').toBe(true)
    expect(waits({ facts: null, file: null, logs: [{ day: '2026-11/04' }] }, now), 'its facts kept online only').toBe(true)
    expect(waits({ facts: named(), file: { written: 0, changed: 0 } }, now), 'no time at all').toBe(true)
  })

  it('never waits for a phone', () => {
    expect(waits({ facts: named({ kind: 'phone' }) }, T)).toBe(false)
  })

  it('takes a log of a join as gone into the base only once 90 days passed on that computer’s clock, and the log is gone', () => {
    const now = T + 200 * DAY
    const rejoined = { day: '2026-11/05', end: 400 }
    const seen = (at: number, logs: Told['logs'] = []): Told => ({
      facts: named({ seed: MINE, seen: at, rejoined }),
      file: { written: at, changed: now },
      logs,
      logSeed: MINE,
    })
    expect(waits(seen(T + 91 * DAY), now)).toBe(false)
    expect(waits(seen(0, [{ day: '2027-05/20', changedHere: now }]), now), 'closed since: its newest log tells').toBe(false)
    expect(waits(seen(T + DAY), now), 'its clock is behind, and it joined yesterday').toBe(true)
    expect(waits(seen(T + 91 * DAY, [{ day: '2026-11/05', size: 16, changedHere: now }]), now), 'the log its join left empty is still here').toBe(true)
  })

  it('reads the times from the folder: its files’ own, and when they came here', () => {
    facts({ seed: OTHER, seen: 0 })
    log(OTHER)
    const b = new DocumentFolder(root, 'b')
    const came = Date.now()
    // A sync service, or a restored backup, sets the time a file was written to an old one.
    const old = new Date(came - 400 * DAY)
    for (const path of [join(b.deviceDir, 'device.json'), b.logFile(T, 'UTC').path]) utimesSync(path, old, old)
    expect(here(MINE, undefined, came + 89 * DAY)).toBe(true)
    expect(here(MINE, undefined, came + 91 * DAY)).toBe(false)
  })
})
