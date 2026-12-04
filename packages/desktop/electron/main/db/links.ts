// The links a text holds, kept in `block_links` (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md).
//
// The index's triggers call these functions to keep the table as the texts
// change (migration v13), so a statement that asks who links to a block
// looks it up by target where it searched every text. Every connection that
// writes the index registers them (`runMigrations`): one that doesn't fails
// at its first write to a text, and none drifts.

import type { Database } from 'better-sqlite3'
import { parseSolePlacementHeading } from '@aleph/org'
import { unescapeOrgLabel } from '@aleph/shared'
import { registerSearchFunctions } from './search-words.js'
import { registerGraphFunctions } from './graph-text.js'

/** A link in a text: its kind, what it names, and whether the text is it, whole. */
export type TextLink = [kind: 'id' | 'ref' | 'file', target: string, sole: 0 | 1]

const PREFIXES = [
  ['[[id:', 'id'],
  ['[[ref:', 'ref'],
  ['[[file:', 'file'],
] as const

/** A file node's text: one file link, labelled, and nothing else. */
export const SOLE_FILE_LINK = /^\[\[file:([^\]]+)\]\[((?:[^\]]|\]\u200B)*)\]\]$/

/**
 * Every link `text` holds, once each: what follows `[[id:`, `[[ref:` or
 * `[[file:` up to the first `]`, as the statements that searched the texts
 * read it. `sole` marks the link a text is, whole: a stand-in's
 * (`soleLinkTarget`), a file node's.
 */
export function textLinks(text: string | null | undefined): TextLink[] {
  if (text === null || text === undefined || text.indexOf('[[') === -1) return []
  const out: TextLink[] = []
  const seen = new Set<string>()
  for (const [prefix, kind] of PREFIXES) {
    let pos = 0
    for (;;) {
      const at = text.indexOf(prefix, pos)
      if (at === -1) break
      const start = at + prefix.length
      const end = text.indexOf(']', start)
      if (end === -1) break
      const target = text.slice(start, end)
      const key = `${kind}\u0000${target}`
      if (target !== '' && !seen.has(key)) {
        seen.add(key)
        out.push([kind, target, 0])
      }
      pos = end + 1
    }
  }
  if (out.length === 0) return out
  const sole = parseSolePlacementHeading(text)
  if (sole !== null) {
    const kind = sole.isReference ? 'ref' : 'id'
    for (const link of out) if (link[0] === kind && link[1] === sole.uuid) link[2] = 1
  } else {
    const file = SOLE_FILE_LINK.exec(text.trim())
    if (file !== null) for (const link of out) if (link[0] === 'file' && link[1] === file[1]) link[2] = 1
  }
  return out
}

/**
 * A file node's path and label, as `file_nodes` keeps them (E106, migration
 * v50): `[[path, label]]` when `text` is one file link, whole, its label
 * unescaped; none otherwise.
 */
function fileNodeOf(text: string | null | undefined): Array<[path: string, label: string]> {
  if (text === null || text === undefined) return []
  const file = SOLE_FILE_LINK.exec(text.trim())
  return file === null ? [] : [[file[1] ?? '', unescapeOrgLabel(file[2] ?? '')]]
}

/**
 * The blocks a search node's query names: every string in it, as the
 * statements that asked `instr(query_json, id)` read it.
 */
export function queryTargets(json: string | null | undefined): string[] {
  if (json === null || json === undefined || json === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    // why: a query that isn't JSON names no blocks.
    return []
  }
  const out = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      if (v !== '') out.add(v)
    } else if (Array.isArray(v)) {
      for (const x of v) walk(x)
    } else if (v !== null && typeof v === 'object') {
      for (const x of Object.values(v)) walk(x)
    }
  }
  walk(parsed)
  return [...out]
}

/**
 * A load's links: its triggers rest while it writes the tables
 * (`restLinkTriggers`), and it fills `block_links` once its rows are in
 * (`fillLinks`). Run for each row the load wrote, the triggers cost a load at
 * 100,000 blocks 2.5 s of its 16.5 s, where the fill takes 0.06 s
 * (2026-10-23). Returns what puts the triggers back, as they were.
 */
export function restLinkTriggers(db: Database): () => void {
  const triggers = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'block_links_*'")
    .all() as Array<{ name: string; sql: string }>
  for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`)
  return () => {
    for (const t of triggers) db.exec(t.sql)
  }
}

/** Every link the texts and queries hold, in a statement each, as migration v13 filled them. */
export function fillLinks(db: Database): void {
  db.exec(`
    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT b.id, 'block', j.value ->> 0, j.value ->> 1, j.value ->> 2
        FROM blocks b, json_each(aleph_links(b.content)) j WHERE instr(b.content, '[[') > 0;
    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT v.id, 'value', j.value ->> 0, j.value ->> 1, j.value ->> 2
        FROM block_property_values v, json_each(aleph_links(v.value)) j WHERE instr(v.value, '[[') > 0;
    INSERT OR IGNORE INTO block_links (source_id, source_kind, kind, target, sole)
      SELECT q.block_id, 'query', 'query', j.value, 0
        FROM block_search_queries q, json_each(aleph_query_targets(q.query_json)) j;
    -- The file nodes, from the file links, as migration v50 filled them.
    DELETE FROM file_nodes;
    INSERT OR REPLACE INTO file_nodes (block_id, path, label)
      SELECT b.id, j.value ->> 0, j.value ->> 1
        FROM block_links l JOIN blocks b ON b.id = l.source_id, json_each(aleph_file_node(b.content)) j
       WHERE l.kind = 'file' AND l.sole = 1 AND l.source_kind = 'block' AND b.kind IS NULL;
  `)
}

/** The functions the index's triggers call: on every connection that writes it. */
export function registerIndexFunctions(db: Database): void {
  registerSearchFunctions(db)
  registerGraphFunctions(db)
  db.function('aleph_links', { deterministic: true }, (text: unknown) =>
    JSON.stringify(textLinks(typeof text === 'string' ? text : null)),
  )
  db.function('aleph_query_targets', { deterministic: true }, (json: unknown) =>
    JSON.stringify(queryTargets(typeof json === 'string' ? json : null)),
  )
  db.function('aleph_file_node', { deterministic: true }, (text: unknown) =>
    JSON.stringify(fileNodeOf(typeof text === 'string' ? text : null)),
  )
}
