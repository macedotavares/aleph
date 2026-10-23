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
 * The blocks a search node's query names: every string in it, as the
 * statements that asked `instr(query_json, id)` read it.
 */
export function queryTargets(json: string | null | undefined): string[] {
  if (json === null || json === undefined || json === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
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

/** The functions the index's triggers call: on every connection that writes it. */
export function registerIndexFunctions(db: Database): void {
  db.function('aleph_links', { deterministic: true }, (text: unknown) =>
    JSON.stringify(textLinks(typeof text === 'string' ? text : null)),
  )
  db.function('aleph_query_targets', { deterministic: true }, (json: unknown) =>
    JSON.stringify(queryTargets(typeof json === 'string' ? json : null)),
  )
}
