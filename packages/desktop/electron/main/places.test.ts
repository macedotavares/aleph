// Where rows are made, on this Mac (`places.ts`): a reading kept ten minutes
// and forgotten when the setting goes off, the rows a gesture made stamped
// with the place they were made in, and Nominatim's answers read into a
// street, a neighbourhood, a city and a country. The lookup is a fake
// `net.fetch`; its clock is faked too, for the second Nominatim asks between
// requests.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME, SOURCE } from '../../test-support/writer-workspace.js'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { createBlock } from './services/block-edits.js'
import type { Ctx } from './services/context.js'
import { madeIn } from './services/places.js'
import { positionAfterLast } from './services/positions.js'
import { preferenceStore } from './preferences.js'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn<(url: string, init?: { headers?: Record<string, string> }) => Promise<Response>>() }))

vi.mock('electron', () => ({ net: { fetch: fetchMock }, app: { getLocale: () => 'pt-PT' } }))

const { MAKES_ROWS, Places, lookupCentre, lookupPlace } = await import('./places.js')

const READING = { lat: 38.7486, lon: -9.1452, accuracy: 20 }
const ALEPH_PLACES_URL = 'https://places.test'

/** What Nominatim answers next: a body, or a status that refuses. */
function answer(body: unknown, status = 200): void {
  fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(body), { status })))
}
const askedUrl = (call = 0) => new URL(fetchMock.mock.calls[call]?.[0] ?? '')

// Each case starts an hour on, past the turn the last one's requests took.
let clock = Date.parse('2026-12-01T10:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  clock += 3_600_000
  vi.setSystemTime(clock)
  fetchMock.mockReset()
  vi.stubEnv('ALEPH_PLACES_URL', ALEPH_PLACES_URL)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the lookup of a place', () => {
  it('asks Nominatim at the reading, in the system’s language, at the zoom of the precision', async () => {
    answer({ address: {} })
    const zooms: Record<string, string | null> = {}
    for (const precision of ['address', 'neighbourhood', 'city'] as const) {
      await lookupPlace(READING, precision)
      zooms[precision] = askedUrl(fetchMock.mock.calls.length - 1).searchParams.get('zoom')
      vi.advanceTimersByTime(2_000)
    }
    expect(zooms).toEqual({ address: '18', neighbourhood: '16', city: '10' })
    const url = askedUrl(0)
    expect(url.origin).toBe(ALEPH_PLACES_URL)
    expect(url.pathname).toBe('/reverse')
    expect(url.searchParams.get('lat')).toBe('38.7486')
    expect(url.searchParams.get('lon')).toBe('-9.1452')
    expect(url.searchParams.get('addressdetails')).toBe('1')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ headers: { 'User-Agent': 'Aleph', 'Accept-Language': 'pt-PT' } })
  })

  it('reads the answer into a street with its number, a neighbourhood, a city and a country', async () => {
    answer({ address: { road: 'Rua das Flores', house_number: '12', neighbourhood: 'Baixa', city: 'Porto', country: 'Portugal' } })
    expect(await lookupPlace(READING, 'address')).toEqual({ address: 'Rua das Flores 12', neighbourhood: 'Baixa', city: 'Porto', country: 'Portugal' })
  })

  it('names a street without a number, and leaves out what the answer does not hold', async () => {
    answer({ address: { road: 'Rua das Flores' } })
    expect(await lookupPlace(READING, 'address')).toEqual({ address: 'Rua das Flores' })
    vi.advanceTimersByTime(2_000)
    answer({})
    expect(await lookupPlace(READING, 'address')).toEqual({})
  })

  it('takes the neighbourhood from its other names, in order, and the city from a town, a village or a municipality', async () => {
    const asked = async (address: Record<string, string>) => {
      answer({ address })
      vi.advanceTimersByTime(2_000)
      return lookupPlace(READING, 'city')
    }
    expect(await asked({ suburb: 'S', quarter: 'Q', city_district: 'D' })).toEqual({ neighbourhood: 'S' })
    expect(await asked({ quarter: 'Q', city_district: 'D' })).toEqual({ neighbourhood: 'Q' })
    expect(await asked({ city_district: 'D' })).toEqual({ neighbourhood: 'D' })
    expect(await asked({ neighbourhood: 'N', suburb: 'S' })).toEqual({ neighbourhood: 'N' })
    expect(await asked({ town: 'T', village: 'V', municipality: 'M' })).toEqual({ city: 'T' })
    expect(await asked({ village: 'V', municipality: 'M' })).toEqual({ city: 'V' })
    expect(await asked({ municipality: 'M' })).toEqual({ city: 'M' })
    expect(await asked({ city: 'C', town: 'T' })).toEqual({ city: 'C' })
  })

  it('fails with the status when Nominatim refuses', async () => {
    answer({}, 429)
    await expect(lookupPlace(READING, 'city')).rejects.toThrow('the lookup answered 429')
  })

  it('waits its turn: a second request goes out a second and a tenth after the first', async () => {
    answer({ address: {} })
    await lookupPlace(READING, 'city')
    const second = lookupPlace(READING, 'city')
    await vi.advanceTimersByTimeAsync(1_099)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await second
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('the centre of a place', () => {
  it('is the point Nominatim names for the grain, read from its text', async () => {
    answer({ lat: '41.1496', lon: '-8.6109' })
    expect(await lookupCentre(READING, 'city')).toEqual({ lat: 41.1496, lon: -8.6109 })
    expect(askedUrl().searchParams.get('zoom')).toBe('10')
    expect(askedUrl().searchParams.has('addressdetails')).toBe(false)
  })

  it('asks at the zoom of the grain, the widest for a country', async () => {
    answer({ lat: 39.5, lon: -8 })
    expect(await lookupCentre(READING, 'country')).toEqual({ lat: 39.5, lon: -8 })
    expect(askedUrl().searchParams.get('zoom')).toBe('3')
  })

  it('is null when Nominatim refuses, names no point, or names one that is no number', async () => {
    answer({ lat: '41.1496', lon: '-8.6109' }, 500)
    expect(await lookupCentre(READING, 'city')).toBeNull()
    for (const body of [{}, { lat: '41.1' }, { lon: '-8.6' }, { lat: 'north', lon: 'west' }]) {
      answer(body)
      vi.advanceTimersByTime(2_000)
      expect(await lookupCentre(READING, 'city')).toBeNull()
    }
  })

  it('keeps a point on the equator or the meridian, where a coordinate is zero', async () => {
    answer({ lat: 0, lon: '0' })
    expect(await lookupCentre(READING, 'city')).toEqual({ lat: 0, lon: 0 })
  })
})

describe('the rows a gesture makes', () => {
  it('are the gestures that make rows', () => {
    expect([...MAKES_ROWS].sort()).toEqual(['apply_outline_edit', 'create_block', 'duplicate_rows', 'file_capture', 'paste_rows'])
  })
})

describe('where this Mac is', () => {
  let dir: string
  let db: Database
  let ctx: Ctx

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-places-main-'))
    db = openDatabase(dir)
    loadWorkspace(db, SOURCE)
    ctx = { db, requestOrgSync: () => {} }
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const places = () => new Places(preferenceStore(join(dir, 'app-data')))
  const make = (content: string) => createBlock(ctx, content, null, HOME, positionAfterLast(db, HOME)).block.id
  /** The gesture's end, the fake clock run past the turns its lookups wait for. */
  const finish = async (p: InstanceType<typeof Places>, since: number) => {
    const done = p.after(ctx, since)
    await vi.advanceTimersByTimeAsync(10_000)
    await done
  }
  const madeAtOf = (id: string) => db.prepare('SELECT made_at FROM blocks WHERE id = ?').pluck().get(id)
  const NAMED = { address: { neighbourhood: 'Baixa', city: 'Porto', country: 'Portugal' } }

  it('starts off, at the neighbourhood, and keeps what is set', () => {
    const p = places()
    expect(p.settings()).toEqual({ on: false, precision: 'neighbourhood' })
    expect(p.set({ on: true })).toEqual({ on: true, precision: 'neighbourhood' })
    expect(p.set({ precision: 'city' })).toEqual({ on: true, precision: 'city' })
  })

  it('takes no reading while off', () => {
    const p = places()
    p.setReading(READING)
    expect(p.current()).toBeNull()
  })

  it('keeps a reading ten minutes, and it is none after', () => {
    const p = places()
    p.set({ on: true })
    p.setReading(READING)
    expect(p.current()).toMatchObject({ lat: 38.7486, lon: -9.1452 })
    vi.advanceTimersByTime(10 * 60_000)
    expect(p.current()).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(p.current()).toBeNull()
  })

  it('forgets the reading when the setting goes off, and has none when it is turned on again', () => {
    const p = places()
    p.set({ on: true })
    p.setReading(READING)
    p.set({ on: false })
    p.set({ on: true })
    expect(p.current()).toBeNull()
  })

  it('stamps the rows a gesture made with the place they were made in, chained up to the country', async () => {
    const p = places()
    p.set({ on: true })
    p.setReading(READING)
    answer(NAMED)
    const since = p.before(ctx)
    const row = make('A thought on the quay')
    await finish(p, since)
    expect(madeIn(ctx, row).map((place) => place.name)).toEqual(['Baixa', 'Porto', 'Portugal'])
    expect(askedUrl().searchParams.get('zoom')).toBe('16')
  })

  it('leaves a row made before the gesture unstamped', async () => {
    const p = places()
    p.set({ on: true })
    p.setReading(READING)
    answer(NAMED)
    const older = make('Made before')
    const since = p.before(ctx)
    const row = make('Made in the gesture')
    await finish(p, since)
    expect(madeAtOf(older)).toBeNull()
    expect(madeAtOf(row)).not.toBeNull()
  })

  it('asks nothing while off, with no fresh reading, or when the gesture made no row', async () => {
    const p = places()
    answer(NAMED)
    let since = p.before(ctx)
    make('Off')
    await p.after(ctx, since)
    p.set({ on: true })
    since = p.before(ctx)
    make('No reading')
    await p.after(ctx, since)
    p.setReading(READING)
    await p.after(ctx, p.before(ctx))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('logs a lookup that fails, and leaves the rows unstamped', async () => {
    const p = places()
    p.set({ on: true })
    p.setReading(READING)
    answer({}, 503)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const since = p.before(ctx)
    const row = make('Made offline')
    await expect(p.after(ctx, since)).resolves.toBeUndefined()
    expect(logged).toHaveBeenCalledWith('[places] the place could not be named:', expect.objectContaining({ message: 'the lookup answered 503' }))
    expect(madeAtOf(row)).toBeNull()
  })
})
