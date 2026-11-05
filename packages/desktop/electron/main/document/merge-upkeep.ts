// The upkeep a merge needs (EA13b, docs/plans/ea13-devices-in-sync.md, §5),
// run by the computer that writes the files over what a take wrote, so two
// devices never make the same copy twice. Each gesture ran its follow-ups on
// its own device's state; the merge joins two states, and the follow-ups run
// again on the joined one, for what the take brought:
//
// - A tag given: its Template on the block, as `addTag` seeds it. A row added
//   to #book's Template on one device reaches a book tagged on the other.
// - A Template row made, or given its first text: its tag's Template
//   everywhere, as the row's first keystroke broadcasts it. A tag whose
//   lineage changed, the same, as `setTagExtends` does.
// - A Template row trashed: the trash's cascade over its copies, as
//   `trashBlock` runs it; and a copy new to this computer of a row in the
//   trash goes as the cascade would have taken it.
// - Two tags of one name, made on two devices before they met (`renameTag`
//   refuses a name in use, so none other makes them): one, the first under
//   Tags, which every device orders alike, taking the other's fields,
//   Template rows, settings and links.
// - A task box and the field it maps agree, by the box (T9), as the box's
//   gesture keeps them; a merge can keep one device's box and the other's
//   field.
//
// What a follow-up only adds where something is missing finds the rest done
// by the gesture itself. The load's other passes stay out: they mend what an
// edit outside Aleph leaves, and some act on a state you hold on purpose or
// while you type (a copy you removed, a row that is one link until its blur),
// which a pass at each take would undo on the other computer.

import type { Database } from 'better-sqlite3'
import { FIELDS_KIND, TEMPLATE_KIND } from '@aleph/org'
import { TAGS_BLOCK_ID, formatOrgLink } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { ensureTagContainers } from '../org-sync/load.js'
import { ensureTagContainer, getTagContainer, rebindPropertyValueRef, reconcileTagFields, syncTagTemplate, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { positionAfterLast } from '../services/positions.js'
import { blocksAtOrBelow, lineageOf, wouldCycle } from '../services/tag-lineage.js'
import { reconcileTaskFieldsAtLoad } from '../services/tag-tasks.js'
import { cascadeTrashTemplateCopies } from '../services/trash.js'
import { settleTrashHeld } from '../services/trash-held.js'

/** What a take wrote, as the follow-ups read it. */
export interface MergeTouched {
  /** The blocks whose rows it wrote, came or went. */
  blocks: Iterable<string>
  /** Those the index held no row of. */
  made: Iterable<string>
  /** Those it gave a tag. */
  tagged: Iterable<string>
  /** Those it gave a text where they had none. */
  filled: Iterable<string>
  /** The tags whose lineage it changed. */
  extended: Iterable<string>
  /** The blocks it put in the trash or took out. */
  trashed: Iterable<string>
}

/** How far up a parent chain the walks go: past it, a list placed inside itself. */
const DEPTH = 64

/** The follow-ups over what a take wrote, in one transaction. */
export function settleMerge(ctx: Ctx, now: number, touched: MergeTouched): void {
  const { db } = ctx
  const exists = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  const live = (ids: Iterable<string>) => [...new Set(ids)].filter(id => exists.get(id) !== undefined)
  const blocks = live(touched.blocks)
  const made = live(touched.made)
  const tagged = live(touched.tagged)
  const filled = live(touched.filled)
  const extended = live(touched.extended)
  const trashed = live(touched.trashed)
  if (blocks.length + made.length + tagged.length + filled.length + extended.length + trashed.length === 0) return
  db.transaction(() => {
    const parentOf = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? ORDER BY rowid LIMIT 1', { pluck: true })
    const kindOf = statement(db, 'SELECT kind FROM blocks WHERE id = ?', { pluck: true })
    const nameOf = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
    const inTrash = statement(db, 'SELECT 1 FROM trash WHERE block_id = ?', { pluck: true })

    // Two tags of one name, joined first: what follows reads one tag. A tag
    // block new to this computer alone: one restored from the trash beside a
    // tag made since is two tags of your own, which a merge didn't make.
    const newTags = made.filter(id => parentOf.get(id) === TAGS_BLOCK_ID)
    const kept = joinTagsOfOneName(ctx, now, newTags)
    // A row the other held of its own goes into the kept tag's Template, as a load files one.
    if (kept.length > 0) ensureTagContainers(db, now, kept)

    // The Templates. A tag whose Template gained a row with text, whose
    // lineage changed, or that a join gave the other's rows, reaches every
    // block at or below it; a block given a tag takes that tag's.
    const everywhere = new Set<string>()
    for (const id of [...new Set([...made, ...filled])]) {
      const tag = templateTagOf(id)
      if (tag !== null) everywhere.add(tag)
    }
    for (const id of [...extended, ...kept]) {
      const name = nameOf.get(id) as string | undefined
      if (name !== undefined) everywhere.add(name)
    }
    for (const tag of [...everywhere].sort()) if (blocksAtOrBelow(db, tag).length > 0) syncTagTemplate(ctx, tag, now)
    const given = new Set(tagged)
    const carried = statement(db, 'SELECT tag FROM block_tags WHERE block_id = ?', { pluck: true })
    const reached = new Set<string>()
    for (const id of given) for (const tag of carried.all(id) as string[]) for (const l of lineageOf(db, tag)) reached.add(l.tag)
    for (const tag of [...reached].sort()) {
      if (everywhere.has(tag)) continue
      const targets = blocksAtOrBelow(db, tag).filter(id => given.has(id))
      if (targets.length > 0) syncTagTemplate(ctx, tag, now, targets)
    }

    // A Template row the take put in the trash takes its copies with it; a
    // copy new here of a row in the trash goes, unless it holds something of yours.
    let trashes = 0
    for (const id of trashed) {
      if (inTrash.get(id) === undefined || templateTagOf(id) === null) continue
      cascadeTrashTemplateCopies(ctx, id, now)
      trashes++
    }
    trashes += strayCopies(db, now, made)

    // Each task box and the field it maps.
    reconcileTaskFieldsAtLoad(db, now, blocks)
    if (trashes > 0) settleTrashHeld(db)

    /** The tag whose Template holds `id`, by name; null for a block under none. */
    function templateTagOf(id: string): string | null {
      let x: string | null = id
      let child: string | null = null
      for (let depth = 0; x !== null && depth < DEPTH; depth++) {
        const parent: string | null = (parentOf.get(x) as string | null | undefined) ?? null
        if (parent === TAGS_BLOCK_ID) return child !== null && kindOf.get(child) === TEMPLATE_KIND ? ((nameOf.get(x) as string | undefined) ?? null) : null
        child = x
        x = parent
      }
      return null
    }
  })()
}

/**
 * The copies among `made` whose Template row is in the trash: each goes as
 * the trash's cascade would have taken it (`cascadeTrashTemplateCopies`),
 * unless it is in two places, a value names it, or a row of your own stands
 * under it. The number trashed.
 */
function strayCopies(db: Database, now: number, made: readonly string[]): number {
  if (made.length === 0) return 0
  const copies = statement(
    db,
    `SELECT id FROM blocks WHERE id IN (SELECT value FROM json_each(?)) AND template_source_id IN (SELECT block_id FROM trash)
       AND id NOT IN (SELECT block_id FROM trash)`,
    { pluck: true },
  ).all(JSON.stringify(made)) as string[]
  const places = statement(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', { pluck: true })
  const valued = statement(db, 'SELECT 1 FROM block_property_values WHERE ref_block_id = ? LIMIT 1', { pluck: true })
  const ownRows = statement(
    db,
    `SELECT 1 FROM placements p JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = ? AND b.template_source_id IS NULL AND b.id NOT IN (SELECT block_id FROM trash) LIMIT 1`,
    { pluck: true },
  )
  const trash = statement(db, 'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
  let n = 0
  for (const id of copies) {
    if ((places.get(id) as number) > 1 || valued.get(id) !== undefined || ownRows.get(id) !== undefined) continue
    trash.run(id, now)
    n++
  }
  return n
}

/**
 * Two live tag blocks of one name among `tagBlocks`' names, joined into the
 * first under Tags (`DocumentReader.tagId`'s pick, which the index already
 * reads the name as). The ids kept.
 */
function joinTagsOfOneName(ctx: Ctx, now: number, tagBlocks: readonly string[]): string[] {
  const { db } = ctx
  if (tagBlocks.length === 0) return []
  const names = statement(
    db,
    `SELECT DISTINCT b.content FROM blocks b JOIN placements p ON p.block_id = b.id
      WHERE p.parent_id = '${TAGS_BLOCK_ID}' AND b.id IN (SELECT value FROM json_each(?)) AND b.content != ''`,
    { pluck: true },
  ).all(JSON.stringify(tagBlocks)) as string[]
  const ofName = statement(
    db,
    `SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = '${TAGS_BLOCK_ID}' AND b.content = ? AND b.id NOT IN (SELECT block_id FROM trash)
      ORDER BY p.position, p.rowid`,
    { pluck: true },
  )
  const kept: string[] = []
  for (const name of names) {
    const [first, ...others] = ofName.all(name) as string[]
    if (first === undefined || others.length === 0) continue
    for (const other of others) joinTag(ctx, now, first, other, name)
    kept.push(first)
  }
  return kept
}

/** `other`, a second tag block of `name`, joined into `kept`. */
function joinTag(ctx: Ctx, now: number, kept: string, other: string, name: string): void {
  const { db } = ctx
  const childrenOf = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid')
  const holds = statement(db, 'SELECT 1 FROM placements WHERE parent_id = ? AND block_id = ?', { pluck: true })
  const moveTo = statement(db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  const dropPlace = statement(db, 'DELETE FROM placements WHERE id = ?')
  const moveAll = (from: string, to: string) => {
    for (const c of childrenOf.all(from) as Array<{ id: string; block_id: string }>) {
      if (holds.get(to, c.block_id) !== undefined) dropPlace.run(c.id)
      else moveTo.run(to, positionAfterLast(db, to), c.id)
    }
  }

  // Its fields, its Template's rows, and any row of its own, which the
  // containers' pass files into the Template.
  const containers: string[] = []
  for (const kind of [FIELDS_KIND, TEMPLATE_KIND]) {
    const from = getTagContainer(ctx, other, kind)
    if (from === null) continue
    containers.push(from)
    moveAll(from, ensureTagContainer(ctx, kept, kind, now))
  }
  for (const c of childrenOf.all(other) as Array<{ id: string; block_id: string }>) {
    if (containers.includes(c.block_id)) continue
    if (holds.get(kept, c.block_id) !== undefined) dropPlace.run(c.id)
    else moveTo.run(kept, positionAfterLast(db, kept), c.id)
  }
  const fields = getTagContainer(ctx, kept, FIELDS_KIND)
  if (fields !== null) reconcileTagFields(ctx, fields)

  // Its settings, where the kept tag has none of its own; the tags it
  // extends, unless that would close a loop; the tags that extend it, and
  // the tag it is a default of, now the kept one.
  for (const table of ['tag_colors', 'tag_tasks', 'tag_clippings', 'tag_children']) {
    const columns = (db.prepare(`SELECT name FROM pragma_table_info('${table}')`).pluck().all() as string[]).filter(c => c !== 'tag_id')
    const list = columns.join(', ')
    db.prepare(`INSERT OR IGNORE INTO ${table} (tag_id${columns.length > 0 ? `, ${list}` : ''}) SELECT ?${columns.length > 0 ? `, ${list}` : ''} FROM ${table} WHERE tag_id = ?`).run(kept, other)
  }
  const extendsOf = db.prepare('SELECT parent_id, position FROM tag_extends WHERE tag_id = ? ORDER BY position').all(other) as Array<{ parent_id: string; position: number }>
  const extendNext = statement(db, 'SELECT COALESCE(MAX(position), -1) + 1 FROM tag_extends WHERE tag_id = ?', { pluck: true })
  for (const e of extendsOf) {
    if (e.parent_id === kept || wouldCycle(db, kept, e.parent_id)) continue
    db.prepare('INSERT OR IGNORE INTO tag_extends (tag_id, parent_id, position) VALUES (?, ?, ?)').run(kept, e.parent_id, extendNext.get(kept))
  }
  for (const tagId of db.prepare('SELECT tag_id FROM tag_extends WHERE parent_id = ?').pluck().all(other) as string[]) {
    if (tagId === kept || wouldCycle(db, tagId, kept)) continue
    db.prepare('INSERT OR IGNORE INTO tag_extends (tag_id, parent_id, position) VALUES (?, ?, ?)').run(tagId, kept, extendNext.get(tagId))
  }
  db.prepare('UPDATE OR IGNORE tag_children SET child_id = ? WHERE child_id = ?').run(kept, other)

  // Links to it, in texts and in values, and its places outside Tags: a pin, a clone.
  const linkTo = new RegExp(`\\[\\[id:${other}\\](?:\\[(?:[^\\]]|\\](?!\\]))*\\])?\\]`, 'g')
  const texts = db
    .prepare(
      "SELECT id, content FROM blocks WHERE id IN (SELECT source_id FROM block_links WHERE target = ? AND kind = 'id' AND source_kind = 'block')",
    )
    .all(other) as Array<{ id: string; content: string }>
  for (const t of texts) {
    const after = t.content.replace(linkTo, formatOrgLink(kept, name))
    if (after !== t.content) updateBlock(ctx, t.id, after, null)
  }
  for (const valueId of db.prepare('SELECT id FROM block_property_values WHERE ref_block_id = ?').pluck().all(other) as string[]) {
    rebindPropertyValueRef(ctx, valueId, kept, name)
  }
  db.prepare(`UPDATE OR IGNORE placements SET block_id = ? WHERE block_id = ? AND parent_id != '${TAGS_BLOCK_ID}'`).run(kept, other)

  // It goes, with its emptied containers: History keeps the version before.
  const gone = [other, ...containers]
  db.prepare('DELETE FROM placements WHERE block_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(gone))
  db.prepare('DELETE FROM blocks WHERE id IN (SELECT value FROM json_each(?))').run(JSON.stringify(gone))
}
