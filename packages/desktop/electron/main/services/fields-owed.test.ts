// The log of field rows an open settles (EA15b part 6, E32,
// docs/plans/ea15-the-budgets.md; migration v46, `settleOwedFields`).
//
// An open on a kept index settles the rows of the blocks the last session's
// writes logged: a block; a tag whose bindings changed, and a tag's block
// whose place among the tags changed, each for the blocks carrying that tag
// or a tag that extends it.
// This walks random writes, through the services (tags given and taken,
// values written and removed, fields bound and unbound, a tag's Extends, a
// tag renamed, trashed, restored and deleted) and straight to the tables the
// triggers watch (a row's source, definition or block, a value moved, a tag
// or a binding given another name, an Extends edge pointed elsewhere, a tag
// block taken from Tags, blanked, trashed or deleted). Every few steps it
// settles by the log, then asks the settle of every row for what it would
// still change: nothing, at every step of every seed. A write that can
// leave a field's row unsettled joins the triggers and this walk; with any
// one trigger taken out, the walk fails.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { letGo } from '../../../test-support/let-go.js'
import { seeded } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addTag, deleteTag, removeTag, renameTag } from './tag-edits.js'
import { addTagProperty, removeTagProperty } from './tag-schema.js'
import { addPropertyValue, removePropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { setTagExtends } from './tag-extends.js'
import { expandOwedFields, fieldRowId, settleEveryField, settleOwedChunk, settleOwedFields } from './tag-fields.js'
import { restoreBlock, trashBlock } from './trash.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-26 Thu 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `e6000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const HOME = '00000000-0000-0000-0000-000000000008'
const ROWS = 24
const TAGS = ['kind', 'sub', 'lone', 'plain'] as const
const TAG_ID = { kind: id(9001), sub: id(9002), lone: id(9003), plain: id(9004) }
const FIELDS = { stage: id(9101), owner: id(9102), mood: id(9103), extra: id(9104) }
const SEEDS = Number(process.env['FIELDS_SEEDS'] ?? 40)
const STEPS = Number(process.env['FIELDS_STEPS'] ?? 60)

/**
 * Rows under Home, some tagged, some holding a field's value: #kind binds
 * stage, #sub binds owner, #lone binds mood, #plain binds nothing, and
 * extra is bound by no tag. The walk makes #sub extend #kind first. Two rows
 * carry #sub and hold a stage, so what happens to #kind's block changes
 * their field's source.
 */
function source(): string {
  let rows = ''
  for (let n = 1; n <= ROWS; n++) {
    const tag = n % 6 === 0 ? '' : `  :${String(TAGS[n % 4])}:`
    // Rows 9 and 17 carry #sub and hold a stage, which #kind binds: once #sub extends #kind, the stage is its tag's, and it changes with #kind's block.
    const values = (n % 2 === 0 || n === 9 || n === 17 ? ':stage: one\n' : '') + (n % 3 === 0 ? ':owner: two\n' : '') + (n % 5 === 0 ? ':extra: three\n' : '')
    rows += `*** Row ${n}${tag}\n${drawer(id(n), values)}`
  }
  const tag = (name: (typeof TAGS)[number], field: string | null, n: number) =>
    `*** ${name}\n${drawer(TAG_ID[name])}` +
    (field === null ? '' : `**** Fields\n${drawer(id(9200 + n), ':KIND: fields\n')}***** [[ref:${FIELDS[field as keyof typeof FIELDS]}][${field}]]\n`)
  return (
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME)}${rows}` +
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
    tag('kind', 'stage', 1) +
    tag('sub', 'owner', 2) +
    tag('lone', 'mood', 3) +
    tag('plain', null, 4) +
    `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
    Object.entries(FIELDS)
      .map(([name, fid]) => `*** ${name}\n${drawer(fid, ':TYPE: free\n:MULTI: true\n')}`)
      .join('')
  )
}

describe('the log of field rows an open settles', () => {
  let dir: string
  let db: Database
  let ctx: Ctx

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-fields-owed-'))
    db = openDatabase(dir)
    ctx = { db, requestOrgSync: () => {} }
  })
  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  /** The log, a row a word: `b <block>`, `t <tag>`, `all`. */
  const logged = () => (db.prepare("SELECT trim(kind || ' ' || id) FROM fields_owed ORDER BY kind, id").pluck().all() as string[])
  const b = (blockId: string) => `b ${blockId}`
  const changes = () => db.prepare('SELECT total_changes()').pluck().get() as number
  /** The rows the settle of every row would still change: none once the log's settle has run. */
  const left = (): number => {
    const before = changes()
    settleEveryField(db)
    return changes() - before
  }

  it('a load leaves nothing logged, and nothing to settle', () => {
    loadWorkspace(db, source())
    expect(logged()).toEqual([])
    expect(left()).toBe(0)
  })

  it('a value written and a tag taken log their block, a field bound its tag, and a tag’s Extends its block', () => {
    loadWorkspace(db, source())
    addPropertyValue(ctx, { id: fieldRowId(id(1), FIELDS.extra), blockId: id(1), propertyId: FIELDS.extra }, 'four', null)
    removeTag(ctx, id(2), TAGS[2])
    expect(logged()).toEqual([b(id(1)), b(id(2))])
    settleOwedFields(db)
    expect(logged()).toEqual([])
    expect(left()).toBe(0)
    // Row 15 carries #plain and holds an extra, typed by hand: bound, it is the tag's. Rows 5, 10 and 20 hold one under other tags.
    addTagProperty(ctx, 'plain', FIELDS.extra)
    expect(logged()).toEqual(['t plain'])
    settleOwedFields(db)
    expect(logged()).toEqual([])
    expect(db.prepare("SELECT block_id FROM block_properties WHERE property_id = ? AND source = 'tag' ORDER BY block_id").pluck().all(FIELDS.extra)).toEqual([id(15)])
    expect(left()).toBe(0)
    // Row 2 holds a stage, which #kind binds, and takes #sub: once #sub extends #kind, the stage is its tag's.
    const stageOf = () => db.prepare('SELECT source FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(id(2), FIELDS.stage)
    addTag(ctx, id(2), 'sub')
    settleOwedFields(db)
    expect(stageOf()).toBe('adhoc')
    setTagExtends(ctx, TAG_ID.sub, ['kind'])
    expect(logged()).toContain(`x ${TAG_ID.sub}`)
    settleOwedFields(db)
    expect(logged()).toEqual([])
    expect(stageOf()).toBe('tag')
    expect(left()).toBe(0)
  })

  it('an index made before the log settles every row once, and logs nothing more till then', () => {
    loadWorkspace(db, source())
    db.prepare("UPDATE block_properties SET source = 'tag' WHERE block_id = ? AND property_id = ?").run(id(5), FIELDS.extra)
    db.prepare('DELETE FROM fields_owed').run()
    // As migration v46 leaves it.
    db.prepare("INSERT INTO fields_owed (kind, id) VALUES ('all', '')").run()
    removeTag(ctx, id(3), TAGS[3])
    addTagProperty(ctx, 'plain', FIELDS.extra)
    expect(logged()).toEqual(['all'])
    settleOwedFields(db)
    expect(logged()).toEqual([])
    expect(db.prepare('SELECT source FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(id(5), FIELDS.extra)).toBe('adhoc')
    expect(left()).toBe(0)
  })

  it('a text typed and a row moved log nothing', () => {
    loadWorkspace(db, source())
    db.prepare("UPDATE blocks SET content = 'Row 1, typed' WHERE id = ?").run(id(1))
    db.prepare("UPDATE placements SET position = 'zz' WHERE block_id = ?").run(id(2))
    db.prepare('UPDATE blocks SET updated_at = 9 WHERE id = ?').run(TAG_ID.plain)
    expect(logged()).toEqual([])
  })

  it('each write the triggers watch logs its block, its tag or its tag’s block', () => {
    loadWorkspace(db, source())
    setTagExtends(ctx, TAG_ID.sub, ['kind'])
    settleOwedFields(db)
    const TAGS_ID = '00000000-0000-0000-0000-000000000004'
    /** `sql` run, the log read, then settled empty for the next. */
    const logs = (sql: string, ...args: unknown[]): string[] => {
      db.prepare(sql).run(...args)
      const out = logged()
      settleOwedFields(db)
      return out
    }
    // Row 2 carries #lone and holds a stage; row 3 carries #plain and holds an owner.
    const row = db.prepare('SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(id(2), FIELDS.stage) as string
    const value = db.prepare('SELECT id FROM block_property_values WHERE property_id = ?').pluck().get(row) as string
    const other = db.prepare('SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?').pluck().get(id(3), FIELDS.owner) as string

    // A field's row.
    expect(logs("INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES ('made', ?, 'mood', '', 'tag', ?, 0, 0)", id(1), FIELDS.mood)).toEqual([b(id(1))])
    expect(logs("UPDATE block_properties SET source = 'tag' WHERE id = ?", row)).toEqual([b(id(2))])
    expect(logs('UPDATE block_properties SET property_id = ?, key = ? WHERE id = ?', FIELDS.extra, 'extra', row)).toEqual([b(id(2))])
    expect(logs('UPDATE block_properties SET updated_at = 7, value = ? WHERE id = ?', 'seven', row)).toEqual([])
    // Its values.
    expect(logs('UPDATE block_property_values SET property_id = ?, position = 9 WHERE id = ?', other, value)).toEqual([b(id(2))])
    expect(logs('DELETE FROM block_property_values WHERE id = ?', value)).toEqual([b(id(3))])
    // Its block's tags.
    expect(logs("INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, 'kind', 0)", id(6))).toEqual([b(id(6))])
    expect(logs("UPDATE block_tags SET tag = 'sub' WHERE block_id = ? AND tag = 'kind'", id(6))).toEqual([b(id(6))])
    expect(logs("DELETE FROM block_tags WHERE block_id = ? AND tag = 'sub'", id(6))).toEqual([b(id(6))])
    // What a tag binds: the tag, for its carriers.
    expect(logs("INSERT INTO tag_properties (tag, property_id, position, created_at) VALUES ('plain', ?, 0, 0)", FIELDS.extra)).toEqual(['t plain'])
    expect(logs("UPDATE tag_properties SET tag = 'lone' WHERE tag = 'plain' AND property_id = ?", FIELDS.extra)).toEqual(['t lone', 't plain'])
    expect(logs("UPDATE tag_properties SET position = 3 WHERE tag = 'lone' AND property_id = ?", FIELDS.extra)).toEqual([])
    expect(logs("DELETE FROM tag_properties WHERE tag = 'lone' AND property_id = ?", FIELDS.extra)).toEqual(['t lone'])
    // A tag's Extends: the tag's block, for the tags below it.
    expect(logs('INSERT INTO tag_extends (tag_id, parent_id, position) VALUES (?, ?, 1)', TAG_ID.lone, TAG_ID.kind)).toEqual([`x ${TAG_ID.lone}`])
    expect(logs('UPDATE tag_extends SET parent_id = ? WHERE tag_id = ?', TAG_ID.sub, TAG_ID.lone)).toEqual([`x ${TAG_ID.lone}`])
    expect(logs('UPDATE tag_extends SET position = 4 WHERE tag_id = ?', TAG_ID.lone)).toEqual([])
    expect(logs('DELETE FROM tag_extends WHERE tag_id = ?', TAG_ID.lone)).toEqual([`x ${TAG_ID.lone}`])
    // A tag's block placed, named, trashed and deleted: its block and its name.
    for (const [tag, name] of [[TAG_ID.kind, 'kind'], [TAG_ID.plain, 'plain']] as const) {
      const placement = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(tag, TAGS_ID) as string
      const both = [`t ${name}`, `x ${tag}`]
      expect(logs('UPDATE placements SET parent_id = ? WHERE id = ?', HOME, placement)).toEqual(both)
      expect(logs('UPDATE placements SET parent_id = ? WHERE id = ?', TAGS_ID, placement)).toEqual(both)
      expect(logs('DELETE FROM placements WHERE id = ?', placement)).toEqual(both)
      expect(logs("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, 'z', 0)", placement, tag, TAGS_ID)).toEqual(both)
      expect(logs("UPDATE blocks SET content = content || ' again' WHERE id = ?", tag)).toEqual([`t ${name}`, `t ${name} again`, `x ${tag}`])
      expect(logs('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)', tag)).toEqual([`t ${name} again`, `x ${tag}`])
      expect(logs('DELETE FROM trash WHERE block_id = ?', tag)).toEqual([`t ${name} again`, `x ${tag}`])
    }
    expect(logs('DELETE FROM blocks WHERE id = ?', TAG_ID.plain)).toEqual(['t plain again', `x ${TAG_ID.plain}`])
    expect(left()).toBe(0)
  })

  it('the log settled a turn at a time, each its own transaction, leaves what one settle leaves', () => {
    loadWorkspace(db, source())
    // #sub is carried by six rows; #plain is bound a field it holds on row 15; #lone comes to extend #kind.
    deleteTag(ctx, 'sub')
    addTagProperty(ctx, 'plain', FIELDS.extra)
    setTagExtends(ctx, TAG_ID.lone, ['kind'])
    expandOwedFields(db)
    expect(logged().length).toBeGreaterThan(2)
    expect(logged().every((o) => o.startsWith('b '))).toBe(true)
    let turns = 0
    while (settleOwedChunk(db, 2)) turns++
    expect(turns).toBeGreaterThan(1)
    expect(logged()).toEqual([])
    expect(left()).toBe(0)
  })

  it('after random writes, the rows the log names are the rows there are to settle', async () => {
    const settled = { none: 0, some: 0, all: 0, tags: 0, lineage: 0 }
    const apart: string[] = []
    for (let seed = 1; seed <= SEEDS; seed++) {
      if (seed > 1) {
        db.close()
        rmSync(dir, { recursive: true, force: true })
        dir = mkdtempSync(join(tmpdir(), 'aleph-fields-owed-'))
        db = openDatabase(dir)
        ctx = { db, requestOrgSync: () => {} }
      }
      loadWorkspace(db, source())
      setTagExtends(ctx, TAG_ID.sub, ['kind'])
      settleOwedFields(db)
      const random = seeded(seed)
      const pick = <T,>(of: readonly T[]): T => present(of[Math.floor(random() * of.length)])
      const names: Record<string, string> = Object.fromEntries(TAGS.map((t) => [t, t]))
      const did: string[] = []
      const ids = (sql: string, ...args: unknown[]) => db.prepare(sql).pluck().all(...args) as string[]
      const TAGS_ID = '00000000-0000-0000-0000-000000000004'

      /** A write through a service, as a gesture makes it. */
      const through = (block: string, tag: (typeof TAGS)[number], field: string, step: number): string => {
        const roll = random()
        if (roll < 0.2) {
          addTag(ctx, block, present(names[tag]))
          return `tag ${block.slice(-2)} ${tag}`
        }
        if (roll < 0.38) {
          const carried = ids('SELECT tag FROM block_tags WHERE block_id = ?', block)
          if (carried.length > 0) removeTag(ctx, block, pick(carried))
          return `untag ${block.slice(-2)}`
        }
        if (roll < 0.55) {
          addPropertyValue(ctx, { id: fieldRowId(block, field), blockId: block, propertyId: field }, `v${step}`, null)
          return `value ${block.slice(-2)} ${field.slice(-2)}`
        }
        if (roll < 0.7) {
          const values = ids('SELECT id FROM block_property_values ORDER BY id')
          if (values.length > 0) removePropertyValue(ctx, pick(values))
          return 'a value removed'
        }
        if (roll < 0.78) {
          addTagProperty(ctx, present(names[tag]), field)
          return `bind ${tag} ${field.slice(-2)}`
        }
        if (roll < 0.86) {
          removeTagProperty(ctx, present(names[tag]), field)
          return `unbind ${tag} ${field.slice(-2)}`
        }
        if (roll < 0.91) {
          const parents = TAGS.filter((t) => t !== tag && random() < 0.4).map((t) => present(names[t]))
          setTagExtends(ctx, TAG_ID[tag], parents)
          return `extends ${tag} <- ${parents.join(',')}`
        }
        if (roll < 0.95) {
          const next = names[tag] === tag ? `${tag}-renamed` : tag
          const was = present(names[tag])
          renameTag(ctx, was, next)
          names[tag] = next
          return `rename ${was} to ${next}`
        }
        if (roll < 0.98) {
          const trashed = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(TAG_ID[tag]) !== undefined
          if (trashed) restoreBlock(ctx, TAG_ID[tag])
          else trashBlock(ctx, TAG_ID[tag])
          return `${trashed ? 'restore' : 'trash'} #${tag}`
        }
        deleteTag(ctx, present(names[tag]))
        return `delete #${tag}`
      }

      /** A write straight to a table the triggers watch: whatever writes it, the log hears it. */
      const straight = (block: string, tag: (typeof TAGS)[number], field: string, step: number): string => {
        const other = present(names[pick(TAGS)])
        const rows = ids('SELECT id FROM block_properties ORDER BY id')
        const name = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(field) as string
        switch (Math.floor(random() * 12)) {
          case 0:
            if (rows.length > 0) db.prepare("UPDATE block_properties SET source = CASE source WHEN 'tag' THEN 'adhoc' ELSE 'tag' END WHERE id = ?").run(pick(rows))
            return 'straight: a row’s source turned'
          case 1:
            db.prepare(
              "INSERT OR IGNORE INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES (?, ?, ?, '', ?, ?, 0, 0)",
            ).run(`straight-${seed}-${step}`, block, name, random() < 0.5 ? 'tag' : 'adhoc', field)
            return 'straight: a row made with no value'
          case 2:
            if (rows.length > 0) db.prepare('UPDATE OR IGNORE block_properties SET property_id = ?, key = ? WHERE id = ?').run(field, name, pick(rows))
            return 'straight: a row given another definition'
          case 3: {
            const values = ids('SELECT id FROM block_property_values ORDER BY id')
            if (values.length > 0 && rows.length > 0) {
              const row = pick(rows)
              db.prepare(
                'UPDATE block_property_values SET property_id = @row, ' +
                  'position = (SELECT COALESCE(MAX(position), -1) + 1 FROM block_property_values WHERE property_id = @row) WHERE id = @value',
              ).run({ row, value: pick(values) })
            }
            return 'straight: a value moved to another row'
          }
          case 4: {
            const carried = ids('SELECT tag FROM block_tags WHERE block_id = ?', block)
            if (carried.length > 0) db.prepare('UPDATE OR IGNORE block_tags SET tag = ? WHERE block_id = ? AND tag = ?').run(other, block, pick(carried))
            return 'straight: a tag given another name on one block'
          }
          case 5: {
            const bound = db.prepare('SELECT tag, property_id FROM tag_properties ORDER BY tag, property_id').all() as Array<{ tag: string; property_id: string }>
            if (bound.length > 0) {
              const b = pick(bound)
              db.prepare('UPDATE OR IGNORE tag_properties SET tag = ? WHERE tag = ? AND property_id = ?').run(other, b.tag, b.property_id)
            }
            return 'straight: a binding given to another tag'
          }
          case 6: {
            const edges = db.prepare('SELECT tag_id, parent_id FROM tag_extends ORDER BY tag_id, parent_id').all() as Array<{ tag_id: string; parent_id: string }>
            if (edges.length > 0) {
              const e = pick(edges)
              const to = TAG_ID[pick(TAGS)]
              if (to !== e.tag_id) db.prepare('UPDATE OR IGNORE tag_extends SET parent_id = ? WHERE tag_id = ? AND parent_id = ?').run(to, e.tag_id, e.parent_id)
            }
            return 'straight: an Extends edge pointed at another tag'
          }
          case 7: {
            const placed = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TAG_ID[tag], TAGS_ID) as string | undefined
            if (placed !== undefined) {
              if (random() < 0.5) db.prepare('DELETE FROM placements WHERE id = ?').run(placed)
              else db.prepare('UPDATE OR IGNORE placements SET parent_id = ? WHERE id = ?').run(HOME, placed)
              return `straight: #${tag}’s block taken from Tags`
            }
            if (db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(TAG_ID[tag]) === undefined) return `straight: #${tag}’s block is gone`
            const elsewhere = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(TAG_ID[tag], HOME) as string | undefined
            if (elsewhere !== undefined) db.prepare('UPDATE OR IGNORE placements SET parent_id = ? WHERE id = ?').run(TAGS_ID, elsewhere)
            else db.prepare('INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)').run(`straight-${seed}-${step}`, TAG_ID[tag], TAGS_ID, `z${step}`)
            return `straight: #${tag}’s block put back under Tags`
          }
          case 8: {
            const blank = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(TAG_ID[tag]) === ''
            db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(blank ? present(names[tag]) : '', TAG_ID[tag])
            return `straight: #${tag}’s block ${blank ? 'named again' : 'blanked'}`
          }
          case 9: {
            const trashed = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(TAG_ID[tag]) !== undefined
            if (trashed) db.prepare('DELETE FROM trash WHERE block_id = ?').run(TAG_ID[tag])
            else if (db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(TAG_ID[tag]) !== undefined) db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(TAG_ID[tag])
            return `straight: #${tag}’s block ${trashed ? 'out of' : 'into'} the trash`
          }
          case 10:
            // Rarely: the rest of the seed walks without it.
            if (random() < 0.15) db.prepare('DELETE FROM blocks WHERE id = ?').run(TAG_ID[tag])
            return `straight: #${tag}’s block deleted, perhaps`
          default:
            if (random() < 0.15) db.prepare('DELETE FROM blocks WHERE id = ?').run(block)
            return `straight: row ${block.slice(-2)} deleted, perhaps`
        }
      }
      /**
       * Step 1 of every seed, one of the three writes the random steps seldom
       * reach, on a tag block the stage rows of #sub depend on. 0 and 1 settle
       * once while #kind's block is away, so the log must hear the write that
       * brings it back: placed under Tags again, out of the Trash. 2 deletes
       * #sub's block, whose name is then in no table: the log holds it by
       * name, which is how its carriers are found.
       */
      const cycle = (): string => {
        const way = seed % 3
        const place = db.prepare('SELECT id, position, created_at FROM placements WHERE block_id = ? AND parent_id = ?').get(TAG_ID.kind, TAGS_ID) as
          | { id: string; position: string; created_at: number }
          | undefined
        if (place === undefined) throw new Error('#kind’s block is not under Tags')
        if (way === 0) {
          db.prepare('DELETE FROM placements WHERE id = ?').run(place.id)
          settleOwedFields(db)
          db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(place.id, TAG_ID.kind, TAGS_ID, place.position, place.created_at)
          return 'cycle: #kind’s block taken from Tags and put back'
        }
        if (way === 1) {
          db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(TAG_ID.kind)
          settleOwedFields(db)
          db.prepare('DELETE FROM trash WHERE block_id = ?').run(TAG_ID.kind)
          return 'cycle: #kind’s block trashed and brought back'
        }
        db.prepare('DELETE FROM blocks WHERE id = ?').run(TAG_ID.sub)
        return 'cycle: #sub’s block deleted'
      }
      let until = 1
      for (let step = 1; step <= STEPS; step++) {
        const block = id(1 + Math.floor(random() * ROWS))
        const tag = pick(TAGS)
        const field = pick(Object.values(FIELDS))
        let what: string
        try {
          if (step === 1) what = cycle()
          else if (random() < 0.3) what = straight(block, tag, field, step)
          else what = through(block, tag, field, step)
        } catch (err) {
          // A service that refuses (a cycle, a tag in the Trash, a name taken, a block gone) says so; what it wrote before, the log heard.
          what = `refused: ${err instanceof Error ? err.message.slice(0, 50) : String(err)}`
        }
        did.push(what)
        if (step < until && step < STEPS) continue
        until = step + 1 + Math.floor(random() * 5)
        const owed = logged()
        const first = owed.length === 0 ? null : owed.includes('all') ? '' : 'some'
        settled[first === null ? 'none' : first === '' ? 'all' : 'some']++
        if (owed.some((o) => o.startsWith('t '))) settled.tags++
        if (owed.some((o) => o.startsWith('x '))) settled.lineage++
        // A chunk of one to three blocks a turn, so the walk's settles cross chunks (E104).
        settleOwedFields(db, 1 + (step % 3))
        const still = logged().length
        const rows = left()
        if (still > 0 || rows > 0) {
          apart.push(`seed ${seed}, step ${step}: ${rows} rows left to settle, ${still} still logged (owed: ${owed.slice(0, 6).join(', ')}) after: ${did.slice(-8).join('; ')}`)
          break
        }
        if (step % 10 === 0) await letGo()
      }
    }
    expect(apart).toEqual([])
    // The walk met each case: a settle by block is what the log is for.
    expect(settled.some).toBeGreaterThan(SEEDS)
    expect(settled.tags).toBeGreaterThan(0)
    expect(settled.lineage).toBeGreaterThan(0)
    // No write logs every block: that is for an index made before the log.
    expect(settled.all).toBe(0)
  }, 120_000)
})
