// EA8's kept counts (docs/plans/ea8-search-kept-current.md, §7): after each
// write of the writer's cases and of its random walk, settled, `tag_carriers`
// equals a count of each tag's live, placed carriers through its lineage,
// and `block_places` the clone rule's count (`batchPlaceCounts`) of every
// block placed or named by a value; and a load of the file the walk leaves fills them as the
// walk kept them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { NOTE_TAG, PROJECT, SCENARIOS, SOURCE, STEP, TASK, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { throughLine, throughLineAt } from '../../../test-support/through-line.js'
import { changedOutside, reloadInSlices, rowsToChange } from '../../../test-support/outside-reload.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { addTag, deleteTag, renameTag } from './blocks.js'
import type { Ctx } from './context.js'
import { settleCounts } from './kept-counts.js'
import { batchPlaceCounts } from './clone-rule.js'
import { setTagExtends } from './tag-extends.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-kept-counts-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The index as a session holds it: the writer's triggers and the trash's watch. */
function session(): Ctx {
  const writer = new OrgWriter(db)
  writer.install()
  writer.render()
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  return { db, requestOrgSync: () => trashHeld.settle() }
}

/** Each tag's live, placed carriers, through its lineage, counted from the tables. */
function carriersCounted(on: Database): string[] {
  const ancestors = new Map<string, string[]>()
  for (const { tag, ancestor } of on.prepare('SELECT tag, ancestor FROM tag_lineage').all() as Array<{ tag: string; ancestor: string }>) {
    ancestors.set(tag, [...(ancestors.get(tag) ?? []), ancestor])
  }
  const live = new Set(
    on
      .prepare('SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM placements WHERE block_id = blocks.id)')
      .pluck()
      .all() as string[],
  )
  const carriers = new Map<string, Set<string>>()
  for (const { block_id, tag } of on.prepare('SELECT block_id, tag FROM block_tags').all() as Array<{ block_id: string; tag: string }>) {
    if (!live.has(block_id)) continue
    for (const a of ancestors.get(tag) ?? [tag]) carriers.set(a, (carriers.get(a) ?? new Set()).add(block_id))
  }
  return [...carriers].map(([tag, ids]) => `${tag} ${ids.size}`).sort()
}

function carriersKept(on: Database): string[] {
  settleCounts(on)
  return (on.prepare('SELECT tag, count FROM tag_carriers').all() as Array<{ tag: string; count: number }>).map(r => `${r.tag} ${r.count}`).sort()
}

/** The places and filing of every block placed or named by a value, by the clone rule's own read. */
function placesCounted(on: Database): string[] {
  const ids = on
    .prepare('SELECT block_id FROM placements UNION SELECT ref_block_id FROM block_property_values WHERE ref_block_id IS NOT NULL')
    .pluck()
    .all() as string[]
  return [...batchPlaceCounts({ db: on }, ids)].map(([id, c]) => `${id} ${c.places} ${c.filed ? 1 : 0}`).sort()
}

function placesKept(on: Database): string[] {
  settleCounts(on)
  return (on.prepare('SELECT block_id, places, filed FROM block_places').all() as Array<{ block_id: string; places: number; filed: number }>)
    .map(r => `${r.block_id} ${r.places} ${r.filed}`)
    .sort()
}

/** What differs between a kept count and its recount, spelled out; empty when they agree. */
function differences(label: string): string {
  const out: string[] = []
  for (const [what, kept, counted] of [
    ['tag carriers', carriersKept(db), carriersCounted(db)],
    ['places', placesKept(db), placesCounted(db)],
  ] as const) {
    const onlyKept = kept.filter(x => !counted.includes(x))
    const onlyCounted = counted.filter(x => !kept.includes(x))
    if (onlyKept.length > 0 || onlyCounted.length > 0) out.push(`${label}, ${what}: kept ${onlyKept.join(', ')}; counted ${onlyCounted.join(', ')}`)
  }
  return out.join('\n')
}

describe('the kept counts', () => {
  it('a load fills', () => {
    expect(carriersKept(db)).toEqual(carriersCounted(db))
    expect(placesKept(db)).toEqual(placesCounted(db))
    expect(carriersKept(db).length).toBeGreaterThan(0)
  })

  for (const [name, run] of SCENARIOS) {
    it(`follow the writes: ${name}`, () => {
      const ctx = session()
      run(ctx, label => expect(differences(label)).toBe(''))
      expect(differences('at the end')).toBe('')
    })
  }

  // A reload of many headings lands in slices (EA15b part 4, step 7): the
  // counts are settled with each slice's change set, on an index where a
  // heading whose rows were dropped is not yet written again.
  it('follow a change of many headings made outside Aleph, landed in slices', async () => {
    const ctx = session()
    const rows = rowsToChange(ctx)
    expect(differences('rows made')).toBe('')
    const { size, slices } = await reloadInSlices(db, text => changedOutside(text, rows), () => settleCounts(db))
    ctx.requestOrgSync()
    expect(size).toBeGreaterThanOrEqual(50)
    expect(slices).toBeGreaterThan(50)
    expect(differences('reloaded in slices')).toBe('')
  }, 60_000)

  it('follow a tag that extends another, renamed, deleted, and its rows trashed and restored', () => {
    const ctx = session()
    addTag(ctx, STEP, 'idea')
    addTag(ctx, STEP, 'note')
    setTagExtends(ctx, NOTE_TAG, ['task'])
    expect(differences('extends')).toBe('')
    renameTag(ctx, 'idea', 'thought')
    expect(differences('a rename')).toBe('')
    trashBlock(ctx, TASK)
    expect(differences('the tag trashed')).toBe('')
    restoreBlock(ctx, TASK)
    expect(differences('restored')).toBe('')
    setTagExtends(ctx, NOTE_TAG, [])
    deleteTag(ctx, 'thought')
    expect(differences('deleted')).toBe('')
  })

  // A write that replaces a row (INSERT OR REPLACE) deletes the old one
  // first: the counts hear that delete too (recursive triggers, EA10).
  it('follow a tag given again to a row that carries it, and a row trashed again where the trash holds it', () => {
    const ctx = session()
    addTag(ctx, STEP, 'task')
    expect(differences('tagged')).toBe('')
    addTag(ctx, STEP, 'task')
    expect(differences('tagged again')).toBe('')
    trashBlock(ctx, PROJECT)
    expect(differences('its parent trashed')).toBe('')
    trashBlock(ctx, STEP)
    expect(differences('trashed again, where the trash holds it')).toBe('')
    restoreBlock(ctx, STEP)
    restoreBlock(ctx, PROJECT)
    expect(differences('restored')).toBe('')
  })

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 400)
  it(`follow a random walk of ${STEPS} steps, and a load of its file fills the same`, async () => {
    const ctx = session()
    const random = seeded(0xc0de)
    const { ops, at, pick } = walkOps(ctx, random)
    const live = () =>
      db
        .prepare("SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) AND id NOT LIKE '00000000-0000-0000-0000-%' ORDER BY rowid")
        .pluck()
        .all() as string[]
    ops.push(
      () => trashBlock(ctx, pick(live())),
      () => setTagExtends(ctx, NOTE_TAG, random() < 0.5 ? [] : ['task']),
      () => renameTag(ctx, pick(['idea', 'thought']), pick(['idea', 'thought'])),
    )
    for (at.n = 0; at.n < STEPS; at.n++) {
      if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
      const write = () => {
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
      }
      // One step in ten is a large write of three (EA15b part 3): in slices,
      // inside one transaction, the counts settled with each slice's change set.
      if (throughLineAt(at.n)) await throughLine(db, [write, write, write], () => settleCounts(db))
      else write()
      // Settled every few steps, as a change set settles a call's writes.
      if (at.n % 3 === 2) {
        const diff = differences(`step ${at.n}`)
        if (diff !== '') expect(diff).toBe('')
      }
    }
    expect(differences('at the end')).toBe('')

    const fresh = openDatabase(join(dir, 'fresh'))
    try {
      loadWorkspace(fresh, renderWorkspace(db).text)
      expect(carriersKept(fresh)).toEqual(carriersCounted(fresh))
      expect(placesKept(fresh)).toEqual(placesCounted(fresh))
    } finally {
      fresh.close()
    }
  }, 300_000)
})
