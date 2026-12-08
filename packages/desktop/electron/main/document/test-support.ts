// The document and the index as plain values, for the tests that hold one to
// the other (EA13, docs/plans/ea13-devices-in-sync.md, Tests).

import type { Database } from 'better-sqlite3'
import { DOCUMENT_ROOTS, LIBRARY_BLOCK_ID, type WorkspaceSettings } from '@aleph/shared'
import { setAssetWidth } from '../services/asset-widths.js'
import type { Ctx } from '../services/context.js'
import { writeGraphPositions } from '../services/graph.js'
import { settingsFromIndex, writeSettingsToIndex } from '../workspace-settings.js'
import { DocumentReader, SETTINGS } from './reader.js'
import type { BucketStore } from './store.js'

/**
 * A walk's writes to what the folder's `.aleph/` copies hold (EA13c, §9),
 * which the document keeps beside the files: a graph node placed (a block,
 * or a tag's node, whose name may hold a slash) and an image's width set or
 * cleared (its path holds slashes).
 */
export function layoutOps(ctx: Ctx, walk: { at: { n: number }; pick: <T>(xs: readonly T[]) => T; live: () => string[] }): Array<() => void> {
  const { at, pick, live } = walk
  return [
    () => { writeGraphPositions(ctx, [[pick([...live(), 'tag:task', 'tag:area/sub']), at.n, -at.n]]) },
    () => { setAssetWidth(ctx, pick(live()), pick(['assets/a.png', 'assets/sub/b.png']), at.n % 3 === 0 ? null : 100 + at.n) },
    // A setting changed, as a window's Settings writes it (EA13c).
    () => {
      const now = settingsFromIndex(ctx.db)
      const site = pick(['github.com', 'mas.to', 'example.com'])
      const sites = { ...now.previews.sites }
      if (at.n % 3 === 0) delete sites[site]
      else sites[site] = at.n % 2 === 0
      const next = pick<WorkspaceSettings>([
        { ...now, previews: { ...now.previews, sites } },
        { ...now, text: { ...now.text, size: pick(['small', 'default', 'large'] as const) } },
        { ...now, library: { view: at.n % 4 === 0 ? null : { sort: pick(['created desc', 'text asc']), group: null, filter: null, where: null, show: null } } },
      ])
      writeSettingsToIndex(ctx.db, next, at.n)
    },
  ]
}

/** What the document holds, as plain values: records, lists and settings rows. */
export interface State {
  blocks: Record<string, Record<string, unknown>>
  lists: Record<string, Array<{ b: string; r?: 1 }>>
  settings: Record<string, Record<string, unknown>>
}

/** A block's record as the state compares it: tags as a sorted list, nothing empty. */
function canonical(own: Record<string, unknown>, tags: string[], fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...own }
  if (tags.length > 0) out['tags'] = [...tags].sort()
  if (Object.keys(fields).length > 0) out['fields'] = fields
  return out
}

/** Buckets' plain values folded into a state. */
export function addBucket(state: State, json: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(json)) {
    const entries = value as Record<string, unknown>
    if (name === 'blocks') {
      for (const [id, rec] of Object.entries(entries as Record<string, Record<string, unknown>>)) {
        const { tags, fields, ...own } = rec
        state.blocks[id] = canonical(own, Object.keys((tags as object | undefined) ?? {}), (fields as Record<string, unknown> | undefined) ?? {})
      }
    } else if (name === 'lists') {
      for (const [parent, list] of Object.entries(entries as Record<string, Array<Record<string, unknown>>>)) {
        if (list.length === 0) continue
        state.lists[parent] = list.map(e => (e['r'] === 1 ? { b: String(e['b']), r: 1 } : { b: String(e['b']) }))
      }
    } else {
      for (const [key, row] of Object.entries(entries)) (state.settings[name] ??= {})[key] = row
    }
  }
}

/** The document as the store holds it. */
export function documentState(store: BucketStore): State {
  const state: State = { blocks: {}, lists: {}, settings: {} }
  for (const b of store.stored()) {
    const doc = store.load(b)
    addBucket(state, doc.toJSON() as Record<string, unknown>)
    doc.free()
  }
  return state
}

/** The index in the document's form. */
export function indexState(db: Database): State {
  const reader = new DocumentReader(db)
  reader.begin()
  const state: State = { blocks: {}, lists: {}, settings: {} }
  for (const id of db.prepare('SELECT id FROM blocks').pluck().all() as string[]) {
    // A value's block written as its line has no record.
    const rec = reader.block(id)
    if (rec !== null) state.blocks[id] = canonical(rec.own, rec.tags, Object.fromEntries(rec.fields))
  }
  const parents = db.prepare(`SELECT DISTINCT ifnull(parent_id, '') FROM placements WHERE parent_id IS NULL OR parent_id != ?`).pluck().all(LIBRARY_BLOCK_ID) as string[]
  for (const p of parents) {
    const list = reader.list(p)
    if (list.length > 0) state.lists[p] = list
  }
  for (const table of SETTINGS) {
    const where = table.where === undefined ? '' : ` WHERE ${table.where}`
    let owners =
      table.owner === null
        ? db.prepare(`SELECT 1 FROM ${table.table}${where} LIMIT 1`).get() === undefined
          ? []
          : [DOCUMENT_ROOTS]
        : (db.prepare(`SELECT DISTINCT ${table.owner} FROM ${table.table}${where}`).pluck().all() as string[])
    if (table.table === 'tag_properties') owners = owners.map(name => reader.tagId(name))
    for (const owner of owners) for (const row of reader.settings(table, owner)) (state.settings[table.table] ??= {})[row.key] = row.value
  }
  return state
}

/** The differences between two states, one line each, for a failure that names where they part. */
export function differences(got: State, want: State): string[] {
  const out: string[] = []
  for (const part of ['blocks', 'lists', 'settings'] as const) {
    const g = got[part] as Record<string, unknown>
    const w = want[part] as Record<string, unknown>
    for (const k of new Set([...Object.keys(g), ...Object.keys(w)])) {
      if (JSON.stringify(sortKeys(g[k])) !== JSON.stringify(sortKeys(w[k]))) out.push(`${part} ${k}: ${JSON.stringify(g[k])} != ${JSON.stringify(w[k])}`)
    }
  }
  return out
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v === null || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)]))
}
