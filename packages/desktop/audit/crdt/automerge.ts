// Automerge beside Loro (docs/plans/ea7-the-crdt-measured.md, When a
// document misses): the same workspace in Automerge 3, whose documents stay
// in their compressed columns in memory. Automerge has no move and no tree,
// so only the outline as a list per parent is measured:
//
//   am-lists  a list per parent, a map per block, its strings scalars
//   am-rich   the same, a block's text Automerge's text, merged by character
//
// A list's entry is a block's id as a scalar (`r:` before it for a
// reference), as Loro's lists hold a value; every other string is a scalar
// too (`ImmutableString`), since Automerge makes a plain string text.

import { createRequire } from 'node:module'
import type { Database } from 'better-sqlite3'
import type * as Am from '@automerge/automerge'
import { Growth, IndexReader, record, type BlockData } from './documents.js'
import { present } from '@aleph/shared'

const require = createRequire(import.meta.url)
let loaded: typeof Am | undefined
/** Automerge, loaded at its first use, so a measure of Loro never loads its WASM. */
export const automerge = (): typeof Am => (loaded ??= require('@automerge/automerge') as typeof Am)

export type AutomergeName = 'am-lists' | 'am-rich'
export const AUTOMERGE: readonly AutomergeName[] = ['am-lists', 'am-rich']

type Json = Record<string, unknown>

const scalar = (s: string) => new (automerge().ImmutableString)(s)

/** A block as the document keeps it: strings as scalars, its text as the name says. */
function block(data: BlockData, name: AutomergeName): Json {
  const v: Json = {}
  for (const [k, x] of Object.entries(record(data.row, name === 'am-lists'))) v[k] = typeof x === 'string' ? scalar(x) : x
  if (name === 'am-rich' && data.row.content !== '') v['text'] = data.row.content
  if (data.tags.length > 0) v['tags'] = Object.fromEntries(data.tags.map(t => [t, true]))
  if (data.fields.size > 0) {
    const fields: Json = {}
    for (const [k, f] of data.fields) {
      const values = f.v.map(x => (typeof x === 'string' ? scalar(x) : { ref: scalar(x.ref) }))
      fields[k] = f.s === undefined ? { v: values } : { v: values, s: scalar(f.s) }
    }
    v['fields'] = fields
  }
  if (data.hidden.length > 0) v['hidden'] = data.hidden.map(scalar)
  return v
}

export interface AutomergeBuilt {
  doc: Am.Doc<Json>
  blocks: number
  places: number
  sample: { block: string; node: null }
}

/** The document for `name`, built from the index grown `copies` times, `batch` blocks a change. */
export function buildAutomerge(db: Database, name: AutomergeName, copies = 1, batch = 5_000): AutomergeBuilt {
  const reader = new IndexReader(db)
  const growth = new Growth(db, copies)
  const ks = Array.from({ length: copies }, (_, k) => k)
  let doc = automerge().init<Json>({ actor: '01' })
  doc = automerge().change(doc, d => {
    d['blocks'] = {}
    d['lists'] = {}
    d['settings'] = {}
  })

  // The small tables, a row each as one scalar.
  doc = automerge().change(doc, d => {
    const settings = d['settings'] as Json
    for (const table of ['property_definitions', 'tag_properties', 'tag_colors', 'tag_extends', 'tag_tasks', 'tag_clippings', 'tag_children', 'block_search_queries', 'block_trails', 'block_views', 'trash', 'org_preamble']) {
      const rows: Json = {}
      let i = 0
      for (const row of db.prepare(`SELECT * FROM ${table}`).iterate() as Iterable<Json>) rows[String(i++)] = scalar(JSON.stringify(row))
      settings[table] = rows
    }
  })

  let count = 0
  let sample = ''
  let pending: Array<[string, Json]> = []
  const flush = () => {
    const these = pending
    pending = []
    doc = automerge().change(doc, d => {
      const blocks = d['blocks'] as Json
      for (const [id, v] of these) blocks[id] = v
    })
  }
  for (const k of ks) {
    for (const { id } of db.prepare('SELECT id FROM blocks ORDER BY rowid').iterate() as Iterable<{ id: string }>) {
      if (k > 0 && growth.shared.has(id)) continue
      const data = growth.block(k, present(reader.block(id)))
      pending.push([data.row.id, block(data, name)])
      if (++count === 1000) sample = data.row.id
      if (pending.length === batch) flush()
    }
  }
  if (pending.length > 0) flush()

  // The lists, a parent's entries in order: a shared parent's own, then each copy's.
  let places = 0
  let lists: Array<[string, Am.ImmutableString[]]> = []
  let size = 0
  const flushLists = () => {
    const these = lists
    lists = []
    size = 0
    doc = automerge().change(doc, d => {
      const all = d['lists'] as Json
      for (const [parent, entries] of these) all[parent] = entries
    })
  }
  const add = (parent: string, entries: Am.ImmutableString[]) => {
    lists.push([parent, entries])
    size += entries.length
    places += entries.length
    if (size >= batch) flushLists()
  }
  const entry = (b: string, ref: number) => scalar(ref ? `r:${b}` : b)
  const emit = (parent: string | null, group: Array<{ block_id: string; is_reference: number }>) => {
    if (parent === null || growth.shared.has(parent)) {
      const entries: Am.ImmutableString[] = []
      for (const k of ks) for (const p of group) if (k === 0 || !growth.shared.has(p.block_id)) entries.push(entry(growth.id(k, p.block_id), p.is_reference))
      add(parent ?? '', entries)
    } else {
      for (const k of ks) add(growth.id(k, parent), group.map(p => entry(growth.id(k, p.block_id), p.is_reference)))
    }
  }
  let group: Array<{ block_id: string; parent_id: string | null; is_reference: number }> = []
  for (const p of db.prepare('SELECT block_id, parent_id, is_reference FROM placements ORDER BY parent_id, position').iterate() as Iterable<{ block_id: string; parent_id: string | null; is_reference: number }>) {
    if (group.length > 0 && p.parent_id !== present(group[0]).parent_id) {
      emit(present(group[0]).parent_id, group)
      group = []
    }
    group.push(p)
  }
  if (group.length > 0) emit(present(group[0]).parent_id, group)
  if (lists.length > 0) flushLists()

  return { doc, blocks: count, places, sample: { block: sample, node: null } }
}

/** Automerge's handle on a document: its own API, below the JS object `load` materialises. */
export type Handle = ReturnType<typeof Am.getBackend>

/**
 * The saved document loaded into a handle, with nothing materialised: how
 * a main process that reads the index would hold it. `load` would also
 * build the whole document as JS objects (2.1 s and 490 MB more at 100,000).
 */
export function loadHandle(bytes: Uint8Array): Handle {
  const handle = automerge().getBackend(automerge().init())
  handle.loadIncremental(bytes)
  return handle
}

const objectAt = (handle: Handle, obj: string, key: string): string => (handle.getWithType(obj, key) as [string, string])[1]

/** The first write to the sample block after a load: two characters at its text's end. */
export function writeOnce(handle: Handle, name: AutomergeName, block: string): void {
  const at = objectAt(handle, objectAt(handle, '_root', 'blocks'), block)
  if (name === 'am-rich') {
    const text = handle.getWithType(at, 'text') as [string, string] | null
    if (text !== null && text[0] === 'text') handle.splice(text[1], handle.length(text[1]), 0, ' x')
  } else handle.put(at, 'text', `${(handle.get(at, 'text') as string | undefined) ?? ''} x`, 'str')
  handle.commit()
}

/** Every block read, one materialised at a time, as a rebuild of the index from the document reads them. */
export function readAll(handle: Handle): number {
  let n = 0
  const blocks = objectAt(handle, '_root', 'blocks')
  for (const id of handle.keys(blocks)) {
    handle.materialize(objectAt(handle, blocks, id))
    n++
  }
  const lists = objectAt(handle, '_root', 'lists')
  for (const parent of handle.keys(lists)) handle.materialize(objectAt(handle, lists, parent))
  return n
}
