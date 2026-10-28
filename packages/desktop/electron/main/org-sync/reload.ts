// A reload by heading (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md, §1).
//
// The index holds what a load of `before` builds (P1's guarantee). A reload
// brings it to what a load of `after` builds by writing only what differs:
// both texts are read by the load's own walks (`./load.ts`), each with the
// trash file grafted in as the load reads it, and compared heading by
// heading. A heading whose own rows read differently is written again; the
// places under a parent whose list reads differently are written again,
// each keeping the id it had (the windows key rows by it); a heading gone
// takes its rows with it. The load's repair passes then run, and the
// session's triggers record every write: the next save writes back what the
// passes changed, and the windows hear a change set naming what changed.
//
// A text it can't make exactly returns a reason, and the caller rebuilds.
// `reload.test.ts` holds the result equal to a full load of `after`, over
// random edits.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import {
  ANCHOR_IDS,
  DAYS_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  extractInlineLinks,
  graftTrash,
  indexToKey,
  parse,
  parsePreamble,
  resolveDrawerKey,
  type OrgBlock,
} from '@aleph/org'
import { generateNKeysBetween } from '@aleph/shared'
import { seedIfNeeded } from '../db/seed.js'
import { statement } from '../db/statements.js'
import { syncTagTemplate } from '../services/blocks.js'
import { dropCalendarBlocksFromLibrary, sortCalendar } from '../services/calendar-blocks.js'
import { reconcileFilingInOrder, refileInLibrary } from '../services/library-filing.js'
import { dropSchemaBlocksFromLibrary } from '../services/schema-blocks.js'
import { loadTagChildren, type PendingChildren } from '../services/tag-children.js'
import { ensureTagColors } from '../services/tag-colors.js'
import { settleStoredSources } from '../services/tag-fields.js'
import { blocksAtOrBelow, lineageOf, loadTagExtends, type PendingExtends } from '../services/tag-lineage.js'
import { reconcileTaskFieldsAtLoad } from '../services/tag-tasks.js'
import { settleTrashHeld } from '../services/trash-held.js'
import { readDrawerView } from '../services/views.js'
import { convertDayClonesToLinks, convertSoleLinkWrappers } from './clone-repairs.js'
import { settleDateValues } from './date-stamps.js'
import {
  clearOrphanTemplateMarks,
  collapseDuplicatePlacements,
  definitionIds,
  ensureTagContainers,
  makeStub,
  readBindings,
  readDefinitions,
  readFieldLookups,
  readTree,
  trashTemplateGhosts,
  writeBindings,
  writeDefinitions,
  writeTagTasks,
  writeTree,
  type DefinitionHeading,
  type FieldLookups,
  type LoadOptions,
  type TagBindings,
  type TreeBlock,
  type TreeLookups,
  type TreeScope,
  type TreeStep,
} from './load.js'

/** The org file's text and the trash file's, as one version of the workspace. */
export interface WorkspaceTexts {
  text: string
  trash: string
}

export type Reloaded =
  | {
      ok: true
      /** Headings whose own rows were written again, came or went. */
      headings: number
      /** Parents whose places were written again. */
      lists: number
      /** The blocks whose own rows were written, came or went: the editors showing one take its text. */
      changed: string[]
      /** The headings that read differently in the text: what the toast counts. */
      outside: number
    }
  | { ok: false; reason: string }

/** A place in a parent's list: the block placed, and how (`home`, `link`, `ref`, `def`). */
interface Entry {
  block: string
  key: string
}

/** One version read by the load's walks. */
interface Read {
  blocks: OrgBlock[]
  trashed: Map<string, number>
  definitions: DefinitionHeading[]
  bindings: TagBindings
  tree: TreeStep[]
  /** Each heading of the tree, by id. */
  byId: Map<string, TreeBlock>
  /** Each definition, by id. */
  defs: Map<string, DefinitionHeading>
  /** Each parent's places, in order: an entry's index is its slot. */
  entries: Map<string, Entry[]>
  /** Each parent's places as one string a comparison reads. */
  lists: Map<string, string>
  /** Each block's places, in file order: the parents, as one string. */
  placesOf: Map<string, string>
  /** Each heading's index in the order a load inserts its block: the definitions, then the tree. */
  order: Map<string, number>
}

function read(texts: WorkspaceTexts): Read {
  const grafted = graftTrash(parse(texts.text), parse(texts.trash))
  const blocks = grafted.blocks
  const definitions = readDefinitions(blocks)
  const bindings = readBindings(blocks, new Set(grafted.trashed.keys()))
  const tree = readTree(blocks, definitionIds(definitions))
  const byId = new Map<string, TreeBlock>()
  const entries = new Map<string, Entry[]>()
  const parents = new Map<string, string[]>()
  const order = new Map<string, number>()
  const place = (parentId: string, block: string, key: string) => {
    const list = entries.get(parentId)
    if (list === undefined) entries.set(parentId, [{ block, key }])
    else list.push({ block, key })
    const of = parents.get(block)
    if (of === undefined) parents.set(block, [parentId])
    else of.push(parentId)
  }
  // Pass 1 writes the definitions before the tree.
  for (const d of definitions) {
    order.set(d.id, order.size)
    place(PROPERTIES_BLOCK_ID, d.id, `def ${d.id}`)
  }
  for (const step of tree) {
    if (step.kind === 'link') {
      place(step.parentId, step.target, `${step.reference ? 'ref' : 'link'} ${step.target}`)
      continue
    }
    byId.set(step.id, step)
    if (!order.has(step.id)) order.set(step.id, order.size)
    if (step.slot !== null && step.parentId !== null) place(step.parentId, step.id, `home ${step.id}`)
  }
  return {
    blocks,
    trashed: grafted.trashed,
    definitions,
    bindings,
    tree,
    byId,
    defs: new Map(definitions.map(d => [d.id, d])),
    entries,
    lists: new Map([...entries].map(([k, list]) => [k, list.map(e => e.key).join('\n')])),
    placesOf: new Map([...parents].map(([k, list]) => [k, list.join('\n')])),
    order,
  }
}

/** What a heading's own rows are read from: everything but its level and its place. */
function ownOf(step: TreeBlock): string {
  const { level: _level, ...heading } = step.heading
  return JSON.stringify([heading, step.valueHeading, step.parentId === TAGS_BLOCK_ID, step.ownDate, step.dateAbove])
}

function defOf(d: DefinitionHeading): string {
  const { level: _level, ...heading } = d.heading
  return JSON.stringify(heading)
}

/** Each tag's bindings and required keys, as one string a comparison reads. */
function bindingsByTag(b: TagBindings): Map<string, string> {
  const out = new Map<string, string[]>()
  const add = (tag: string, entry: string) => {
    const list = out.get(tag)
    if (list === undefined) out.set(tag, [entry])
    else list.push(entry)
  }
  for (const x of b.bindings) add(x.tag, `${x.propertyId} ${x.position}`)
  for (const [tag, key] of b.required) add(tag, `required ${key}`)
  return new Map([...out].map(([tag, entries]) => [tag, entries.join('\n')]))
}

/** Whether two readings of the definitions name every key alike. */
function sameFields(x: FieldLookups, y: FieldLookups): boolean {
  if (x.propDefNames.size !== y.propDefNames.size) return false
  for (const [id, name] of x.propDefNames) if (y.propDefNames.get(id) !== name) return false
  return true
}

/** Whether a heading's drawer keys (its values, hidden fields and view) name other fields under `y`. */
function keysReadDifferently(h: OrgBlock, x: FieldLookups, y: FieldLookups): boolean {
  const keys = [...h.properties.map(([k]) => k), ...h.hiddenKeys]
  const name = (l: FieldLookups, key: string) => {
    const id = resolveDrawerKey(key, l.propDefIds, l.propSlugToIds)
    return id === null ? null : `${id} ${l.propDefNames.get(id)}`
  }
  if (keys.some(k => name(x, k) !== name(y, k))) return true
  if (h.viewSort === null && h.viewGroup === null && h.viewShow === null) return false
  const view = (l: FieldLookups) => JSON.stringify(readDrawerView(h, key => resolveDrawerKey(key, l.propDefIds, l.propSlugToIds)))
  return view(x) !== view(y)
}

/** The rows a heading owns, besides its block and its places. */
const OWN_TABLES: ReadonlyArray<[table: string, column: string]> = [
  ['block_tags', 'block_id'],
  ['block_hidden_fields', 'block_id'],
  ['block_views', 'block_id'],
  ['block_search_queries', 'block_id'],
  ['block_trails', 'block_id'],
  ['tag_colors', 'tag_id'],
  ['tag_extends', 'tag_id'],
  ['tag_tasks', 'tag_id'],
  ['tag_clippings', 'tag_id'],
  ['tag_children', 'tag_id'],
  ['property_definitions', 'id'],
]

/**
 * Bring the index from what a load of `before` builds to what a load of
 * `after` builds, writing what differs. `opts` is the load's (the template
 * broadcast).
 */
export function reloadByHeading(
  db: Database,
  before: WorkspaceTexts,
  after: WorkspaceTexts,
  opts: Pick<LoadOptions, 'syncTagTemplate'> & {
    now?: number
    /**
     * The id a place written anew takes when another index holds it: the
     * rebuild behind the window's catch-up takes the kept index's (§2).
     */
    placementId?: (blockId: string, parentId: string) => string | undefined
  } = {},
): Reloaded {
  const now = opts.now ?? Date.now()
  // The same texts: nothing to read. A rebuild behind the window whose
  // files nothing wrote while it built catches up so (§2).
  if (before.text === after.text && before.trash === after.trash) return { ok: true, headings: 0, lists: 0, changed: [], outside: 0 }
  const b = read(before)
  const a = read(after)

  // The index's ids are the ones `before` names: a heading there with none
  // would have one only the index knows.
  if (b.tree.some(s => s.kind === 'block' && s.minted) || b.definitions.some(d => d.heading.id === null)) {
    return { ok: false, reason: 'the text the index holds has a heading with no id' }
  }
  for (const id of ANCHOR_IDS) {
    if ((b.byId.has(id) || b.defs.has(id)) && !a.byId.has(id) && !a.defs.has(id)) {
      return { ok: false, reason: `an anchor's heading went (${id})` }
    }
  }

  // What differs: headings whose own rows read differently, came or went.
  const own = new Set<string>()
  const went = new Set<string>()
  for (const [id, step] of a.byId) {
    const was = b.byId.get(id)
    if (step.minted || was === undefined || ownOf(was) !== ownOf(step)) own.add(id)
  }
  for (const [id, d] of a.defs) {
    const was = b.defs.get(id)
    if (was === undefined || defOf(was) !== defOf(d)) own.add(id)
  }
  for (const id of [...b.byId.keys(), ...b.defs.keys()]) {
    if (!a.byId.has(id) && !a.defs.has(id)) went.add(id)
  }
  // A heading that stopped or started being a definition reads anew.
  for (const id of a.byId.keys()) if (b.defs.has(id)) own.add(id)
  for (const id of a.defs.keys()) if (b.byId.has(id)) own.add(id)

  const lists = new Set<string>()
  for (const [parent, entries] of a.lists) if (b.lists.get(parent) !== entries) lists.add(parent)
  for (const parent of b.lists.keys()) if (!a.lists.has(parent)) lists.add(parent)

  // What the text changed itself, before what a rename reaches, as the
  // toast counts it: a heading typed with no id is its parent's change.
  const outside = new Set([...[...own].filter(id => a.byId.get(id)?.minted !== true), ...went, ...lists])

  const tagsBefore = bindingsByTag(b.bindings)
  const tagsAfter = bindingsByTag(a.bindings)
  const tags = new Set<string>()
  for (const [tag, entries] of tagsAfter) if (tagsBefore.get(tag) !== entries) tags.add(tag)
  for (const tag of tagsBefore.keys()) if (!tagsAfter.has(tag)) tags.add(tag)

  // A tag is named by its heading: one renamed, come or gone changes what
  // every `:EXTENDS:` and `:CHILDREN:` naming it reads.
  const tagNames = new Set<string>()
  for (const [id, step] of b.byId) {
    if (step.parentId === TAGS_BLOCK_ID && (own.has(id) || went.has(id))) tagNames.add(step.heading.content)
  }
  for (const [id, step] of a.byId) {
    if (step.parentId === TAGS_BLOCK_ID && own.has(id)) tagNames.add(step.heading.content)
  }
  if (tagNames.size > 0) {
    for (const [id, step] of a.byId) {
      if (step.parentId !== TAGS_BLOCK_ID) continue
      const h = step.heading
      if (h.extends.some(n => tagNames.has(n)) || (h.tagChildren !== null && tagNames.has(h.tagChildren))) own.add(id)
    }
  }

  const trashChanged = [...a.trashed].some(([id, at]) => b.trashed.get(id) !== at) || [...b.trashed.keys()].some(id => !a.trashed.has(id))
  const preamble = parsePreamble(after.text)

  if (own.size === 0 && went.size === 0 && lists.size === 0 && tags.size === 0 && !trashChanged && preamble === parsePreamble(before.text)) {
    return { ok: true, headings: 0, lists: 0, changed: [], outside: 0 }
  }

  db.pragma('foreign_keys = OFF')
  try {
    db.transaction(() => {
      // How each drawer key reads now, before a definition changes.
      const fieldsBefore = readFieldLookups(db)
      const preambleNow = db.prepare('SELECT text FROM org_preamble WHERE id = 1').pluck().get() as string | undefined
      if ((preambleNow ?? '') !== preamble) {
        db.prepare('DELETE FROM org_preamble').run()
        if (preamble !== '') db.prepare('INSERT INTO org_preamble (id, text) VALUES (1, ?)').run(preamble)
      }

      // The trash's entries, as the trash file and the org file give them.
      const unseed = db.prepare('DELETE FROM trash WHERE block_id = ?')
      for (const id of b.trashed.keys()) if (!a.trashed.has(id)) unseed.run(id)
      const seed = db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
      for (const [id, at] of [...a.trashed].reverse()) if (b.trashed.get(id) !== at) seed.run(id, at)

      // Each heading read anew loses the rows it had; one gone, its block too.
      const valuesOf = db.prepare(
        'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?',
      ).pluck()
      const unplaced = db.prepare('SELECT NOT EXISTS (SELECT 1 FROM placements WHERE block_id = ?)').pluck()
      const dropValues = db.prepare('DELETE FROM block_property_values WHERE property_id IN (SELECT id FROM block_properties WHERE block_id = ?)')
      const dropFields = db.prepare('DELETE FROM block_properties WHERE block_id = ?')
      const dropBlock = db.prepare('DELETE FROM blocks WHERE id = ?')
      const drops = OWN_TABLES.map(([table, column]) => db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`))
      const isHeading = (id: string) => a.byId.has(id) || a.defs.has(id) || b.byId.has(id) || b.defs.has(id)
      const dropped = new Set<string>()
      // What a heading read anew named before: the passes look at those too.
      const linksOf = db.prepare("SELECT target FROM block_links WHERE source_kind = 'block' AND source_id = ?").pluck()
      const tagsOf = db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck()
      const namedBefore = new Set<string>()
      const carriedBefore = new Set<string>()
      const dropOwn = (id: string) => {
        if (dropped.has(id)) return
        dropped.add(id)
        for (const t of linksOf.all(id) as string[]) namedBefore.add(t)
        for (const t of tagsOf.all(id) as string[]) carriedBefore.add(t)
        // A whole-line value's block is the load's own, made again with the value.
        for (const ref of valuesOf.all(id) as Array<string | null>) {
          if (ref !== null) namedBefore.add(ref)
          if (ref !== null && !isHeading(ref) && unplaced.get(ref) === 1) dropBlock.run(ref)
        }
        dropValues.run(id)
        dropFields.run(id)
        for (const drop of drops) drop.run(id)
        dropBlock.run(id)
      }
      for (const id of went) dropOwn(id)
      for (const id of own) if (a.defs.has(id) || b.defs.has(id)) dropOwn(id)
      // A heading gone leaves its places to its parents' lists: one the text
      // still lists it in (a placement line) keeps it, as a load does.

      // A list read anew keeps its places at its start and its end that read
      // alike, and writes the ones between, each keeping its id, at keys
      // between its neighbours: a row added to a long list writes one place.
      // A list the index holds otherwise than the text is written whole.
      const kept = new Map<string, string>()
      const keys = new Map<string, Map<number, string>>()
      /** Blocks placed again: a list's middle, before and after. */
      const placed = new Set<string>()
      const placeOf = db.prepare('SELECT id, position FROM placements WHERE parent_id = ? AND block_id = ?')
      const placesUnder = db.prepare('SELECT id, block_id FROM placements WHERE parent_id = ?')
      const dropPlace = db.prepare('DELETE FROM placements WHERE id = ?')
      for (const parent of lists) {
        const was = b.entries.get(parent) ?? []
        const is = a.entries.get(parent) ?? []
        let start = 0
        let end = 0
        while (start < was.length && start < is.length && was[start]!.key === is[start]!.key) start++
        while (end < was.length - start && end < is.length - start && was[was.length - 1 - end]!.key === is[is.length - 1 - end]!.key) end++
        // The rows the index holds for the text's neighbours and middle, each
        // found by its block: a block is under a parent once.
        let between: string[] | null = null
        let middle: Array<{ id: string; block: string }> = []
        if (new Set(was.map(e => e.block)).size === was.length) {
          const row = (block: string) => placeOf.get(parent, block) as { id: string; position: string } | undefined
          const lo = start > 0 ? row(was[start - 1]!.block) : null
          const hi = end > 0 ? row(was[was.length - end]!.block) : null
          const rows = was.slice(start, was.length - end).map(e => ({ block: e.block, row: row(e.block) }))
          if (lo !== undefined && hi !== undefined && rows.every(r => r.row !== undefined)) {
            try {
              between = generateNKeysBetween(lo?.position ?? null, hi?.position ?? null, is.length - start - end)
              middle = rows.map(r => ({ id: r.row!.id, block: r.block }))
            } catch {
              between = null
            }
          }
        }
        // Otherwise, written whole.
        if (between === null) {
          start = 0
          end = 0
          middle = (placesUnder.all(parent) as Array<{ id: string; block_id: string }>).map(r => ({ id: r.id, block: r.block_id }))
        }
        for (const r of middle) {
          kept.set(`${r.block} ${parent}`, r.id)
          placed.add(r.block)
          dropPlace.run(r.id)
        }
        const at = new Map<number, string>()
        for (let slot = start; slot < is.length - end; slot++) {
          at.set(slot, between === null ? indexToKey(slot) : between[slot - start]!)
          placed.add(is[slot]!.block)
        }
        keys.set(parent, at)
      }
      const scope: TreeScope = {
        own: id => own.has(id),
        place: (parent, slot) => keys.get(parent)?.get(slot) ?? null,
        placementId: (blockId, parentId) => {
          const key = `${blockId} ${parentId}`
          const id = opts.placementId?.(blockId, parentId) ?? kept.get(key)
          if (id === undefined) return randomUUID()
          kept.delete(key)
          return id
        },
      }

      // A block in several places is written in full at the one inserted
      // first, which after a load is the first in the file
      // (`serialize-data.ts`, `setCanonical`): its places go in again in the
      // file's order wherever that order changed, or one was placed again.
      const reorder = new Set<string>()
      for (const [id, parents] of a.placesOf) {
        if (parents.includes('\n') && (b.placesOf.get(id) !== parents || placed.has(id))) reorder.add(id)
      }

      writeDefinitions(db, a.definitions, now, scope)
      if (tags.size > 0) {
        const dropTag = db.prepare('DELETE FROM tag_properties WHERE tag = ?')
        for (const tag of tags) dropTag.run(tag)
        writeBindings(db, a.bindings, now, tags)
      }
      const fields = readFieldLookups(db)
      // A field renamed, come or gone changes what a drawer key names: each
      // heading whose keys read differently now is read anew.
      if (!sameFields(fieldsBefore, fields)) {
        for (const [id, step] of a.byId) {
          if (!own.has(id) && keysReadDifferently(step.heading, fieldsBefore, fields)) own.add(id)
        }
      }
      for (const id of own) dropOwn(id)

      const lookups: TreeLookups = { ...fields, pendingExtends: [] as PendingExtends[], pendingTagTasks: [], pendingChildren: [] as PendingChildren[] }
      writeTree(db, a.tree, now, lookups, scope)

      // The places of a block in several, in the file's order.
      if (reorder.size > 0) {
        const of = db.prepare('SELECT * FROM placements WHERE block_id = ? ORDER BY rowid')
        const drop = db.prepare('DELETE FROM placements WHERE id = ?')
        for (const id of reorder) {
          const rows = of.all(id) as Array<Record<string, unknown> & { parent_id: string }>
          const order = a.placesOf.get(id)!.split('\n')
          const rank = (r: { parent_id: string }) => {
            const i = order.indexOf(r.parent_id)
            return i === -1 ? order.length : i
          }
          const sorted = rows.map((r, i) => ({ r, i })).sort((x, y) => rank(x.r) - rank(y.r) || x.i - y.i).map(e => e.r)
          if (sorted.every((r, i) => r === rows[i])) continue
          for (const r of rows) drop.run(r['id'])
          for (const r of sorted) {
            const cols = Object.keys(r)
            statement(db, `INSERT INTO placements (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map(c => r[c]))
          }
        }
      }

      settle(db, now, opts, {
        a,
        b,
        own,
        went,
        lists,
        placed,
        tags,
        named: namedBefore,
        tagsBefore: carriedBefore,
        trashMoved: new Set([...a.trashed.keys(), ...b.trashed.keys()].filter(id => a.trashed.get(id) !== b.trashed.get(id))),
        lookups,
      })
    })()
  } finally {
    db.pragma('foreign_keys = ON')
  }
  return { ok: true, headings: own.size + went.size, lists: lists.size, changed: [...own, ...went], outside: outside.size }
}

/** What a reload wrote, for the passes after it. */
interface Touched {
  a: Read
  b: Read
  /** Headings whose own rows were written. */
  own: ReadonlySet<string>
  went: ReadonlySet<string>
  /** Parents whose lists were written. */
  lists: ReadonlySet<string>
  /** Blocks placed again, before and after. */
  placed: ReadonlySet<string>
  /** Tags whose bindings were written, by name. */
  tags: ReadonlySet<string>
  /** What the headings read anew linked to or held as values before. */
  named: ReadonlySet<string>
  /** The tags they carried before. */
  tagsBefore: ReadonlySet<string>
  /** Trash entries that came, went or moved. */
  trashMoved: ReadonlySet<string>
  lookups: TreeLookups
}

/**
 * The load's repair passes (`runRepairPasses`), each over what the reload
 * touched, in the order a load makes its rows: the file's. Each pass's own
 * code runs, taking the ids it looks at (`among`).
 */
function settle(db: Database, now: number, opts: Pick<LoadOptions, 'syncTagTemplate'>, t: Touched): void {
  const { a, b } = t
  const ctx = { db, requestOrgSync: () => {} }
  // In the order a load inserts them; what the passes made, after, as made.
  const rank = (id: string) => a.order.get(id) ?? Number.MAX_SAFE_INTEGER
  const inOrder = (ids: Iterable<string>) => [...new Set(ids)].map((id, i) => ({ id, i })).sort((x, y) => rank(x.id) - rank(y.id) || x.i - y.i).map(e => e.id)
  const written = inOrder([...t.own, ...t.placed])
  const tagsUnder = () => new Set(db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all(TAGS_BLOCK_ID) as string[])

  // What the trash holds, before the passes read it, as a load settles it
  // first: when the reload wrote where the trash is.
  const inTrash = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck()
  const nearTrash = t.trashMoved.size > 0 || [...t.own, ...t.went, ...t.placed, ...t.lists].some(id => inTrash.get(id) !== undefined)
  if (nearTrash) settleTrashHeld(db)

  // 1a, 1b: the tags each tag extends, its child tag and its task setting,
  // for the tags read anew. A name no tag has makes one.
  const tagsAtStart = tagsUnder()
  loadTagExtends(db, t.lookups.pendingExtends, now)
  loadTagChildren(db, t.lookups.pendingChildren, now)
  writeTagTasks(db, t.lookups.pendingTagTasks)
  const madeTags = [...tagsUnder()].filter(id => !tagsAtStart.has(id))

  // 2, 3: template marks with no source, and empty copies nothing was built on.
  clearOrphanTemplateMarks(db, [...t.own])
  const parentsOfMoved = [...t.trashMoved].flatMap(id => (a.placesOf.get(id) ?? b.placesOf.get(id) ?? '').split('\n').filter(Boolean))
  trashTemplateGhosts(db, now, [...written, ...t.lists, ...t.named, ...parentsOfMoved])

  // The tags whose blocks, containers, bindings or Template the reload
  // wrote, by name: and above a block read anew, the tag whose Template
  // holds it.
  const tagBlocks = new Set<string>(madeTags)
  const changedTags = new Set<string>(t.tags)
  const templates = new Set<string>()
  const above = (r: Read, id: string) => r.byId.get(id)?.parentId ?? (r.defs.has(id) ? PROPERTIES_BLOCK_ID : null)
  for (const id of [...t.own, ...t.went, ...t.placed, ...t.lists]) {
    for (const r of [a, b]) {
      let x: string | null = id
      let child: string | null = null
      for (let depth = 0; x !== null && depth < 64; depth++) {
        const parent = above(r, x)
        if (parent === TAGS_BLOCK_ID) {
          tagBlocks.add(x)
          const name = r.byId.get(x)?.heading.content
          if (name !== undefined) {
            changedTags.add(name)
            if (child !== null && r.byId.get(child)?.heading.kind === TEMPLATE_KIND) templates.add(name)
          }
          break
        }
        child = x
        x = parent
      }
    }
  }

  // 3b, 3b': each such tag's containers, and every tag's colour.
  ensureTagContainers(db, now, [...tagBlocks])
  ensureTagColors(db)

  // 4. The broadcast: a tag whose Template changed reaches every block it
  // reaches; any other tag, the blocks read anew that carry it, and the
  // carriers above a template copy read anew, whose missing rows come back.
  const carriers = new Set<string>([...t.own, ...t.placed, ...t.lists])
  for (const id of [...t.own, ...t.placed, ...t.lists, ...t.went]) {
    for (const r of [a, b]) {
      let x: string | undefined = id
      for (let depth = 0; x !== undefined && r.byId.get(x)?.heading.templateTag != null && depth < 64; depth++) {
        x = r.byId.get(x)?.parentId ?? undefined
      }
      if (x !== undefined) carriers.add(x)
    }
  }
  for (const name of changedTags) for (const id of blocksAtOrBelow(db, name)) carriers.add(id)
  const carried = db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck()
  const broadcast = new Set<string>([...templates, ...t.tagsBefore])
  for (const id of carriers) {
    for (const tag of carried.all(id) as string[]) for (const l of lineageOf(db, tag)) broadcast.add(l.tag)
  }
  for (const name of changedTags) broadcast.add(name)
  if (opts.syncTagTemplate !== undefined) {
    // In the load's order, by name.
    for (const tag of [...broadcast].sort()) {
      // A tag no block carries, and none below it: the load runs the tags
      // carried, and the ones above them, and makes a tag block for each.
      const reach = blocksAtOrBelow(db, tag)
      if (reach.length === 0) continue
      const targets = templates.has(tag) ? reach : reach.filter(id => carriers.has(id))
      syncTagTemplate(ctx, tag, now, inOrder(targets))
    }
  }

  // 5, 6: a block named with no heading gets a row, in the order a load
  // meets its first link; one nothing names any more goes.
  const stubs = settleNamed(db, now, a, inOrder([...linksIn(db, written), ...t.went, ...t.named]))

  // 8, 8b: each field row's source, and a task its mapped field disagrees with.
  const sourced = inOrder([...t.own, ...[...changedTags].flatMap(name => blocksAtOrBelow(db, name))])
  settleStoredSources(db, sourced)
  reconcileTaskFieldsAtLoad(db, now, sourced)

  // 10: a block twice under one parent.
  collapseDuplicatePlacements(db, [...t.lists])

  // 12, 13, 13b: schema and calendar blocks out of the Library, and the
  // calendar's lists in date order.
  const touched = [...written, ...stubs]
  dropSchemaBlocksFromLibrary(db, touched)
  dropCalendarBlocksFromLibrary(db, touched)
  const calendar: Array<{ parentId: string; depth: number }> = []
  for (const parent of t.lists) {
    if (parent === DAYS_BLOCK_ID) calendar.push({ parentId: parent, depth: 1 })
    else {
      const step = a.byId.get(parent)
      if (step?.ownDate != null) calendar.push({ parentId: parent, depth: step.parentId === DAYS_BLOCK_ID ? 2 : 3 })
    }
  }
  if (calendar.length > 0) sortCalendar(db, calendar)

  // 13c: the clone repairs.
  convertDayClonesToLinks(db, touched)
  // A row holding one link is refused while its parent holds the node, or
  // holds it inside itself: a node placed again, or a row moved, can lift
  // that for a row the reload didn't write.
  const moved = [...t.placed].flatMap(id => subtree(db, id))
  convertSoleLinkWrappers(db, [...touched, ...t.lists, ...t.named, ...soleLinksTo(db, [...t.placed]), ...moved])

  // 14a: date values.
  settleDateValues(db, [...t.own])

  // 15: the Library's filing.
  // Only blocks with a row: the load files what its rows hold, and a place
  // whose heading went keeps no row (a load writes it as an empty heading).
  const hasRow = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const filing = inOrder([...written, ...t.named, ...linksIn(db, written), ...stubs, ...madeTags, ...[...t.trashMoved].flatMap(id => subtree(db, id))])
  reconcileFilingInOrder(db, filing.filter(id => hasRow.get(id) !== undefined))
  // 15b: the Library in the order its pages were made: a page the text placed
  // in it goes to its creation's place, as the filing places one, and the
  // rest stay where the list had them.
  if (t.lists.has(LIBRARY_BLOCK_ID)) refileInLibrary(db, [...t.placed])

  // 16: what the trash holds, after the places the passes changed.
  if (nearTrash) settleTrashHeld(db)

  seedIfNeeded(db)
}

/** A block and every block placed under it, at any depth. */
function subtree(db: Database, root: string): string[] {
  const out: string[] = []
  const kids = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  const seen = new Set<string>()
  const walk = [root]
  while (walk.length > 0) {
    const id = walk.pop()!
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
    for (const k of kids.all(id) as string[]) walk.push(k)
  }
  return out
}

/** The rows whose whole text is one link to one of `targets`. */
function soleLinksTo(db: Database, targets: readonly string[]): string[] {
  if (targets.length === 0) return []
  return db
    .prepare(
      "SELECT source_id FROM block_links WHERE target IN (SELECT value FROM json_each(?)) AND source_kind = 'block' AND sole = 1 AND kind IN ('id', 'ref')",
    )
    .pluck()
    .all(JSON.stringify(targets)) as string[]
}

/** The blocks `ids`' texts and values link to now. */
function linksIn(db: Database, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return db
    .prepare(
      "SELECT l.target FROM block_links l WHERE l.kind = 'id' AND l.source_kind = 'block' AND l.source_id IN (SELECT value FROM json_each(?)) " +
        'UNION ALL SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
        'WHERE v.ref_block_id IS NOT NULL AND bp.block_id IN (SELECT value FROM json_each(?))',
    )
    .pluck()
    .all(JSON.stringify(ids), JSON.stringify(ids)) as string[]
}

/**
 * Passes 5 and 6 over `candidates`: a block a live text links to, with no
 * heading, gets a row labelled as its first link reads and a Library entry;
 * one only a value names gets a row alone (`settleUnheadedBlocks`). A row
 * the load made so, that nothing names any more, goes. Returns the rows made.
 */
function settleNamed(db: Database, now: number, a: Read, candidates: readonly string[]): string[] {
  const made: string[] = []
  const linkers = db.prepare(
    "SELECT l.source_id FROM block_links l WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND l.source_id NOT IN (SELECT block_id FROM trash)",
  ).pluck()
  const content = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  const valueLabel = db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ? ORDER BY rowid LIMIT 1').pluck()
  const exists = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const placedAt = db.prepare('SELECT 1 FROM placements WHERE block_id = ? LIMIT 1').pluck()
  const inTrash = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck()
  const dropBlock = db.prepare('DELETE FROM blocks WHERE id = ?')
  // The first live text linking each, in the order a load reads the texts.
  const firstLink = (id: string): { label: string; at: number } | null => {
    let best: { label: string; at: number } | null = null
    for (const source of linkers.all(id) as string[]) {
      const at = a.order.get(source) ?? Number.MAX_SAFE_INTEGER
      if (best !== null && at >= best.at) continue
      const label = extractInlineLinks((content.get(source) as string | undefined) ?? '').find(([uuid]) => uuid === id)?.[1]
      if (label !== undefined) best = { label, at }
    }
    return best
  }
  const linked: Array<{ id: string; label: string; at: number }> = []
  const valued: Array<{ id: string; label: string }> = []
  for (const id of new Set(candidates)) {
    if (a.byId.has(id) || a.defs.has(id)) continue
    const link = firstLink(id)
    const value = valueLabel.get(id) as string | undefined
    if (link !== null) linked.push({ id, ...link })
    else if (value !== undefined) valued.push({ id, label: value })
    else if (exists.get(id) !== undefined && placedAt.get(id) === undefined && inTrash.get(id) === undefined) dropBlock.run(id)
  }
  // Linked first, by where a load meets the link, as the pass makes them.
  linked.sort((x, y) => x.at - y.at)
  for (const { id, label } of linked) if (makeStub(db, id, label, !a.trashed.has(id), now)) made.push(id)
  for (const { id, label } of valued) makeStub(db, id, label, false, now)
  return made
}
