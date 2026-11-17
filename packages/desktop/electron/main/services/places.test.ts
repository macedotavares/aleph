// Where a node was made (docs/plans/where-made.md, `places.ts`): a reading
// outside every place makes the lookup's places once, chained by part-of up
// to the country; a reading inside a place takes it, a named one first, a
// quiet one records nothing; the rows a gesture made are stamped; and the
// lines round-trip through the file.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { createBlock, createPropertyDefinition, updatePropertyDefinition } from './blocks.js'
import type { Ctx } from './context.js'
import { madeIn, metersBetween, namePlaceHere, placeFor, rowsMadeSince, setPlaceQuiet, stampMadeAt, type Lookup } from './places.js'
import { positionAfterLast } from './positions.js'
import { executeSearchQuery } from './search.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-places-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const ALVALADE = { lat: 38.7486, lon: -9.1452, accuracy: 20 }
const NEAR_ALVALADE = { lat: 38.7491, lon: -9.1446, accuracy: 20 }
const HOME_SPOT = { lat: 38.7480, lon: -9.1460, accuracy: 10 }
let lookups = 0
const lookup: Lookup = async () => {
  lookups += 1
  return { neighbourhood: 'Alvalade', city: 'Lisboa', country: 'Portugal', address: 'Avenida de Roma 12' }
}
const nameOf = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

describe('where a node was made', () => {
  beforeEach(() => {
    lookups = 0
  })

  it('makes the lookup’s places once, chained up to the country, and takes them after', async () => {
    const place = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    expect(nameOf(place)).toBe('Alvalade')
    expect(madeIn(ctx(), stampAndMade(place)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
    // A reading inside it takes it, with no lookup.
    expect(await placeFor(ctx(), NEAR_ALVALADE, 'neighbourhood', lookup)).toBe(place)
    expect(lookups).toBe(1)
    // A city's grain names the city.
    db.prepare("UPDATE blocks SET geo = NULL WHERE id = ?").run(place)
    const city = (await placeFor(ctx(), ALVALADE, 'city', lookup))!
    expect(nameOf(city)).toBe('Lisboa')
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content = 'Lisboa'").pluck().get()).toBe(1)
  })

  it('names a reading inside a coarser place at the precision asked: a city or the country never stands in', async () => {
    const alvalade = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    // Areeiro: two kilometres from Alvalade, outside its circle, inside Lisboa's and Portugal's.
    const AREEIRO = { lat: 38.7425, lon: -9.1335, accuracy: 20 }
    expect(metersBetween(AREEIRO, ALVALADE)).toBeGreaterThan(1000)
    const areeiro = (await placeFor(ctx(), AREEIRO, 'neighbourhood', async () => ({ neighbourhood: 'Areeiro', city: 'Lisboa', country: 'Portugal' })))!
    expect(lookups).toBe(1)
    expect(madeIn(ctx(), stampAndMade(areeiro)).map((p) => p.name)).toEqual(['Areeiro', 'Lisboa', 'Portugal'])
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content IN ('Lisboa', 'Portugal')").pluck().get()).toBe(2)
    // At a city's grain, a reading inside Alvalade takes Lisboa.
    expect(nameOf((await placeFor(ctx(), ALVALADE, 'city', lookup))!)).toBe('Lisboa')
    expect(madeIn(ctx(), stampAndMade(alvalade)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
  })

  it("chains places by a field of their own, never a field of yours marked part-of", async () => {
    const yours = createPropertyDefinition(ctx(), 'projecto', 'node', false).id
    updatePropertyDefinition(ctx(), yours, { partOf: true })
    const place = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    expect(db.prepare('SELECT COUNT(*) FROM block_properties WHERE property_id = ?').pluck().get(yours)).toBe(0)
    expect(madeIn(ctx(), stampAndMade(place)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
  })

  it('takes a named place ahead of the neighbourhood, and records nothing in a quiet one', async () => {
    const alvalade = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    const home = namePlaceHere(ctx(), 'Home', HOME_SPOT, 150, alvalade)
    expect(metersBetween(HOME_SPOT, ALVALADE)).toBeLessThan(1000)
    expect(await placeFor(ctx(), { ...HOME_SPOT, lat: HOME_SPOT.lat + 0.0005 }, 'neighbourhood', lookup)).toBe(home)
    expect(madeIn(ctx(), stampAndMade(home)).map((p) => p.name)).toEqual(['Home', 'Alvalade', 'Lisboa', 'Portugal'])
    setPlaceQuiet(ctx(), home, true)
    expect(await placeFor(ctx(), HOME_SPOT, 'neighbourhood', lookup)).toBeNull()
  })

  it('is found by "made at", following part-of up the chain', async () => {
    const alvalade = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    const home = namePlaceHere(ctx(), 'Home', HOME_SPOT, 150, alvalade)
    const atHome = stampAndMade(home)
    const inAlvalade = stampAndMade(alvalade)
    const elsewhere = createBlock(ctx(), 'Made nowhere', null, HOME, positionAfterLast(db, HOME)).block.id
    const lisboa = db.prepare("SELECT id FROM blocks WHERE content = 'Lisboa'").pluck().get() as string
    const found = (await executeSearchQuery(ctx(), 'made-at-probe', { filter: { kind: 'relation', relation: 'made-at', target: lisboa } })).map((r) => r.block.id)
    expect(found).toEqual(expect.arrayContaining([atHome, inAlvalade]))
    expect(found).not.toContain(elsewhere)
    const atHomeOnly = (await executeSearchQuery(ctx(), 'made-at-probe', { filter: { kind: 'relation', relation: 'made-at', target: home } })).map((r) => r.block.id)
    expect(atHomeOnly).toEqual([atHome])
  })

  it('stamps the rows a gesture made, none of the workspace’s own, and writes them back', async () => {
    const since = db.prepare('SELECT MAX(rowid) FROM blocks').pluck().get() as number
    const row = createBlock(ctx(), 'Written on the bus', null, HOME, positionAfterLast(db, HOME)).block.id
    const place = (await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))!
    const made = rowsMadeSince(ctx(), since)
    expect(made).toEqual([row])
    stampMadeAt(ctx(), made, place)
    const text = serializeWorkspace(db)
    expect(text).toContain(`:MADE_AT: [[id:${place}]]`)
    expect(text).toMatch(/:GEO: 38\.7486,-9\.1452\n:RADIUS: 1000\n/)
    // The chain under a key of its own, clear of the definition's :PART_OF:.
    expect(text).toMatch(/:within: \[\[id:[^\]]+\]\[Portugal\]\]/)
    const again = openDatabase(mkdtempSync(join(tmpdir(), 'aleph-places-again-')))
    try {
      loadWorkspace(again, text)
      expect(again.prepare('SELECT made_at FROM blocks WHERE id = ?').pluck().get(row)).toBe(place)
      expect(again.prepare('SELECT radius FROM blocks WHERE id = ?').pluck().get(place)).toBe(1000)
    } finally {
      again.close()
    }
  })
})

/** A row made and stamped at `place`, its id. */
function stampAndMade(place: string): string {
  const row = createBlock(ctx(), 'A note', null, HOME, positionAfterLast(db, HOME)).block.id
  stampMadeAt(ctx(), [row], place)
  return row
}
