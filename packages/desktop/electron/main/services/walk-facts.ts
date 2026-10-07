// What the walk rules need to know about a node (TR3, docs/plans/trails.md),
// read from the index. The app reads it over better-sqlite3, the replay
// script over Node's own SQLite, so this asks only for what both share:
// `prepare`, then `get` or `all`. Each answer is kept for the reading it was
// made for; the next reading asks again.

import { ANCHOR_BLOCK_IDS, DAYS_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import { FIELDS_KIND, TEMPLATE_KIND } from '@aleph/org'
import type { WalkFacts } from './walk-rules.js'

/** The part of a SQLite connection the facts read through. */
export interface SqlReader {
  prepare(sql: string): {
    get(...params: unknown[]): unknown
    all(...params: unknown[]): unknown[]
  }
}

function memo(fn: (id: string) => boolean): (id: string) => boolean {
  const known = new Map<string, boolean>()
  return id => {
    let v = known.get(id)
    if (v === undefined) {
      v = fn(id)
      known.set(id, v)
    }
    return v
  }
}

export function readWalkFacts(db: SqlReader): WalkFacts {
  const parentsOf = db.prepare('SELECT parent_id AS p FROM placements WHERE block_id = ? AND parent_id IS NOT NULL')
  const parents = (id: string) => (parentsOf.all(id) as Array<{ p: string }>).map(r => r.p)
  const trashed = db.prepare('SELECT 1 AS t FROM trash WHERE block_id = ?')
  const content = db.prepare('SELECT content AS c FROM blocks WHERE id = ?')
  // As `isSchemaBlock` reads it: a tag, a definition, a Fields or a Template.
  const schema = db.prepare(
    'SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?) ' +
      '     + EXISTS(SELECT 1 FROM property_definitions WHERE id = ?) ' +
      '     + EXISTS(SELECT 1 FROM blocks WHERE id = ? AND kind IN (?, ?)) AS n',
  )

  // A year, a month or a day: Calendar within three levels up, as
  // `isCalendarBlock` reads it.
  const calendar = (id: string): boolean => {
    let level = new Set([id])
    for (let depth = 1; depth <= 3; depth++) {
      const up = new Set<string>()
      for (const b of level) for (const p of parents(b)) up.add(p)
      if (up.has(DAYS_BLOCK_ID)) return true
      level = up
    }
    return false
  }

  // In the outline: not trashed, and a place that reaches Root with nothing
  // trashed on the way. A row under a trashed row is gone with it.
  const live = memo(id => {
    if (content.get(id) === undefined) return false
    const seen = new Set<string>()
    let level = [id]
    while (level.length > 0) {
      const up: string[] = []
      for (const b of level) {
        if (b === ROOT_BLOCK_ID) return true
        if (seen.has(b) || trashed.get(b) !== undefined) continue
        seen.add(b)
        up.push(...parents(b))
      }
      level = up
    }
    return false
  })

  return {
    neverStep: memo(id => {
      if (ANCHOR_BLOCK_IDS.has(id)) return true
      const row = schema.get(id, TAGS_BLOCK_ID, id, id, FIELDS_KIND, TEMPLATE_KIND) as { n: number }
      return row.n > 0 || calendar(id)
    }),
    live,
    stands: memo(id => {
      if (!live(id)) return false
      const row = content.get(id) as { c: string } | undefined
      return row !== undefined && row.c.trim() !== ''
    }),
  }
}
