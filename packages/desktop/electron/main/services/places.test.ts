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
import { present, TAGS_BLOCK_ID } from '@aleph/shared'
import { createBlock, updateBlock } from './block-edits.js'
import { getBlockTags } from './tag-blocks.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import type { Ctx } from './context.js'
import { restoreLabels, takeRelabelReceipt } from './labels.js'
import { replaceTag } from './tag-replace.js'
import { madeIn, metersBetween, namedPlaces, namePlaceHere, placeChains, placeFor, rowsMadeSince, setPlaceQuiet, stampMadeAt, type Lookup } from './places.js'
import { positionAfterLast } from './positions.js'
import { deleteDecision, fileIfUnplaced, libraryOrphans, libraryOrphansAmong } from './library-filing.js'
import { createPlacement } from './placement-edits.js'
import { trashBlock } from './trash.js'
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
    const place = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    expect(nameOf(place)).toBe('Alvalade')
    expect(madeIn(ctx(), stampAndMade(place)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
    // A reading inside it takes it, with no lookup.
    expect(await placeFor(ctx(), NEAR_ALVALADE, 'neighbourhood', lookup)).toBe(place)
    expect(lookups).toBe(1)
    // A city's grain names the city.
    db.prepare("UPDATE blocks SET geo = NULL WHERE id = ?").run(place)
    const city = present(await placeFor(ctx(), ALVALADE, 'city', lookup))
    expect(nameOf(city)).toBe('Lisboa')
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content = 'Lisboa'").pluck().get()).toBe(1)
  })

  it('names a reading inside a coarser place at the precision asked: a city or the country never stands in', async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    // Areeiro: two kilometres from Alvalade, outside its circle, inside Lisboa's and Portugal's.
    const AREEIRO = { lat: 38.7425, lon: -9.1335, accuracy: 20 }
    expect(metersBetween(AREEIRO, ALVALADE)).toBeGreaterThan(1000)
    const areeiro = present(await placeFor(ctx(), AREEIRO, 'neighbourhood', async () => ({ neighbourhood: 'Areeiro', city: 'Lisboa', country: 'Portugal' })))
    expect(lookups).toBe(1)
    expect(madeIn(ctx(), stampAndMade(areeiro)).map((p) => p.name)).toEqual(['Areeiro', 'Lisboa', 'Portugal'])
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content IN ('Lisboa', 'Portugal')").pluck().get()).toBe(2)
    // At a city's grain, a reading inside Alvalade takes Lisboa.
    expect(nameOf(present(await placeFor(ctx(), ALVALADE, 'city', lookup)))).toBe('Lisboa')
    expect(madeIn(ctx(), stampAndMade(alvalade)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
  })

  it("chains places by a field of their own, never a field of yours marked part-of", async () => {
    const yours = createPropertyDefinition(ctx(), 'projecto', 'node', false).id
    updatePropertyDefinition(ctx(), yours, { partOf: true })
    const place = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    expect(db.prepare('SELECT COUNT(*) FROM block_properties WHERE property_id = ?').pluck().get(yours)).toBe(0)
    expect(madeIn(ctx(), stampAndMade(place)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
  })

  it('takes a named place ahead of the neighbourhood, and records nothing in a quiet one', async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    const home = namePlaceHere(ctx(), 'Home', HOME_SPOT, 150, alvalade)
    expect(metersBetween(HOME_SPOT, ALVALADE)).toBeLessThan(1000)
    expect(await placeFor(ctx(), { ...HOME_SPOT, lat: HOME_SPOT.lat + 0.0005 }, 'neighbourhood', lookup)).toBe(home)
    expect(madeIn(ctx(), stampAndMade(home)).map((p) => p.name)).toEqual(['Home', 'Alvalade', 'Lisboa', 'Portugal'])
    setPlaceQuiet(ctx(), home, true)
    expect(await placeFor(ctx(), HOME_SPOT, 'neighbourhood', lookup)).toBeNull()
  })

  it('is found by "made at", following part-of up the chain', async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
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

  it("lists the places you named, under a neighbourhood's radius, with whether each is quiet", async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    expect(namedPlaces(ctx())).toEqual([])
    const home = namePlaceHere(ctx(), 'Home', HOME_SPOT, 150, alvalade)
    expect(namedPlaces(ctx())).toEqual([{ id: home, name: 'Home', radius: 150, quiet: false }])
    setPlaceQuiet(ctx(), home, true)
    expect(namedPlaces(ctx())).toEqual([{ id: home, name: 'Home', radius: 150, quiet: true }])
    trashBlock(ctx(), home)
    expect(namedPlaces(ctx())).toEqual([])
  })

  it('names a place and the places above it, finest first, for each place asked once', async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    const home = namePlaceHere(ctx(), 'Home', HOME_SPOT, 150, alvalade)
    const lisboa = db.prepare("SELECT id FROM blocks WHERE content = 'Lisboa'").pluck().get() as string
    const chains = placeChains(ctx(), [home, home, lisboa, 'no-such-place'])
    expect(Object.keys(chains)).toEqual([home, lisboa, 'no-such-place'])
    expect(chains[home]?.map((p) => p.name)).toEqual(['Home', 'Alvalade', 'Lisboa', 'Portugal'])
    expect(chains[lisboa]?.map((p) => p.name)).toEqual(['Lisboa', 'Portugal'])
    expect(chains['no-such-place']).toEqual([])
    // A place in the Trash ends the chain.
    trashBlock(ctx(), lisboa)
    expect(placeChains(ctx(), [home])[home]?.map((p) => p.name)).toEqual(['Home', 'Alvalade'])
  })

  it('stamps the rows a gesture made, none of the workspace’s own, and writes them back', async () => {
    const since = db.prepare('SELECT MAX(rowid) FROM blocks').pluck().get() as number
    const row = createBlock(ctx(), 'Written on the bus', null, HOME, positionAfterLast(db, HOME)).block.id
    const place = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    const made = rowsMadeSince(ctx(), since)
    expect(made).toEqual([row])
    stampMadeAt(ctx(), made, place)
    const text = serializeWorkspace(db)
    expect(text).toContain(`:MADE_AT: [[id:${place}]]`)
    expect(text).toMatch(/:GEO: 38\.7486,-9\.1452\n:RADIUS: 1000\n/)
    // The chain as a field of its own in the place's Properties outline,
    // clear of the definition's :PART_OF: (fields as rows).
    expect(text).toMatch(/\[\[id:[^\]]+\]\[within\]\]\n\*+ \[\[id:[^\]]+\]\[Portugal\]\]/)
    const againDir = mkdtempSync(join(tmpdir(), 'aleph-places-again-'))
    const again = openDatabase(againDir)
    try {
      loadWorkspace(again, text)
      expect(again.prepare('SELECT made_at FROM blocks WHERE id = ?').pluck().get(row)).toBe(place)
      expect(again.prepare('SELECT radius FROM blocks WHERE id = ?').pluck().get(place)).toBe(1000)
    } finally {
      again.close()
      rmSync(againDir, { recursive: true, force: true })
    }
  })
})

// CLAUDE.md, rule 12 (docs/plans/own-tags-and-fields.md): what Aleph makes
// takes any name you give it, and what uses it keeps working.
describe('a place named by where rows were made', () => {
  // The orphan rule (`library-filing.ts`): a live row's Made at names its
  // place, as a link or a field's value does (your word of 2026-11-17).
  it('is no orphan while a live row was made there, and its last place deleted keeps it', async () => {
    const place = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    fileIfUnplaced(db, place)
    expect(libraryOrphans(db).has(place)).toBe(true)
    const row = createBlock(ctx(), 'Written in Alvalade', null, HOME, positionAfterLast(db, HOME)).block.id
    stampMadeAt(ctx(), [row], place)
    expect(libraryOrphans(db).has(place)).toBe(false)
    expect(libraryOrphansAmong(db, [place]).has(place)).toBe(false)
    // The row in the Trash names nothing: an orphan again until it comes back.
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(row, Date.now())
    expect(libraryOrphans(db).has(place)).toBe(true)
    db.prepare('DELETE FROM trash WHERE block_id = ?').run(row)

    // Placed on Home too, that place deleted: the Library keeps it, or,
    // with the row in the Trash, the place goes there too.
    const onHome = createPlacement(ctx(), place, HOME, positionAfterLast(db, HOME))
    expect(deleteDecision(db, onHome.id).outcome).toBe('detach')
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(row, Date.now())
    expect(deleteDecision(db, onHome.id).outcome).toBe('trash')
  })
})

describe('the places renamed', () => {
  // Across the river, outside Lisboa's own circle (10 km), which the lookup still names Lisboa.
  const FAR = { lat: 38.7486, lon: -8.97, accuracy: 20 }
  const elsewhere: Lookup = async () => ({ neighbourhood: 'Montijo', city: 'Lisboa', country: 'Portugal' })
  const tagBlock = (name: string) =>
    db
      .prepare('SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? WHERE b.content = ? AND b.id NOT IN (SELECT block_id FROM trash)')
      .pluck()
      .get(TAGS_BLOCK_ID, name) as string | undefined
  const fieldNamed = (name: string) =>
    db.prepare('SELECT d.id FROM property_definitions d JOIN blocks b ON b.id = d.id WHERE b.content = ?').pluck().all(name) as string[]

  it('keeps the chain, its field and its tag through renames of both', async () => {
    const alvalade = present(await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup))
    const [within] = fieldNamed('within')
    updateBlock(ctx(), present(within), 'Pertence a', null)
    updateBlock(ctx(), present(tagBlock('place')), 'lugar', null)
    // The chain still reads up to the country, by the renamed field.
    expect(madeIn(ctx(), stampAndMade(alvalade)).map((p) => p.name)).toEqual(['Alvalade', 'Lisboa', 'Portugal'])
    // A place made after the renames joins the chain by it, tagged by the renamed tag.
    expect(metersBetween(FAR, ALVALADE)).toBeGreaterThan(10_000)
    const montijo = present(await placeFor(ctx(), FAR, 'neighbourhood', elsewhere))
    expect(madeIn(ctx(), stampAndMade(montijo)).map((p) => p.name)).toEqual(['Montijo', 'Lisboa', 'Portugal'])
    expect(getBlockTags(ctx(), montijo).map((t) => t.tag)).toEqual(['lugar'])
    expect(fieldNamed('within')).toEqual([])
    expect(tagBlock('place')).toBeUndefined()
    // A row made since is still told from a place.
    const since = db.prepare('SELECT MAX(rowid) FROM blocks').pluck().get() as number
    await placeFor(ctx(), { lat: 38.76, lon: -9.10, accuracy: 20 }, 'neighbourhood', async () => ({ neighbourhood: 'Olivais', city: 'Lisboa', country: 'Portugal' }))
    expect(rowsMadeSince(ctx(), since)).toEqual([])
  })

  it('finds a place you renamed by the name the lookup gave it, until an undo takes that name back', async () => {
    await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup)
    const lisboa = db.prepare("SELECT id FROM blocks WHERE content = 'Lisboa'").pluck().get() as string
    updateBlock(ctx(), lisboa, 'Lisbon', null)
    expect(JSON.parse(db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(lisboa) as string)).toEqual(['Lisboa'])
    const montijo = present(await placeFor(ctx(), FAR, 'neighbourhood', elsewhere))
    expect(madeIn(ctx(), stampAndMade(montijo)).map((p) => p.name)).toEqual(['Montijo', 'Lisbon', 'Portugal'])
    expect(db.prepare("SELECT COUNT(*) FROM blocks WHERE content IN ('Lisboa', 'Lisbon')").pluck().get()).toBe(1)
    // The rename's undo puts its other names back as they were.
    const receipt = present(takeRelabelReceipt(db, lisboa))
    updateBlock(ctx(), lisboa, 'Lisboa', null, { labels: 'keep' })
    restoreLabels(ctx(), receipt)
    expect(db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(lisboa)).toBeNull()
  })

  it('hands the tag’s role to the tag that replaces it', async () => {
    await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup)
    const other = createBlock(ctx(), 'Somewhere', null, HOME, positionAfterLast(db, HOME)).block.id
    updateBlock(ctx(), other, 'Somewhere #sitio', null)
    const replaced = replaceTag(ctx(), 'place', 'sitio')
    expect(replaced.ownRole).toEqual({ role: 'places', before: expect.any(String), after: tagBlock('sitio') })
    const montijo = present(await placeFor(ctx(), FAR, 'neighbourhood', elsewhere))
    expect(getBlockTags(ctx(), montijo).map((t) => t.tag)).toEqual(['sitio'])
    expect(tagBlock('place')).toBeUndefined()
  })

  it('writes each role in its drawer and reads it back', async () => {
    await placeFor(ctx(), ALVALADE, 'neighbourhood', lookup)
    const text = serializeWorkspace(db)
    expect(text).toMatch(/\* place\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:ALEPH_ROLE: places\n:END:/)
    expect(text).toMatch(/\* within\n:PROPERTIES:\n(?::[A-Z_]+: .*\n)*:ALEPH_ROLE: place-within\n:END:/)
    const againDir = mkdtempSync(join(tmpdir(), 'aleph-places-roles-'))
    const again = openDatabase(againDir)
    try {
      loadWorkspace(again, text.replace('* within\n', '* Pertence a\n'))
      expect(again.prepare("SELECT b.content FROM blocks b WHERE b.role = 'place-within'").pluck().all()).toEqual(['Pertence a'])
      expect(again.prepare("SELECT b.content FROM blocks b WHERE b.role = 'places'").pluck().all()).toEqual(['place'])
    } finally {
      again.close()
      rmSync(againDir, { recursive: true, force: true })
    }
  })
})

/** A row made and stamped at `place`, its id. */
function stampAndMade(place: string): string {
  const row = createBlock(ctx(), 'A note', null, HOME, positionAfterLast(db, HOME)).block.id
  stampMadeAt(ctx(), [row], place)
  return row
}
