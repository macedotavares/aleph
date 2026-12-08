// The CRDT documents EA7 measures (docs/plans/ea7-the-crdt-measured.md, The
// shapes): what the org file and the trash file hold, read from the index
// and written into a Loro document in one of four shapes.
//
//   lean   a movable list per parent, each block one value, its text a string
//   lists  a movable list per parent, a map per block, its text a string
//   tree   a movable tree of blocks, a leaf per other place, a map per block
//   rich   the tree, its text Loro's text, merged by character
//
// A child container that two devices could make at once (a parent's list,
// a block's tags, fields and text) takes its identity from its parent and
// key (`ensureMergeable*`), so the two end as one.

import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Database, Statement } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, present, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import type * as Loro from 'loro-crdt'

const require = createRequire(import.meta.url)
export const loro = require('loro-crdt') as typeof Loro

/** The WASM build's linear memory: it grows and never shrinks, up to 4 GB. */
export function wasmBytes(): number {
  const glue = require(join(dirname(require.resolve('loro-crdt')), 'loro_wasm.js')) as { __wasm: { memory: WebAssembly.Memory } }
  return glue.__wasm.memory.buffer.byteLength
}

export type DocumentName = 'lean' | 'lists' | 'tree' | 'rich'

export interface Shape {
  outline: 'lists' | 'tree'
  fields: 'maps' | 'values'
  text: 'string' | 'text'
}

export const SHAPES: Record<DocumentName, Shape> = {
  lean: { outline: 'lists', fields: 'values', text: 'string' },
  lists: { outline: 'lists', fields: 'maps', text: 'string' },
  tree: { outline: 'tree', fields: 'maps', text: 'string' },
  rich: { outline: 'tree', fields: 'maps', text: 'text' },
}

// --- the index's rows -------------------------------------------------------------

interface BlockRow {
  id: string
  content: string
  kind: string | null
  note: string
  task_state: string | null
  closed_at: number | null
  planning: string | null
  code_header: string | null
  aliases: string | null
  template_tag: string | null
  template_source_id: string | null
  last_repeat: number | null
  created_at: number
  updated_at: number
  clip_place: string | null
  clip_document: string | null
}

interface PlaceRow {
  id: string
  block_id: string
  parent_id: string | null
  is_reference: number
}

/** A field's values: each a text, or a node by its id. */
type FieldValue = string | { ref: string }
interface Field {
  v: FieldValue[]
  /** Where the field came from, when it isn't a tag. */
  s?: string
}

/** Everything the document keeps of one block, beside its places. */
export interface BlockData {
  row: BlockRow
  /** Its tags, by the tag block's id. */
  tags: string[]
  /** Its fields, by definition id (`key:<name>` for a field with none). */
  fields: Map<string, Field>
  /** The tag fields × took off it, by definition id. */
  hidden: string[]
}

/** Each small table the document keeps whole, with its key's columns. */
const SETTINGS: Array<[table: string, key: string[]]> = [
  ['property_definitions', ['id']],
  ['tag_properties', ['tag', 'property_id']],
  ['tag_colors', ['tag_id']],
  ['tag_extends', ['tag_id', 'parent_id']],
  ['tag_tasks', ['tag_id']],
  ['tag_clippings', ['tag_id']],
  ['tag_children', ['tag_id']],
  ['block_search_queries', ['block_id']],
  ['block_trails', ['block_id']],
  ['block_views', ['block_id']],
  ['trash', ['block_id']],
  ['org_preamble', ['id']],
]

/** Reads a block's rows by id, as a translator and a builder both need. */
export class IndexReader {
  private readonly blockStmt: Statement
  private readonly tagsStmt: Statement
  private readonly fieldsStmt: Statement
  private readonly valuesStmt: Statement
  private readonly hiddenStmt: Statement
  readonly tagIds = new Map<string, string>()

  constructor(readonly db: Database) {
    this.blockStmt = db.prepare(`SELECT id, content, kind, note, task_state, closed_at, planning, code_header, aliases,
      template_tag, template_source_id, last_repeat, created_at, updated_at, clip_place, clip_document FROM blocks WHERE id = ?`)
    this.tagsStmt = db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY created_at, tag')
    this.fieldsStmt = db.prepare(`SELECT id, COALESCE(property_id, 'key:' || key) AS field, value, source
      FROM block_properties WHERE block_id = ? ORDER BY created_at, id`)
    this.valuesStmt = db.prepare('SELECT value, ref_block_id FROM block_property_values WHERE property_id = ? ORDER BY position')
    this.hiddenStmt = db.prepare('SELECT property_id FROM block_hidden_fields WHERE block_id = ? ORDER BY created_at')
    for (const r of db.prepare('SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ?').iterate(TAGS_BLOCK_ID) as Iterable<{ id: string; content: string }>) {
      this.tagIds.set(r.content, r.id)
    }
  }

  block(id: string): BlockData | null {
    const row = this.blockStmt.get(id) as BlockRow | undefined
    if (row === undefined) return null
    const tags = (this.tagsStmt.all(id) as Array<{ tag: string }>).map(t => this.tagIds.get(t.tag) ?? `name:${t.tag}`)
    const fields = new Map<string, Field>()
    for (const f of this.fieldsStmt.all(id) as Array<{ id: string; field: string; value: string; source: string }>) {
      const values = (this.valuesStmt.all(f.id) as Array<{ value: string; ref_block_id: string | null }>).map((v): FieldValue =>
        v.ref_block_id !== null ? { ref: v.ref_block_id } : v.value,
      )
      if (values.length === 0 && f.value !== '') values.push(f.value)
      if (values.length === 0) continue
      fields.set(f.field, f.source === 'tag' ? { v: values } : { v: values, s: f.source })
    }
    const hidden = (this.hiddenStmt.all(id) as Array<{ property_id: string }>).map(h => h.property_id)
    return { row, tags, fields, hidden }
  }
}

/** A block's own row as the document keeps it: what it has, and no more. */
export function record(row: BlockRow, withText: boolean): Record<string, string | number> {
  const r: Record<string, string | number> = { created: row.created_at, updated: row.updated_at }
  if (withText && row.content !== '') r['text'] = row.content
  if (row.kind !== null) r['kind'] = row.kind
  if (row.note !== '') r['note'] = row.note
  if (row.task_state !== null) r['task'] = row.task_state
  if (row.closed_at !== null) r['closed'] = row.closed_at
  if (row.planning !== null) r['planning'] = row.planning
  if (row.code_header !== null) r['code'] = row.code_header
  if (row.aliases !== null) r['aliases'] = row.aliases
  if (row.template_tag !== null) r['templateTag'] = row.template_tag
  if (row.template_source_id !== null) r['templateSource'] = row.template_source_id
  if (row.last_repeat !== null) r['repeat'] = row.last_repeat
  if (row.clip_place !== null) r['clipPlace'] = row.clip_place
  if (row.clip_document !== null) r['clipDocument'] = row.clip_document
  return r
}

/** The whole block as one value (`values`). */
export function blockValue(data: BlockData): Record<string, unknown> {
  const v: Record<string, unknown> = record(data.row, true)
  if (data.tags.length > 0) v['tags'] = data.tags
  if (data.fields.size > 0) v['fields'] = Object.fromEntries(data.fields)
  if (data.hidden.length > 0) v['hidden'] = data.hidden
  return v
}

/** The block written into its own map (`maps`), its text as the shape says. */
export function writeBlockMap(m: Loro.LoroMap, data: BlockData, shape: Shape): void {
  const r = record(data.row, shape.text === 'string')
  for (const [k, v] of Object.entries(r)) m.set(k, v)
  if (shape.text === 'text' && data.row.content !== '') m.ensureMergeableText('text').insert(0, data.row.content)
  if (data.tags.length > 0) {
    const tags = m.ensureMergeableMap('tags')
    for (const id of data.tags) tags.set(id, true)
  }
  if (data.fields.size > 0) {
    const fields = m.ensureMergeableMap('fields')
    for (const [k, f] of data.fields) fields.set(k, f as unknown as Loro.Value)
  }
  if (data.hidden.length > 0) m.set('hidden', data.hidden)
}

// --- growing ----------------------------------------------------------------------

/**
 * The index's workspace `copies` times over, as `pnpm grow-workspace` grows
 * a file: every block outside the anchors, Tags and Properties is copied,
 * each copy with ids of its own, its places, links in fields and template
 * sources pointing into the same copy; what it points
 * at outside them (the anchors, the tags, the fields and their options) is
 * shared. A copy under a shared parent comes after the parent's own
 * children. Copy 0 is the index as it is.
 */
export class Growth {
  readonly shared = new Set<string>()

  constructor(
    db: Database,
    readonly copies: number,
  ) {
    const children = db.prepare('SELECT block_id FROM placements WHERE parent_id = ?')
    const anchors = db.prepare(`SELECT id FROM blocks WHERE id LIKE '00000000-0000-0000-0000-0000000000%'`).all() as Array<{ id: string }>
    for (const { id } of anchors) this.shared.add(id)
    const queue = [TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID]
    for (let i = 0; i < queue.length; i++) {
      for (const { block_id } of children.all(queue[i]) as Array<{ block_id: string }>) {
        if (this.shared.has(block_id)) continue
        this.shared.add(block_id)
        queue.push(block_id)
      }
    }
    for (const { id } of db.prepare('SELECT id FROM property_definitions').all() as Array<{ id: string }>) this.shared.add(id)
  }

  /**
   * `id` in copy `k`. Salted apart from `grow-workspace`'s ids: the index
   * is often a grown workspace already, whose copies took `${k}:${id}`.
   */
  id(k: number, id: string): string {
    if (k === 0 || this.shared.has(id)) return id
    const h = createHash('sha1').update(`crdt ${k}:${id}`).digest('hex')
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
  }

  /** A block's data as copy `k` holds it. */
  block(k: number, data: BlockData): BlockData {
    if (k === 0) return data
    const fields = new Map<string, Field>()
    for (const [key, f] of data.fields) {
      fields.set(key, { ...f, v: f.v.map(v => (typeof v === 'string' ? v : { ref: this.id(k, v.ref) })) })
    }
    const source = data.row.template_source_id
    return {
      row: { ...data.row, id: this.id(k, data.row.id), template_source_id: source === null ? null : this.id(k, source) },
      tags: data.tags,
      fields,
      hidden: data.hidden,
    }
  }
}

// --- building ---------------------------------------------------------------------

export interface Built {
  doc: Loro.LoroDoc
  blocks: number
  places: number
  /** A block in the middle of the outline, for the first write after a load. */
  sample: { block: string; node: string | null }
}

/** What a build writes: the copies `ks` of the index grown by `growth`. */
interface Scope {
  growth: Growth
  ks: number[]
}

const range = (n: number) => Array.from({ length: n }, (_, k) => k)

/**
 * The document for `name`, built from the index (grown `copies` times) in
 * commits of `commitEvery` blocks, with peer 1, as a first open of today's
 * workspace would build it.
 */
export function buildDocument(db: Database, name: DocumentName, copies = 1, commitEvery = 10_000): Built {
  const doc = new loro.LoroDoc()
  doc.setPeerId(1)
  return { doc, ...write(db, doc, name, { growth: new Growth(db, copies), ks: range(copies) }, commitEvery) }
}

/**
 * Copy `k` alone, written onto `base` (the snapshot of copy 0) as peer
 * k + 1, and the update that holds it. A million is built this way, a copy
 * a process, each under WASM's 4 GB, then merged on the native core
 * (`crdt-measure merge`): one process can't hold a million's build.
 */
export function buildCopy(db: Database, name: DocumentName, copies: number, base: Uint8Array, k: number, commitEvery = 10_000): { update: Uint8Array; blocks: number; places: number } {
  const doc = loro.LoroDoc.fromSnapshot(base)
  doc.setPeerId(k + 1)
  const from = doc.oplogVersion()
  const built = write(db, doc, name, { growth: new Growth(db, copies), ks: [k] }, commitEvery)
  return { update: doc.export({ mode: 'update', from }), blocks: built.blocks, places: built.places }
}

function write(db: Database, doc: Loro.LoroDoc, name: DocumentName, scope: Scope, commitEvery: number): Omit<Built, 'doc'> {
  const shape = SHAPES[name]
  const reader = new IndexReader(db)
  let written = 0
  const tick = () => {
    if (++written % commitEvery === 0) doc.commit()
  }
  writeSettings(db, doc, scope)
  const built = shape.outline === 'lists' ? buildLists(db, doc, reader, scope, shape, tick) : buildTree(db, doc, reader, scope, shape, tick)
  doc.commit()
  return built
}

function writeSettings(db: Database, doc: Loro.LoroDoc, { growth, ks }: Scope): void {
  for (const [table, key] of SETTINGS) {
    const map = doc.getMap(table)
    const byBlock = key.length === 1 && key[0] === 'block_id'
    for (const row of db.prepare(`SELECT * FROM ${table}`).iterate() as Iterable<Record<string, unknown>>) {
      const value: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(row)) if (!key.includes(k) && v !== null) value[k] = v
      if (byBlock && !growth.shared.has(String(row['block_id']))) {
        for (const k of ks) map.set(growth.id(k, String(row['block_id'])), value as Loro.Value)
      } else if (ks.includes(0)) map.set(key.map(c => String(row[c])).join('/'), value as Loro.Value)
    }
  }
}

function buildLists(db: Database, doc: Loro.LoroDoc, reader: IndexReader, { growth, ks }: Scope, shape: Shape, tick: () => void): Omit<Built, 'doc'> {
  const blocks = doc.getMap('blocks')
  let count = 0
  let sample = ''
  for (const k of ks) {
    for (const { id } of db.prepare('SELECT id FROM blocks ORDER BY rowid').iterate() as Iterable<{ id: string }>) {
      if (k > 0 && growth.shared.has(id)) continue
      const data = growth.block(k, present(reader.block(id)))
      if (shape.fields === 'values') blocks.set(data.row.id, blockValue(data) as Loro.Value)
      else writeBlockMap(blocks.setContainer(data.row.id, new loro.LoroMap()), data, shape)
      if (++count === 1000) sample = data.row.id
      tick()
    }
  }
  const lists = doc.getMap('lists')
  let places = 0
  const push = (list: Loro.LoroMovableList, p: PlaceRow, k: number) => {
    const b = growth.id(k, p.block_id)
    list.push(p.is_reference ? { b, r: 1 } : { b })
    places++
    tick()
  }
  const emit = (parent: string | null, group: PlaceRow[]) => {
    if (parent === null || growth.shared.has(parent)) {
      // A shared parent: its own children, then each copy's.
      const list = lists.ensureMergeableMovableList(parent ?? '')
      for (const k of ks) for (const p of group) if (k === 0 || !growth.shared.has(p.block_id)) push(list, p, k)
    } else {
      for (const k of ks) {
        const list = lists.ensureMergeableMovableList(growth.id(k, parent))
        for (const p of group) push(list, p, k)
      }
    }
  }
  let group: PlaceRow[] = []
  for (const p of db.prepare('SELECT id, block_id, parent_id, is_reference FROM placements ORDER BY parent_id, position').iterate() as Iterable<PlaceRow>) {
    if (group.length > 0 && p.parent_id !== present(group[0]).parent_id) {
      emit(present(group[0]).parent_id, group)
      group = []
    }
    group.push(p)
  }
  if (group.length > 0) emit(present(group[0]).parent_id, group)
  return { blocks: count, places, sample: { block: sample, node: null } }
}

/**
 * Each block's place where the file writes it in full (`serialize-data.ts`,
 * `setCanonical`): a definition's is under Properties, a node's Library
 * entry next, then its earliest placement. Only blocks with two places.
 */
function homes(db: Database): Map<string, string> {
  const defs = new Set((db.prepare('SELECT id FROM property_definitions').all() as Array<{ id: string }>).map(r => r.id))
  const rows = db.prepare(`SELECT id, block_id, parent_id FROM placements WHERE block_id IN
    (SELECT block_id FROM placements GROUP BY block_id HAVING COUNT(*) > 1) ORDER BY block_id, rowid`).all() as PlaceRow[]
  const home = new Map<string, string>()
  for (let i = 0; i < rows.length; ) {
    let j = i
    while (j < rows.length && present(rows[j]).block_id === present(rows[i]).block_id) j++
    const group = rows.slice(i, j)
    const wins = defs.has(present(rows[i]).block_id) ? PROPERTIES_BLOCK_ID : LIBRARY_BLOCK_ID
    home.set(present(rows[i]).block_id, (group.find(p => p.parent_id === wins) ?? present(group[0])).id)
    i = j
  }
  return home
}

function buildTree(db: Database, doc: Loro.LoroDoc, reader: IndexReader, { growth, ks }: Scope, shape: Shape, tick: () => void): Omit<Built, 'doc'> {
  const tree = doc.getTree('outline')
  tree.enableFractionalIndex(0)
  const home = homes(db)
  const children = db.prepare('SELECT id, block_id, parent_id, is_reference FROM placements WHERE parent_id = ? ORDER BY position')
  /** Each block's node, by its id in its copy. */
  const nodeOf = new Map<string, string>()
  let unplaced: string | undefined
  let places = 0
  let sample: Built['sample'] = { block: '', node: null }

  // Blocks whose nodes exist and whose children are to place, a level at a time.
  const queue: Array<{ block: string; copy: number }> = []
  let head = 0
  const make = (id: string, k: number, under: string | undefined) => {
    const data = growth.block(k, present(reader.block(id)))
    const node = tree.createNode(under as Loro.TreeID | undefined)
    // A node is named by its block's id, which every other device and the
    // files know it by; the tree's own ids are Loro's.
    node.data.set('id', data.row.id)
    writeBlockMap(node.data, data, shape)
    nodeOf.set(data.row.id, node.id)
    if (nodeOf.size === 1000) sample = { block: data.row.id, node: node.id }
    queue.push({ block: id, copy: k })
    tick()
  }
  const place = (p: PlaceRow, k: number, at: string) => {
    places++
    const id = growth.id(k, p.block_id)
    const h = home.get(p.block_id)
    if ((h === undefined || h === p.id) && !nodeOf.has(id)) make(p.block_id, k, at)
    else {
      const leaf = tree.createNode(at as Loro.TreeID)
      leaf.data.set('link', id)
      if (p.is_reference) leaf.data.set('ref', 1)
      tick()
    }
  }
  const drain = () => {
    for (; head < queue.length; head++) {
      const { block: id, copy: k } = present(queue[head])
      const at = present(nodeOf.get(growth.id(k, id)))
      const rows = children.all(id) as PlaceRow[]
      // A shared parent: its own children, then each copy's.
      if (growth.shared.has(id)) {
        for (const kk of ks) for (const p of rows) if (kk === 0 || !growth.shared.has(p.block_id)) place(p, kk, at)
      } else for (const p of rows) place(p, k, at)
    }
  }

  if (ks.includes(0)) {
    for (const p of db.prepare('SELECT id, block_id, parent_id, is_reference FROM placements WHERE parent_id IS NULL ORDER BY position').all() as PlaceRow[]) {
      places++
      if (nodeOf.has(p.block_id)) continue
      make(p.block_id, 0, undefined)
      drain()
    }
  } else {
    // Onto a base holding copy 0: its shared blocks' nodes, by the ids they carry.
    for (const node of tree.nodes()) {
      const id = node.data.get('id')
      if (typeof id === 'string' && growth.shared.has(id)) nodeOf.set(id, node.id)
      else if (node.data.get('kind') === 'unplaced') unplaced = node.id
    }
    for (const id of nodeOf.keys()) queue.push({ block: id, copy: 0 })
    drain()
  }
  // What no place reaches: a value's block, a row under a parent the
  // outline lost. Kept under a root of its own.
  for (const k of ks) {
    for (const { id } of db.prepare('SELECT id FROM blocks ORDER BY rowid').iterate() as Iterable<{ id: string }>) {
      if ((k > 0 && growth.shared.has(id)) || nodeOf.has(growth.id(k, id))) continue
      if (unplaced === undefined) {
        const node = tree.createNode()
        node.data.set('kind', 'unplaced')
        unplaced = node.id
      }
      make(id, k, unplaced)
      drain()
    }
  }
  return { blocks: nodeOf.size, places, sample }
}
