// A node's versions, and Restore (H2, docs/plans/history.md).
//
// Restore stays inside the page (the author's answer, 2026-10-08): "reverts
// must have their effects contained to the reverted row … added rows stay,
// removed since come back. But nothing on other rows can change, even if it
// means duplicating nodes." So, walking the page as the version held it:
//
//   - a row only this page holds takes back the version's text, note, tags
//     and fields, and its place and order under its parent;
//   - a row removed since comes back where it was: out of the trash, or made
//     again from the version, with its id;
//   - a row that also lives elsewhere (a clone, a row moved to another page,
//     a node a field outside points at) is never touched: when the version
//     held it otherwise, a copy of the version's row and everything under it
//     takes its place here, and the node elsewhere stays exactly as it is;
//   - a row added since stays, after the row it follows now.
//
// A value that lives in a property (its node has no row of its own) is walked
// as a row is (backlog #96, docs/plans/restore-through-properties.md): it
// takes back its text and the rows under it, comes out of the Trash into its
// property (its Library entry, which the removal made, gone again), or is
// made again with its id. What a property names, a node with a row
// elsewhere, is that node's own: named again, never written.
//
// Everything it writes is the rows of the blocks it touched and the child
// lists of the page's parents it reordered, read before and after into a
// receipt: undo writes the one back, redo the other.

import { randomUUID } from 'node:crypto'
import { flattenOrgLabel, newBlockId, parseViewLayout, parseViewWhere, present, now as clockNow } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { indexToKey } from '@aleph/org'
import {
  LIBRARY_BLOCK_ID,
  type TrashValueFrom,
  type BlockView,
  type NodeVersion,
  type RestoreReceipt,
  type RowSnapshot,
  type ViewSortKey,
} from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { readShowFields, storedCardPicture, writeViewRow, type ViewRow } from '../services/views.js'
import { fileInLibrary, reconcileLibraryFilingOf, reconcileSubtree, sortLibrary, valueTargets } from '../services/library-filing.js'
import { ownFieldsBelowArm, rowsBelowArm } from '../services/node-places.js'
import { notifyGraphChanged } from '../ipc/graph-changed.js'
import { statement } from '../db/statements.js'
import { stubLinksToGone } from '../org-sync/links-to-gone.js'
import { makeStub } from '../org-sync/load.js'
import { nodeValueLabel } from '../services/value-labels.js'
import { bringBackRemovedNode, heldFrom, trashLeftNode } from '../services/value-removal.js'
import { settleStoredSources } from '../services/tag-fields.js'
import { settleCalendarTagsOf } from '../services/calendar-tags.js'
import { placeholders, quoteIdent } from '../db/sql.js'
import { valuesOf, valuesSignature } from './restore-values.js'

/**
 * Live blocks under `rootId`, itself included: through every row, and
 * through a field to a value that lives there (`node-places.ts`).
 */
export function subtreeIds(db: Database, rootId: string): Set<string> {
  const live = (id: string) => `${id} NOT IN (SELECT block_id FROM trash)`
  const rows = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT ?
         UNION ${rowsBelowArm('sub', live('p.block_id'))}
         UNION ${ownFieldsBelowArm('sub', live('v.ref_block_id'))}
       )
       SELECT id FROM sub`,
    )
    .pluck()
    .all(rootId) as string[]
  return new Set(rows)
}

/** `blockId`'s versions, newest first, with what each changed under it as it is now. */
export async function nodeVersions(ctx: Ctx, blockId: string): Promise<NodeVersion[]> {
  if (ctx.history === undefined) return []
  // The edit just made is a version before the list is read.
  await ctx.settleVersion?.()
  const entries = await ctx.history.versionsOf(blockId)
  const under = subtreeIds(ctx.db, blockId)
  under.delete(blockId)
  return entries.map(e => ({
    commit: e.commit,
    at: e.at,
    writer: e.writer,
    first: e.blocks === null,
    self: e.blocks === null || e.blocks.includes(blockId),
    changed: e.blocks === null ? 0 : e.blocks.filter(b => under.has(b)).length,
  }))
}

// --- rows ------------------------------------------------------------------

const ids = (list: Iterable<string>) => JSON.stringify([...list])
const IN = 'IN (SELECT value FROM json_each(?))'

/** The per-block tables, in the order they are written back: a built row's line too (docs/plans/built-text.md, D7). */
const BLOCK_TABLES = ['block_tags', 'block_properties', 'block_search_queries', 'block_trails', 'block_hidden_fields', 'block_template_declines', 'block_views', 'built_rows', 'trash'] as const

/** A list's view, as `block_views` holds it. */
const VIEW_COLUMNS = 'sort_by, sort_property_id, sort_desc, group_property_id, hide_done, show_fields, show_path, where_query, layout, card_picture, card_picture_property_id, numbered'

function snapshot(db: Database, blocks: Iterable<string>, parents: Iterable<string>): RowSnapshot {
  const b = ids(blocks)
  const p = ids(parents)
  const all = (sql: string, arg: string) => statement(db, sql).all(arg) as Array<Record<string, unknown>>
  const snap: RowSnapshot = {
    blocks: all(`SELECT * FROM blocks WHERE id ${IN}`, b),
    placements: all(`SELECT * FROM placements WHERE parent_id ${IN}`, p),
    block_property_values: all(
      `SELECT v.* FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id ${IN}`,
      b,
    ),
  }
  for (const t of BLOCK_TABLES) snap[t] = all(`SELECT * FROM ${t} WHERE block_id ${IN}`, b)
  return snap
}

function insertRows(db: Database, table: string, rows: Array<Record<string, unknown>>): void {
  for (const row of rows) {
    const cols = Object.keys(row)
    statement(db, `INSERT INTO ${quoteIdent(table)} (${cols.map(quoteIdent).join(', ')}) VALUES (${placeholders(cols.length)})`).run(
      ...cols.map(c => row[c] as never),
    )
  }
}

/** Write `snap` back over the rows of `blocks` and the child lists of `parents`. */
function applySnapshot(db: Database, blocks: readonly string[], parents: readonly string[], snap: RowSnapshot): void {
  const b = ids(blocks)
  const p = ids(parents)
  db.transaction(() => {
    statement(db, `DELETE FROM placements WHERE parent_id ${IN}`).run(p)
    statement(db, `DELETE FROM block_property_values WHERE property_id IN (SELECT id FROM block_properties WHERE block_id ${IN})`).run(b)
    for (const t of BLOCK_TABLES) statement(db, `DELETE FROM ${t} WHERE block_id ${IN}`).run(b)
    // A block's row is updated in place: deleting it would take its places
    // outside the page with it.
    const kept = new Set<string>()
    for (const row of snap['blocks'] ?? []) {
      const cols = Object.keys(row)
      statement(db, `INSERT INTO blocks (${cols.map(quoteIdent).join(', ')}) VALUES (${placeholders(cols.length)})
         ON CONFLICT(id) DO UPDATE SET ${cols.filter(c => c !== 'id').map(c => `${quoteIdent(c)} = excluded.${quoteIdent(c)}`).join(', ')}`).run(...cols.map(c => row[c] as never))
      kept.add(row['id'] as string)
    }
    // What the snapshot doesn't hold was made since: only the page holds it.
    for (const id of blocks) if (!kept.has(id)) statement(db, 'DELETE FROM blocks WHERE id = ?').run(id)
    insertRows(db, 'placements', snap['placements'] ?? [])
    for (const t of BLOCK_TABLES) insertRows(db, t, snap[t] ?? [])
    insertRows(db, 'block_property_values', snap['block_property_values'] ?? [])
  })()
}

/**
 * A block's own rows as two comparable strings: its row in `blocks` (text, kind, task), and what its other tables hold
 * (fields, tags, query, a trail's question, its view). Restore writes the second only where it differs.
 */
interface OwnRows {
  block: string
  tables: string
}

function ownRows(db: Database, id: string): OwnRows | null {
  const block = statement(
    db,
    `SELECT content, type, kind, template_tag, template_source_id, note, task_state, closed_at, planning, last_repeat, code_header, aliases, icon, cover
       FROM blocks WHERE id = ?`,
  ).get(id)
  if (block === undefined) return null
  const tags = statement(db, 'SELECT tag FROM block_tags WHERE block_id = ? AND implied = 0 ORDER BY tag', { pluck: true }).all(id)
  // A value as the file writes it, and the row's own text only where it holds no value: a load and a
  // session fill that column differently (backlog #96).
  const props = (
    statement(db, 'SELECT id, key, value, source, property_id FROM block_properties WHERE block_id = ? ORDER BY key').all(id) as Array<{
      id: string
      key: string
      value: string
      source: string
      property_id: string | null
    }>
  ).map(p => {
    const values = valuesSignature(db, p.id)
    return [p.key, values.length === 0 ? p.value : null, p.source, p.property_id, values]
  })
  const query = statement(db, 'SELECT query_json FROM block_search_queries WHERE block_id = ?', { pluck: true }).get(id) ?? null
  const trail = statement(db, 'SELECT from_id, from_label, to_id, to_label FROM block_trails WHERE block_id = ?', { raw: true }).get(id) ?? null
  const hidden = statement(db, 'SELECT property_id FROM block_hidden_fields WHERE block_id = ? ORDER BY property_id', { pluck: true }).all(id)
  const declined = statement(db, 'SELECT source_id FROM block_template_declines WHERE block_id = ? ORDER BY source_id', { pluck: true }).all(id)
  const view = statement(db, `SELECT ${VIEW_COLUMNS} FROM block_views WHERE block_id = ?`).get(id) ?? null
  return { block: JSON.stringify(block), tables: JSON.stringify([tags, props, query, hidden, view, trail, declined]) }
}

/** A stored layout as a view's field: none for the outline. */
function layoutField(text: string | null): Pick<BlockView, 'layout'> {
  const layout = parseViewLayout(text)
  return layout === null ? {} : { layout }
}

interface Child {
  id: string
  isReference: boolean
}

function childrenOf(db: Database, parent: string, live: boolean): Child[] {
  const rows = statement(
    db,
    `SELECT block_id, is_reference FROM placements WHERE parent_id = ?
       ${live ? 'AND block_id NOT IN (SELECT block_id FROM trash)' : ''}
       ORDER BY position`,
  ).all(parent) as Array<{ block_id: string; is_reference: number }>
  return rows.map(r => ({ id: r.block_id, isReference: r.is_reference !== 0 }))
}

// --- Restore -----------------------------------------------------------------

/**
 * Restore `pageId`'s page from the version in `version` (a clean scratch
 * index of it) into the live index, inside the page. Returns the receipt.
 */
export function restoreVersion(ctx: Ctx, version: Database, pageId: string): RestoreReceipt {
  const live = ctx.db
  const now = clockNow()
  const page = subtreeIds(live, pageId)

  const exists = (id: string) => statement(live, 'SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
  // Each node's own rows are read once: nothing is written until the plan is whole.
  const own = { version: new Map<string, OwnRows | null>(), live: new Map<string, OwnRows | null>() }
  const rowsOf = (side: 'version' | 'live', id: string): OwnRows | null => {
    const known = own[side].get(id)
    if (known !== undefined) return known
    const read = ownRows(side === 'version' ? version : live, id)
    own[side].set(id, read)
    return read
  }
  /** The node's own rows differ: its row in `blocks`, or what its other tables hold. */
  const ownDiffers = (id: string) => rowsOf('version', id)?.block !== rowsOf('live', id)?.block || tablesDiffer(id)
  const tablesDiffer = (id: string) => rowsOf('version', id)?.tables !== rowsOf('live', id)?.tables
  /** A definition live in the index, or none: a property whose definition is gone since has nothing to bind to. */
  const definition = (id: unknown) => id === null || statement(live, 'SELECT 1 FROM property_definitions WHERE id = ?').get(id) !== undefined
  const trashed = (id: string) => statement(live, 'SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
  /** Has a place outside the page, the Library and `parent` aside. */
  const placedOutside = (id: string, parent: string | null = null) =>
    (statement(live, 'SELECT parent_id FROM placements WHERE block_id = ?', { pluck: true }).all(id) as Array<string | null>).some(
      p => p !== null && p !== LIBRARY_BLOCK_ID && p !== parent && !page.has(p),
    )
  /** A field outside the page points at it. */
  const heldOutside = (id: string) =>
    (
      statement(
        live,
        `SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
         WHERE v.ref_block_id = ?`,
        { pluck: true },
      ).all(id) as string[]
    ).some(h => !page.has(h))
  /** Lives elsewhere: a place outside the page, or a field outside pointing at it. */
  const shared = (id: string) => placedOutside(id) || heldOutside(id)
  /** The values that live in `id`'s properties, the same in the version and live, in order (backlog #96). */
  const livingValues = (id: string): string[] | null => {
    const v = valuesOf(version, id, definition).flatMap(x => (x.lives ? [x.ref] : []))
    const l = valuesOf(live, id, () => true).flatMap(x => (x.lives && !trashed(x.ref) ? [x.ref] : []))
    return v.length === l.length && v.every((r, i) => r === l[i]) ? v : null
  }
  /** The version's subtree and the live one are the same, row for row, and through a property to each value that lives there. */
  const sameSubtree = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return true
    seen.add(id)
    if (ownDiffers(id)) return false
    const v = childrenOf(version, id, false)
    const l = childrenOf(live, id, true)
    if (v.length !== l.length || v.some((c, i) => c.id !== present(l[i]).id)) return false
    const values = livingValues(id)
    return values !== null && v.every(c => sameSubtree(c.id, seen)) && values.every(r => sameSubtree(r, seen))
  }
  /** `holder`'s properties name `node`. */
  const holds = (holder: string, node: string) =>
    statement(live, 'SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?').get(holder, node) !==
    undefined

  // The plan: whose own rows to write, which to copy, and every child list.
  const writeOwn = new Set<string>()
  const untrash = new Set<string>()
  /** Values out of the Trash whose Library entry their removal made: it goes with them. */
  const unfile = new Set<string>()
  const copies = new Map<string, string>()
  /** Each node copied, to its one copy: two places of it here are two places of that (backlog #1919). */
  const copyOf = new Map<string, string>()
  const lists = new Map<string, Child[]>()
  const claimed = new Set<string>()
  /** `parent>child` placements a copy took the place of. */
  const replaced = new Set<string>()
  /** `holder>node`, a value of the version's, to the node the holder's property names in its place: a copy (backlog #96). */
  const rebind = new Map<string, string>()
  /** The node `to`'s value names in place of the version's `ref`: its copy or its line's new node, or the version's. */
  const bind = (to: string, ref: string): string => rebind.get(`${to}>${ref}`) ?? ref
  let copied = 0

  /** The copy of the version's `from` and everything under it, under fresh ids. */
  const copySubtree = (from: string): string => {
    const made = copyOf.get(from)
    if (made !== undefined) return made
    const fresh = newBlockId()
    copyOf.set(from, fresh)
    copies.set(fresh, from)
    copied += 1
    const kids = childrenOf(version, from, false)
    lists.set(
      fresh,
      kids.map(k => ({ id: k.isReference ? k.id : copySubtree(k.id), isReference: k.isReference })),
    )
    // A copy holds copies of the values that live in its properties: naming the original's would tie the two (backlog #96).
    for (const v of valuesOf(version, from, definition)) if (v.lives) rebind.set(`${fresh}>${v.ref}`, copySubtree(v.ref))
    return fresh
  }
  /** Holders whose tables are written though the version's and the live ones read the same: a value names a copy now. */
  const rebound = new Set<string>()
  /** `holder`'s property names a copy of the version's `node` and everything under it, and the holder is written. */
  const copyValue = (holder: string, node: string) => {
    rebind.set(`${holder}>${node}`, copySubtree(node))
    writeOwn.add(holder)
    rebound.add(holder)
  }

  const walk = (parent: string, seen = new Set<string>()) => {
    if (seen.has(parent)) return
    seen.add(parent)
    const result: Child[] = []
    for (const v of childrenOf(version, parent, false)) {
      const c = v.id
      if (v.isReference) {
        // A reference shows a node held elsewhere: the placement comes back
        // while the node is there to show.
        if (exists(c) && !trashed(c)) result.push(v)
        continue
      }
      const placedHere = childrenOf(live, parent, true).some(k => k.id === c)
      if (exists(c) && !trashed(c) && shared(c)) {
        // Lives elsewhere: left as it is, here as it was, or a copy of the version's.
        if (placedHere && sameSubtree(c)) result.push(v)
        else {
          result.push({ id: copySubtree(c), isReference: false })
          replaced.add(`${parent}>${c}`)
        }
        continue
      }
      if (exists(c) && trashed(c)) {
        // Its places outside the page would come back with it, and a field outside that names it would name
        // it live again (backlog #1920): a copy instead.
        if (placedOutside(c, parent) || heldOutside(c)) {
          result.push({ id: copySubtree(c), isReference: false })
          continue
        }
        untrash.add(c)
      }
      // Trashed and gone from the index since (the next open drops a
      // trashed block's rows, and keeps it on the trash list for the Trash
      // view, TV1): it comes back out of the trash, its rows the version's.
      if (!exists(c) && trashed(c)) untrash.add(c)
      if (ownDiffers(c) || untrash.has(c)) writeOwn.add(c)
      claimed.add(c)
      result.push(v)
      walk(c, seen)
    }
    lists.set(parent, result)
    walkValues(parent, seen)
  }

  /** A value's trash row says a removal from its property put it there (`trashLeftNode`). */
  const removedFromProperty = (id: string) =>
    statement(live, 'SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL AND value_from IS NOT NULL').get(id) !== undefined
  /**
   * Whether the value `c` of `parent`'s property comes back in place, planned as a row's. Held outside the page too
   * (#1920's test, as for a row), it is never written: `parent` names it while it is as it was, and a copy of the
   * version's otherwise.
   */
  const takeBack = (parent: string, c: string): boolean => {
    if (exists(c) && shared(c)) {
      if (trashed(c) || !holds(parent, c) || !sameSubtree(c)) copyValue(parent, c)
      return false
    }
    if (trashed(c)) {
      untrash.add(c)
      if (removedFromProperty(c)) unfile.add(c)
    }
    if (untrash.has(c) || ownDiffers(c)) writeOwn.add(c)
    claimed.add(c)
    return true
  }
  /** The values that live in `parent`'s properties, walked as its rows are (backlog #96). */
  const walkValues = (parent: string, seen: Set<string>) => {
    for (const v of valuesOf(version, parent, definition)) if (v.lives && takeBack(parent, v.ref)) walk(v.ref, seen)
  }

  if (ownDiffers(pageId)) writeOwn.add(pageId)
  walk(pageId)

  // Rows added since stay, after the row they follow now; a row moved back
  // to where it was leaves the page parent it moved to.
  const pageParents = new Set<string>(lists.keys())
  for (const c of claimed) {
    for (const p of statement(live, 'SELECT parent_id FROM placements WHERE block_id = ?', { pluck: true }).all(c) as string[]) {
      if (page.has(p)) pageParents.add(p)
    }
  }
  const finalLists = new Map<string, Child[]>()
  for (const parent of pageParents) {
    if (copies.has(parent)) {
      finalLists.set(parent, lists.get(parent) ?? [])
      continue
    }
    const fromVersion = lists.get(parent) ?? []
    const inVersion = new Set(fromVersion.map(c => c.id))
    const out = [...fromVersion]
    let after = -1
    for (const k of childrenOf(live, parent, true)) {
      const at = out.findIndex(c => c.id === k.id)
      if (at >= 0) {
        after = at
        continue
      }
      if (claimed.has(k.id) && !inVersion.has(k.id)) continue
      if (replaced.has(`${parent}>${k.id}`)) continue
      out.splice(after + 1, 0, k)
      after += 1
    }
    // A row coming out of the Trash is among them, so the parent it was moved to before gives it up (backlog #1916).
    const current = childrenOf(live, parent, false).filter(c => untrash.has(c.id) || !trashed(c.id))
    const same = current.length === out.length && current.every((c, i) => c.id === present(out[i]).id)
    if (!same) finalLists.set(parent, out)
  }

  // What each holder written names (backlog #96, #107), as [to, from]: a value written as its line is made anew with
  // its holder, the line it held live deleted, and a named node gone for good comes back holding its name alone.
  /** A line's new node, to the version's. */
  const lines = new Map<string, string>()
  /** A named node gone for good, to its name. */
  const goneValues = new Map<string, string>()
  /** Live line nodes of the holders written that the version doesn't hold. */
  const dropLines = new Set<string>()
  const nameOf = (id: string) => {
    const row = statement(version, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as { content: string; kind: string | null } | undefined
    return flattenOrgLabel(nodeValueLabel(row?.content ?? '', row?.kind ?? null))
  }
  const planNamed = (to: string, from: string) => {
    for (const v of valuesOf(version, from, definition)) {
      if (v.line !== null) {
        const fresh = newBlockId()
        lines.set(fresh, v.ref)
        rebind.set(`${to}>${v.ref}`, fresh)
      } else if (!rebind.has(`${to}>${v.ref}`) && !exists(v.ref) && !writeOwn.has(v.ref)) goneValues.set(v.ref, nameOf(v.ref))
    }
  }
  // The writer names a line's node by its id (`valueHeadings`), so the version can hold the very node live: it is made
  // anew too, and the one live goes unless the version holds it as no line.
  const planOldLines = (id: string) => {
    const held = new Set(valuesOf(version, id, () => true).flatMap(v => (v.line === null ? [v.ref] : [])))
    for (const v of valuesOf(live, id, () => true)) if (v.line !== null && !held.has(v.ref)) dropLines.add(v.ref)
  }
  // The nodes whose tables are written: the ones that differ, or that come back out of the Trash or from nothing. A row
  // whose title alone changed keeps its fields, and their values keep their nodes.
  const retable = new Set([...writeOwn].filter(id => rebound.has(id) || untrash.has(id) || !exists(id) || tablesDiffer(id)))
  for (const id of retable) planNamed(id, id)
  for (const [fresh, from] of copies) planNamed(fresh, from)
  // A value typed into a written holder's property since the version (Q1, answer A, 2026-12-30): it stays, after the
  // version's values, as a row added since stays; in a property that takes one value the version's takes its place,
  // and it goes to the Trash as a value you replace does.
  /** The value rows typed since that each holder keeps, with their property rows. */
  const staying = new Map<string, TypedSince[]>()
  /** The values replaced, each with the row and the property it leaves. */
  const leaving: Array<{ id: string; from: TrashValueFrom | null }> = []
  const planTypedSince = (id: string) => {
    const held = new Set(valuesOf(version, id, () => true).map(v => v.ref))
    for (const v of valuesOf(live, id, () => true)) {
      if (!v.lives || trashed(v.ref) || claimed.has(v.ref) || held.has(v.ref)) continue
      const kept = typedSince(live, id, v.ref)
      if (takesSeveral(live, kept.prop) || !holdsIn(version, id, kept.prop)) staying.set(id, [...(staying.get(id) ?? []), kept])
      else leaving.push({ id: v.ref, from: heldFrom(live, id, v.ref) })
    }
  }
  // A node the version doesn't hold keeps its tables as they are (`copyOwnTables` writes none), and every value with them.
  const inBoth = (id: string) => exists(id) && rowsOf('version', id) !== null
  for (const id of retable) {
    if (!inBoth(id)) continue
    planOldLines(id)
    planTypedSince(id)
  }

  const written = [...new Set<string>([...writeOwn, ...untrash, ...copies.keys(), ...lines.keys(), ...goneValues.keys(), ...dropLines])]
  const parents = [...finalLists.keys()]
  const before = snapshot(live, written, parents)
  // The nodes the page's fields named before: a field holding a node with a
  // row files it (docs/plans/exact-clones.md, revised 2026-11-19).
  const namedBefore = valueTargets(live, written)

  const copying: CopyContext = { version, live, now, definition, bind }
  const stubs = live.transaction(() => {
    for (const id of untrash) statement(live, 'DELETE FROM trash WHERE block_id = ?').run(id)
    // Every node's own row first, then what each holds: a value can't name a node before its row is there (backlog #96).
    for (const id of writeOwn) copyBlockRow(copying, id, id)
    for (const [fresh, from] of copies) copyBlockRow(copying, from, fresh)
    for (const [fresh, from] of lines) copyBlockRow(copying, from, fresh)
    for (const [id, name] of goneValues) makeStub(live, id, name, false, now)
    for (const id of retable) {
      copyOwnTables(copying, id, id)
      keepTypedSince(live, staying.get(id) ?? [])
    }
    for (const [fresh, from] of copies) copyOwnTables(copying, from, fresh)
    for (const [parent, list] of finalLists) {
      const existing = new Map(
        (statement(live, 'SELECT block_id, id FROM placements WHERE parent_id = ?').all(parent) as Array<{ block_id: string; id: string }>).map(
          r => [r.block_id, r.id],
        ),
      )
      // Trashed rows keep their placement, so a restore from the trash still finds it.
      statement(live, 'DELETE FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash)').run(parent)
      list.forEach((c, i) => {
        statement(live, `INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(block_id, parent_id) DO UPDATE SET position = excluded.position`)
          .run(existing.get(c.id) ?? randomUUID(), c.id, parent, indexToKey(i), now, c.isReference ? 1 : 0)
      })
    }
    // A value back in its property leaves the Library its removal filed it in.
    for (const id of unfile) statement(live, 'DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(id, LIBRARY_BLOCK_ID)
    // A line its holder no longer names is no node a file writes.
    for (const id of dropLines) statement(live, 'DELETE FROM blocks WHERE id = ? AND NOT EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = ?)').run(id, id)
    // The Library keeps its pages in the order they were made (EA12).
    if (finalLists.has(LIBRARY_BLOCK_ID)) sortLibrary(live)
    // As a load of the files reads what was written: each field's source by the tags its node has now
    // (backlog #1918), and a node, filed in the Library, for a link whose own is gone for good (#1917).
    settleStoredSources(live, written)
    return stubLinksToGone(live, now, written, 'linking')
  })()

  const blocks = [...written, ...stubs]
  const after = snapshot(live, blocks, parents)
  // Outside the rows a snapshot holds: the Trash and the Library of a value replaced, which undo and redo run again.
  const left = leaving.filter(l => trashLeftNode(ctx, l.id, l.from))
  // The Library files what the page's rows hold now, and what they held.
  reconcileSubtree(ctx, pageId)
  reconcileLibraryFilingOf(ctx, namedBefore)
  ctx.requestOrgSync()
  notifyGraphChanged()
  return {
    blocks,
    parents,
    before,
    after,
    restored: writeOwn.size,
    copied,
    unfiled: [...unfile],
    left,
  }
}

/** Undo or redo a Restore: write the receipt's rows back. */
export function applyRestoreReceipt(ctx: Ctx, receipt: RestoreReceipt, side: 'before' | 'after'): void {
  const namedBefore = valueTargets(ctx.db, receipt.blocks)
  if (side === 'before') for (const l of receipt.left) bringBackRemovedNode(ctx, l.id)
  applySnapshot(ctx.db, receipt.blocks, receipt.parents, receipt[side])
  // A value taken out of the Trash had a Library entry, which no child list in the receipt holds.
  for (const id of receipt.unfiled) {
    const filed = statement(ctx.db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(id, LIBRARY_BLOCK_ID) !== undefined
    if (side === 'before' && !filed) fileInLibrary(ctx.db, id)
    if (side === 'after' && filed) statement(ctx.db, 'DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(id, LIBRARY_BLOCK_ID)
  }
  if (side === 'after') for (const l of receipt.left) trashLeftNode(ctx, l.id, l.from)
  for (const parent of receipt.parents) reconcileSubtree(ctx, parent)
  // The blocks too: a node made for a link has its place in the Library alone.
  reconcileLibraryFilingOf(ctx, [...namedBefore, ...receipt.blocks])
  ctx.requestOrgSync()
  notifyGraphChanged()
}

/** A value typed into a property since the version: its row of `block_property_values`, and its property's row. */
interface TypedSince {
  prop: Record<string, unknown>
  value: Record<string, unknown>
}

/** `holder`'s first value naming `node`, and its property's row, as the live index holds them. */
function typedSince(live: Database, holder: string, node: string): TypedSince {
  const value = statement(
    live,
    `SELECT v.* FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
      WHERE bp.block_id = ? AND v.ref_block_id = ? ORDER BY bp.key, v.position LIMIT 1`,
  ).get(holder, node) as Record<string, unknown>
  const prop = statement(live, 'SELECT * FROM block_properties WHERE id = ?').get(value['property_id']) as Record<string, unknown>
  return { prop, value }
}

/** A property takes several values: it has no definition, or its definition says so. */
function takesSeveral(live: Database, prop: Record<string, unknown>): boolean {
  const field = prop['property_id'] as string | null
  if (field === null) return true
  const multi = statement(live, 'SELECT multi FROM property_definitions WHERE id = ?', { pluck: true }).get(field) as number | undefined
  return multi !== 0
}

/** `holder`'s row in `db` of the property `prop` is a row of: the same definition, or the same name where it has none. */
function propertyRowOf(db: Database, holder: string, prop: Record<string, unknown>): string | undefined {
  const field = prop['property_id'] as string | null
  return (
    field === null
      ? statement(db, 'SELECT id FROM block_properties WHERE block_id = ? AND property_id IS NULL AND key = ?', { pluck: true }).get(holder, prop['key'])
      : statement(db, 'SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?', { pluck: true }).get(holder, field)
  ) as string | undefined
}

/** `db`'s `holder` holds a value in the property `prop` is a row of. */
function holdsIn(db: Database, holder: string, prop: Record<string, unknown>): boolean {
  const row = propertyRowOf(db, holder, prop)
  return row !== undefined && statement(db, 'SELECT 1 FROM block_property_values WHERE property_id = ?').get(row) !== undefined
}

/** The values typed since that a holder keeps, written back after the version's: into the row of their property, made when it has none, last. */
function keepTypedSince(live: Database, kept: readonly TypedSince[]): void {
  for (const { prop, value } of kept) {
    const found = propertyRowOf(live, prop['block_id'] as string, prop)
    if (found === undefined) insertRows(live, 'block_properties', [prop])
    const row = found ?? (prop['id'] as string)
    const next = statement(live, 'SELECT COALESCE(MAX(position), -1) + 1 FROM block_property_values WHERE property_id = ?', { pluck: true }).get(row) as number
    insertRows(live, 'block_property_values', [{ ...value, property_id: row, position: next }])
  }
}

/** What writing a node's rows from the version needs: both indexes, the time, which definitions are live, and the node a value names. */
interface CopyContext {
  version: Database
  live: Database
  now: number
  definition: (id: unknown) => boolean
  bind: (to: string, ref: string) => string
}

/** `from`'s row of `blocks` in the version, written onto `to` in the live index. */
function copyBlockRow({ version, live, now }: CopyContext, from: string, to: string): void {
  const block = statement(version, 'SELECT * FROM blocks WHERE id = ?').get(from) as Record<string, unknown> | undefined
  if (block === undefined) return
  const current = statement(live, 'SELECT * FROM blocks WHERE id = ?').get(to) as Record<string, unknown> | undefined
  // The published mark follows the instance, which History doesn't take back: a node keeps the mark it has
  // now, and a copy under a new id takes none (docs/plans/n4-publish.md, 4.3). Not part of `ownRows`.
  const published = from === to ? ((current?.['published'] as string | null | undefined) ?? null) : null
  const row: Record<string, unknown> = { ...block, id: to, updated_at: now, published, ...(current === undefined && from !== to ? { created_at: now } : {}) }
  const cols = Object.keys(row)
  if (current === undefined) {
    statement(live, `INSERT INTO blocks (${cols.map(quoteIdent).join(', ')}) VALUES (${placeholders(cols.length)})`).run(...cols.map(c => row[c] as never))
    return
  }
  // Only the columns that differ: every column an UPDATE names fires its triggers (the search words, the links,
  // the labels), whether its value changed or not.
  const changed = cols.filter(c => c !== 'id' && c !== 'created_at' && row[c] !== current[c])
  if (changed.length === 0) return
  statement(live, `UPDATE blocks SET ${changed.map(c => `${quoteIdent(c)} = ?`).join(', ')} WHERE id = ?`).run(...changed.map(c => row[c] as never), to)
}

/** `from`'s own rows in the version but its row of `blocks`, written onto `to` in the live index. */
function copyOwnTables({ version, live, now, definition, bind }: CopyContext, from: string, to: string): void {
  if (statement(version, 'SELECT 1 FROM blocks WHERE id = ?').get(from) === undefined) return
  // Its own tags, as the version's file wrote them. One its Calendar level
  // gives stands by the setting, whatever the version held (`services/calendar-tags.ts`).
  statement(live, 'DELETE FROM block_tags WHERE block_id = ? AND implied = 0').run(to)
  for (const t of statement(version, 'SELECT * FROM block_tags WHERE block_id = ? AND implied = 0').all(from) as Array<Record<string, unknown>>) {
    const own = statement(live, 'UPDATE block_tags SET implied = 0, created_at = ? WHERE block_id = ? AND tag = ? AND implied = 1').run(t['created_at'], to, t['tag']).changes > 0
    if (!own) statement(live, 'INSERT OR IGNORE INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)').run(to, t['tag'], t['created_at'])
  }
  settleCalendarTagsOf(live, [to])

  statement(live, 'DELETE FROM block_properties WHERE block_id = ?').run(to)
  for (const p of statement(version, 'SELECT * FROM block_properties WHERE block_id = ?').all(from) as Array<Record<string, unknown>>) {
    // A field whose definition is gone since has nothing to bind to.
    if (!definition(p['property_id'])) continue
    const propId = from === to ? (p['id'] as string) : randomUUID()
    statement(live, `INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(propId, to, p['key'], p['value'], p['source'], (p['property_id']) ?? null, p['created_at'], now)
    for (const v of statement(version, 'SELECT * FROM block_property_values WHERE property_id = ? ORDER BY position')
      .all(p['id']) as Array<Record<string, unknown>>) {
      // A load gives every value a node: one with none names nothing to write (backlog #96).
      const ref = v['ref_block_id'] as string | null
      if (ref === null) continue
      statement(live, `INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(from === to ? (v['id']) : randomUUID(), propId, v['value'], bind(to, ref), v['position'], v['created_at'], now)
    }
  }

  statement(live, 'DELETE FROM block_search_queries WHERE block_id = ?').run(to)
  const q = statement(version, 'SELECT query_json FROM block_search_queries WHERE block_id = ?', { pluck: true }).get(from) as string | undefined
  if (q !== undefined) statement(live, 'INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, ?)').run(to, q, now)

  statement(live, 'DELETE FROM block_trails WHERE block_id = ?').run(to)
  const t = statement(version, 'SELECT from_id, from_label, to_id, to_label FROM block_trails WHERE block_id = ?').get(from) as
    | { from_id: string | null; from_label: string; to_id: string | null; to_label: string }
    | undefined
  if (t !== undefined) {
    statement(live, 'INSERT INTO block_trails (block_id, from_id, from_label, to_id, to_label, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      to,
      t.from_id,
      t.from_label,
      t.to_id,
      t.to_label,
      now,
    )
  }

  statement(live, 'DELETE FROM block_hidden_fields WHERE block_id = ?').run(to)
  for (const h of statement(version, 'SELECT property_id FROM block_hidden_fields WHERE block_id = ?', { pluck: true }).all(from) as string[]) {
    if (definition(h)) statement(live, 'INSERT INTO block_hidden_fields (block_id, property_id, created_at) VALUES (?, ?, ?)').run(to, h, now)
  }
  // The Template rows taken out of it, each while its row is in the index
  // (docs/plans/template-rows-you-delete.md).
  statement(live, 'DELETE FROM block_template_declines WHERE block_id = ?').run(to)
  for (const s of statement(version, 'SELECT source_id FROM block_template_declines WHERE block_id = ? ORDER BY created_at, rowid', { pluck: true }).all(from) as string[]) {
    statement(live, 'INSERT OR IGNORE INTO block_template_declines (block_id, source_id, created_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM blocks WHERE id = ?)')
      .run(to, s, now, s)
  }

  // The list's view (V1); a field gone since is left out of it.
  const view = statement(version, `SELECT ${VIEW_COLUMNS} FROM block_views WHERE block_id = ?`).get(from) as Omit<ViewRow, 'block_id'> | undefined
  let restored: BlockView | null = null
  if (view !== undefined) {
    const sortGone = view.sort_property_id !== null && !definition(view.sort_property_id)
    const by = (sortGone ? null : view.sort_by) as ViewSortKey | null
    restored = {
      sort: by === null || (by === 'field' && view.sort_property_id === null) ? null : { by, propertyId: by === 'field' ? view.sort_property_id : null, desc: view.sort_desc === 1 },
      groupPropertyId: view.group_property_id !== null && definition(view.group_property_id) ? view.group_property_id : null,
      hideDone: view.hide_done === 1,
      showFields: readShowFields(view.show_fields)?.filter(definition) ?? null,
      showPath: view.show_path === 1,
      where: parseViewWhere(view.where_query),
      ...layoutField(view.layout),
      ...storedCardPicture(view.card_picture, view.card_picture_property_id !== null && definition(view.card_picture_property_id) ? view.card_picture_property_id : null),
      ...(view.numbered === 1 ? { numbered: true } : {}),
    }
  }
  writeViewRow(live, to, restored, now)
}
