// The formula rows of the tags whose formula builds their rows' text (backlog
// #31, docs/plans/built-text.md D1), held beside the keeper's properties
// (`formula-fields.ts`) for its gate. Such a row works out each row's text,
// so it has no value of its own, as a property's formula row has none
// (`per-node`): it shows the reason `title`, whose words name what the
// formula reads beyond its row. The parse finds most such reads; a property
// set by a formula or a system variable is the gate's to find, as it reads
// the definitions the formula links.
//
// A tag's row is its first live child of kind `formula` while the tag says
// `:TEXT_BY: formula` and is live. Read for every such tag at an open, and
// again for the tags a change set names: by their switch or lineage
// (`formulaTags`), or as the parent of a formula row it names, made, moved or
// trashed. A change set naming none costs no statement.

import type { Database } from 'better-sqlite3'
import { FORMULA_KIND } from '@aleph/shared'
import { statement } from '../db/statements.js'

/** Each tag of `t(id)`: whether its formula builds its rows' text (it says so and is live), and its first live formula row. */
const TITLE_SELECT =
  'SELECT t.id, EXISTS (SELECT 1 FROM tag_text_formulas WHERE tag_id = t.id) AND t.id NOT IN (SELECT block_id FROM trash), ' +
  '(SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  `WHERE p.parent_id = t.id AND b.kind = '${FORMULA_KIND}' AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position LIMIT 1) FROM t`
const TITLES_NAMED = `WITH t(id) AS (SELECT value FROM json_each(?)) ${TITLE_SELECT}`
const TITLES_ALL = `WITH t(id) AS (SELECT tag_id FROM tag_text_formulas) ${TITLE_SELECT}`

export class TitleRows {
  /** Each tag's text formula row, to its tag. */
  private readonly byRow = new Map<string, string>()
  /** Each tag whose formula builds its rows' text, to its formula row, null while it has none. */
  private readonly byTag = new Map<string, string | null>()

  /** At an open: every tag whose formula builds its rows' text, with its row. */
  open(db: Database): void {
    this.reset()
    for (const [tag, on, row] of statement(db, TITLES_ALL, { raw: true }).all() as Array<[string, number, string | null]>) this.set(tag, on === 1, row)
  }

  reset(): void {
    this.byRow.clear()
    this.byTag.clear()
  }

  /** The tag whose text formula row `row` is; undefined for any other. */
  tagOf(row: string): string | undefined {
    return this.byRow.get(row)
  }

  /**
   * The tags a change set names read again: `tags` by their switch or lineage,
   * and the tag of each formula row in `rows` it names, the one it was a row of
   * or the one whose formula builds text it is under now (`parentOf`). Each row
   * that became a tag's text formula row, or stopped being one, marked.
   */
  take(
    db: Database,
    tags: readonly string[],
    rows: readonly string[],
    parentOf: (row: string) => string | null | undefined,
    mark: (id: string) => boolean,
  ): void {
    const named = new Set(tags)
    for (const row of rows) {
      const was = this.byRow.get(row)
      if (was !== undefined) named.add(was)
      const parent = parentOf(row)
      if (parent !== null && parent !== undefined && this.byTag.has(parent)) named.add(parent)
    }
    if (named.size === 0) return
    for (const [tag, on, row] of statement(db, TITLES_NAMED, { raw: true }).all(JSON.stringify([...named])) as Array<[string, number, string | null]>) {
      const was = this.byTag.get(tag) ?? null
      this.set(tag, on === 1, row)
      const now = this.byTag.get(tag) ?? null
      if (was === now) continue
      if (was !== null) mark(was)
      if (now !== null) mark(now)
    }
  }

  private set(tag: string, on: boolean, row: string | null): void {
    const was = this.byTag.get(tag)
    if (was !== undefined && was !== null) this.byRow.delete(was)
    if (!on) {
      this.byTag.delete(tag)
      return
    }
    this.byTag.set(tag, row)
    if (row !== null) this.byRow.set(row, tag)
  }
}
