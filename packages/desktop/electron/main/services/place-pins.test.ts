// The Map's pins (docs/plans/map-section.md, part 2, `place-pins.ts`): every
// place with its notes, made there or naming it, each note once, kept as
// they change. Held to a count from scratch after each write of a walk, and
// read by the map and a place's Made here.
//
// The count from scratch is `fillPins`, of the same module as the keeper, so a
// change to what it counts, made alike on both sides, passes the walk (test
// audit MB6). The first four cases hold it with their answers written out:
// a note made at a place and naming it counted once, no place counted as
// another's note, a place standing where the lookup puts it, a place's Made
// here newest first, and the places each change set names.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database as Db } from 'better-sqlite3'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { partialIndexes, wholeScans } from '../db/whole-scans.js'
import { loadWorkspace } from '../org-sync/load.js'
import { ChangeSets } from '../change-sets.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { createPropertyDefinition } from './property-definitions.js'
import type { Ctx } from './context.js'
import { readEntriesWindows } from './entries-window.js'
import { fillPins, madeHereCount, readPins, settlePins } from './place-pins.js'
import { getInverseRelations } from './references.js'
import { placeFor, type Lookup } from './places.js'
import { positionAfterLast } from './positions.js'
import { fieldRowId } from './tag-fields.js'
import { counted } from '../../../test-support/counted.js'
import { present } from '@aleph/shared'

let dir: string
let db: Db

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-place-pins-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const CASA = { lat: 41.1652, lon: -8.6106, accuracy: 10 }
const lookup: Lookup = async () => ({ neighbourhood: 'Aleixo', city: 'Porto', country: 'Portugal' })
const note = (text: string): string => createBlock(ctx(), text, null, HOME, positionAfterLast(db, HOME)).block.id
/** The place the lookup gives Casa. */
async function aPlace(): Promise<string> {
  const id = await placeFor(ctx(), CASA, 'neighbourhood', lookup)
  if (id === null) throw new Error('the lookup gave no place')
  return id
}
const link = (id: string) => `[[id:${id}][${db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string}]]`

/** The kept tables, as rows to compare. */
function kept(of: Db): string[] {
  return [
    ...(of.prepare('SELECT place_id, made, named, notes FROM place_pins ORDER BY 1').raw().all() as unknown[][]).map((r) => `pin ${r.join(' ')}`),
    ...(of.prepare('SELECT place_id, block_id, how FROM place_notes ORDER BY 1, 2').raw().all() as unknown[][]).map((r) => `note ${r.join(' ')}`),
  ]
}

/** The same tables counted from scratch, on a copy of the index. */
let copies = 0
function fromScratch(): string[] {
  const path = join(dir, `copy-${copies++}.db`)
  db.prepare('VACUUM INTO ?').run(path)
  const copy = new Database(path)
  try {
    fillPins(copy)
    return kept(copy)
  } finally {
    copy.close()
    rmSync(path, { force: true })
  }
}

/** A small random number generator, so a failing seed runs again. */
function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('the Map’s pins', () => {
  it('counts a note made at a place and naming it once, and no place as another’s note', async () => {
    const aleixo = present(await placeFor(ctx(), CASA, 'neighbourhood', lookup))
    const pins = () => new Map(readPins(ctx()).map((p) => [p.name, p]))
    // Aleixo within Porto within Portugal: three places, none of them a note.
    expect([...pins().keys()].sort()).toEqual(['Aleixo', 'Porto', 'Portugal'])
    expect(pins().get('Porto')).toMatchObject({ notes: 0, within: present(pins().get('Portugal')).id })
    expect(present(pins().get('Aleixo')).within).toBe(present(pins().get('Porto')).id)

    const a = note('a coffee')
    db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?').run(aleixo, a)
    const b = note(`lunch near ${link(aleixo)}`)
    db.prepare('UPDATE blocks SET made_at = ?, content = ? WHERE id = ?').run(aleixo, `made there, and names ${link(aleixo)}`, note('x'))
    expect(pins().get('Aleixo')).toMatchObject({ made: 2, named: 2, notes: 3 })
    expect(pins().get('Porto')).toMatchObject({ notes: 0 })
    expect(madeHereCount(ctx(), aleixo)).toBe(2)

    // A note in the Trash is none, and comes back with a restore.
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(b, Date.now())
    expect(pins().get('Aleixo')).toMatchObject({ made: 2, named: 1, notes: 2 })
    db.prepare('DELETE FROM trash WHERE block_id = ?').run(b)
    expect(pins().get('Aleixo')).toMatchObject({ notes: 3 })

    // A place in the Trash has no pin; back, it has its notes.
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(aleixo, Date.now())
    expect(pins().has('Aleixo')).toBe(false)
    db.prepare('DELETE FROM trash WHERE block_id = ?').run(aleixo)
    expect(pins().get('Aleixo')).toMatchObject({ notes: 3 })
    expect(kept(db)).toEqual(fromScratch())
  })

  it('makes a place stand where the lookup puts it, the places you have left where they are', async () => {
    const centres: string[] = []
    const centre = async (_: unknown, grain: string) => {
      centres.push(grain)
      return grain === 'country' ? { lat: 39.66, lon: -8.13 } : grain === 'city' ? { lat: 41.15, lon: -8.61 } : { lat: 41.16, lon: -8.6 }
    }
    await placeFor(ctx(), CASA, 'neighbourhood', lookup, centre)
    const at = new Map(readPins(ctx()).map((p) => [p.name, [p.lat, p.lon]]))
    expect(at.get('Portugal')).toEqual([39.66, -8.13])
    expect(at.get('Porto')).toEqual([41.15, -8.61])
    expect(at.get('Aleixo')).toEqual([41.16, -8.6])
    expect(centres).toEqual(['country', 'city', 'neighbourhood'])

    // Another neighbourhood of Porto: only the new one is asked for.
    centres.length = 0
    await placeFor(ctx(), { lat: 41.15, lon: -8.64, accuracy: 10 }, 'neighbourhood', async () => ({ neighbourhood: 'Massarelos', city: 'Porto', country: 'Portugal' }), centre)
    expect(centres).toEqual(['neighbourhood'])
  })

  it('lists a place’s Made here newest first, by window, on its page only', async () => {
    const aleixo = present(await placeFor(ctx(), CASA, 'neighbourhood', lookup))
    const made: string[] = []
    for (let i = 0; i < 7; i++) {
      const id = note(`note ${i}`)
      db.prepare('UPDATE blocks SET made_at = ?, created_at = ? WHERE id = ?').run(aleixo, 1_000 + i, id)
      made.push(id)
    }
    expect(getInverseRelations(ctx(), aleixo, 3).find((s) => s.made)).toBeUndefined()
    const section = present(getInverseRelations(ctx(), aleixo, 3, true)[0])
    expect(section).toMatchObject({ name: 'Made here', made: true, total: 7 })
    expect(section.entries.map((e) => e.block.id)).toEqual([made[6], made[5], made[4]])
    const [window] = readEntriesWindows(ctx(), [{ list: { kind: 'made', blockId: aleixo }, start: 5, count: 5 }])
    expect(window).toMatchObject({ length: 7, start: 5 })
    expect(present(window).rows.map((e) => e.block.id)).toEqual([made[1], made[0]])
  })

  it('names in each change set the places whose pin changed', async () => {
    const aleixo = present(await placeFor(ctx(), CASA, 'neighbourhood', lookup))
    const porto = present(readPins(ctx()).find((p) => p.name === 'Porto')).id
    const sets = new ChangeSets(db)
    sets.install()
    try {
      const a = note('a')
      sets.drain()
      db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?').run(aleixo, a)
      const stamped = sets.drain()
      expect(stamped?.pins).toEqual([aleixo])
      // A row's Made at names its place, as a link does: its References and Orphan chip hear it.
      expect(stamped?.refs).toContain(aleixo)
      db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(a, Date.now())
      expect(sets.drain()?.refs).toContain(aleixo)
      db.prepare('DELETE FROM trash WHERE block_id = ?').run(a)
      sets.drain()
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Porto, the city', porto)
      expect(sets.drain()?.pins).toEqual([porto])
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('just text', a)
      expect(sets.drain()?.pins ?? []).toEqual([])
    } finally {
      sets.uninstall()
    }
  })

  it('reads what a write needs: no statement of a settle or a read takes a large table whole', async () => {
    const aleixo = present(await placeFor(ctx(), CASA, 'neighbourhood', lookup))
    const field = createPropertyDefinition(ctx(), 'visited', 'node', true).id
    const n = note('n')
    const seen = new Set<string>()
    const prepare = db.prepare.bind(db)
    db.prepare = ((sql: string) => {
      seen.add(sql)
      return prepare(sql)
    }) as typeof db.prepare
    try {
      db.prepare('UPDATE blocks SET made_at = ?, content = ? WHERE id = ?').run(aleixo, `at ${link(aleixo)}`, n)
      addPropertyValue(ctx(), { id: fieldRowId(n, field), blockId: n, propertyId: field }, 'x', aleixo)
      db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(n, Date.now())
      db.prepare("UPDATE blocks SET geo = '41.1,-8.6', radius = 150 WHERE id = ?").run(note('becomes a place'))
      settlePins(db)
      readPins(ctx())
      readPins(ctx(), [aleixo])
      readEntriesWindows(ctx(), [{ list: { kind: 'made', blockId: aleixo }, start: 0, count: 10 }])
    } finally {
      db.prepare = prepare
    }
    const partial = partialIndexes(db)
    // The settle's own reads were among those checked, not prepared before.
    expect([...seen].some((sql) => sql.includes('UNION ALL') && sql.includes('@id'))).toBe(true)
    const found = [...seen]
      .filter((sql) => /place_notes|place_pins|pin_changes|made_at/.test(sql))
      .flatMap((sql) => {
        const explain = prepare(`EXPLAIN QUERY PLAN ${sql}`)
        const plan = (/@\w+/.test(sql) ? explain.all({ id: 'x', within: 'x', ids: '[]' }) : explain.all(...Array((sql.match(/\?/g) ?? []).length).fill('x'))) as Array<{ detail: string }>
        return wholeScans(sql, plan.map((r) => r.detail), partial).map((scan) => `${scan}\n  in ${sql.replace(/\s+/g, ' ').slice(0, 160)}`)
      })
    expect(found).toEqual([])
  })

  it('settles a log of thousands of notes in a few statements, as a count from scratch counts them (E92)', async () => {
    const aleixo = present(await placeFor(ctx(), CASA, 'neighbourhood', lookup))
    // 2,500 notes, a third of them made at the place, then each logged again, as a tag taken off them logs them.
    const notes = Array.from({ length: 2_500 }, (_, i) => note(`note ${i}`))
    settlePins(db)
    const made = db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?')
    notes.forEach((id, i) => {
      if (i % 3 === 0) made.run(aleixo, id)
    })
    db.prepare("INSERT INTO pin_changes (block_id, place) SELECT value, 0 FROM json_each(?)").run(JSON.stringify(notes))
    const { runs, sources } = counted(db, () => settlePins(db))
    // Reads a chunk at a time, writes each note that came to the place.
    const reads = sources.filter((sql) => /^\s*SELECT/.test(sql) && /place_notes|UNION ALL/.test(sql)).length
    expect(reads).toBeLessThanOrEqual(6)
    expect(runs).toBeLessThan(2 * 834 + 20)
    expect(kept(db)).toEqual(fromScratch())
    expect(db.prepare('SELECT made FROM place_pins WHERE place_id = ?').pluck().get(aleixo)).toBe(834)
  })

  it('a field’s source turned between tag and adhoc logs nothing for the pins', async () => {
    const aleixo = await aPlace()
    const field = createPropertyDefinition(ctx(), 'visited', 'node', true).id
    const n = note('n')
    addPropertyValue(ctx(), { id: fieldRowId(n, field), blockId: n, propertyId: field }, 'x', aleixo)
    settlePins(db)
    db.prepare("UPDATE block_properties SET source = CASE source WHEN 'tag' THEN 'adhoc' ELSE 'tag' END WHERE id = ?").run(fieldRowId(n, field))
    // The pins read a field's source only as `trashed` or not (E104, migration v49).
    expect(db.prepare('SELECT COUNT(*) FROM pin_changes').pluck().get()).toBe(0)
    expect(kept(db)).toEqual(fromScratch())
  })

  it('a field turned to or from trashed still logs its note', async () => {
    const aleixo = await aPlace()
    const field = createPropertyDefinition(ctx(), 'visited', 'node', true).id
    const n = note('n')
    addPropertyValue(ctx(), { id: fieldRowId(n, field), blockId: n, propertyId: field }, 'x', aleixo)
    settlePins(db)
    const was = db.prepare('SELECT source FROM block_properties WHERE id = ?').pluck().get(fieldRowId(n, field)) as string
    for (const source of ['trashed', was]) {
      db.prepare('UPDATE block_properties SET source = ? WHERE id = ?').run(source, fieldRowId(n, field))
      expect(db.prepare('SELECT COUNT(*) FROM pin_changes').pluck().get()).toBeGreaterThan(0)
      settlePins(db)
      expect(kept(db)).toEqual(fromScratch())
    }
  })

  // 11 to 12 s alone in the cloud's container, past 20 s beside a second
  // worker: its bound is a minute, the unit job's (macedotavares/aleph-backlog#1268).
  it('keeps its counts equal to a count from scratch over a walk of writes', async () => {
    const SEEDS = Number(process.env['PINS_SEEDS'] ?? 12)
    const STEPS = Number(process.env['PINS_STEPS'] ?? 40)
    await placeFor(ctx(), CASA, 'neighbourhood', lookup)
    const field = createPropertyDefinition(ctx(), 'visited', 'node', true).id
    const places = () => db.prepare('SELECT id FROM blocks WHERE geo IS NOT NULL').pluck().all() as string[]
    const notes: string[] = []
    for (let i = 0; i < 8; i++) notes.push(note(`n${i}`))
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = random(seed)
      const pick = <T,>(xs: readonly T[]): T => present(xs[Math.floor(r() * xs.length)])
      for (let step = 0; step < STEPS; step++) {
        const n = pick(notes)
        const p = pick(places())
        const what = Math.floor(r() * 10)
        const live = (id: string) => db.prepare('SELECT EXISTS (SELECT 1 FROM trash WHERE block_id = ?)').pluck().get(id) === 0
        switch (what) {
          case 0:
            db.prepare('UPDATE blocks SET made_at = ? WHERE id = ?').run(p, n)
            break
          case 1:
            db.prepare('UPDATE blocks SET made_at = NULL WHERE id = ?').run(n)
            break
          case 2:
            db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`about ${link(p)}`, n)
            break
          case 3:
            db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('plain', n)
            break
          case 4:
            addPropertyValue(ctx(), { id: fieldRowId(n, field), blockId: n, propertyId: field }, 'x', p)
            break
          case 5:
            db.prepare('DELETE FROM block_property_values WHERE property_id = ?').run(fieldRowId(n, field))
            break
          case 6: {
            const id = r() < 0.5 ? n : p
            if (live(id)) db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, ?)').run(id, Date.now())
            else db.prepare('DELETE FROM trash WHERE block_id = ?').run(id)
            break
          }
          case 7:
            // A note becomes a place, or a place stops being one.
            if (r() < 0.5) db.prepare("UPDATE blocks SET geo = '41.1,-8.6', radius = 150 WHERE id = ?").run(n)
            else db.prepare('UPDATE blocks SET geo = NULL, radius = NULL WHERE id = ?').run(n)
            break
          case 8:
            db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`renamed ${step}`, p)
            break
          case 9: {
            // A field's source changed: only a turn to or from `trashed` can move a pin (v49).
            const u = r()
            const source = u < 1 / 3 ? 'tag' : u < 2 / 3 ? 'adhoc' : 'trashed'
            db.prepare('UPDATE block_properties SET source = ? WHERE id = ?').run(source, fieldRowId(n, field))
            break
          }
        }
        settlePins(db)
        expect(kept(db), `seed ${seed}, step ${step} (${what})`).toEqual(fromScratch())
      }
    }
  }, 60_000)
})
