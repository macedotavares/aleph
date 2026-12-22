// Building after a write (docs/plans/built-text.md, D9, stage 3): the rows
// and tags `builds_owed` logs (migration v60), settled.
//
// A row's settle (`settleRow`) reads which tags with a text formula build it
// now (D8) and its line:
// - no such tag: building stops; the row's text goes back to its typed text,
//   unless an edit outside Aleph had stopped it, and the line goes (answer 8);
// - such a tag and no line: building starts; the line keeps the text as
//   typed, then the row is built, so no text is lost (answer 2);
// - a line whose tag no longer builds it: the first of the others does;
// - building stopped: nothing more.
// A build that gives text stores it as the row's text, with where the typed
// text stands (D11); one that fails keeps the row's text and stores why, from
// which the row shows the error's token and its words. A build is Aleph's
// upkeep: `updated_at` stays as it was.
//
// The drain settles the rows (`b`) in a transaction of its own, before it
// reads what the writes changed, so the windows hear the new text in the
// call's change set and one undo takes a gesture and its build together.
// Past `DRAIN_BUILDS` rows the rest go to the steps (`s`), as a whole tag's
// rows do (`t`), and a renamed node's built holders (migration v61):
// `stepBuilds` settles those once the writes pause.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { formulaTagsOn, typedAsKept } from './built-rows.js'
import { TextBuilds, type Build } from './built-text.js'

/** The most rows one drain builds (D9): a tag given to a large selection leaves the rest to the steps. */
export const DRAIN_BUILDS = 500

/** The time a step builds for, ms (D9): half a frame, so the windows' calls go between. */
const STEP_BUILD_MS = 8

/** The rows a read of the log takes at once. */
const CHUNK = 64

interface Line {
  tag_id: string | null
  typed: string
  stopped: number
}

/** Whether the log holds rows for the drain. */
function owesRows(db: Database): boolean {
  return statement(db, "SELECT EXISTS (SELECT 1 FROM builds_owed WHERE kind = 'b')", { pluck: true }).get() === 1
}

/** Whether anything is left to build: the steps' rows and tags, or the drain's rows. */
export function buildsOwed(db: Database): boolean {
  return statement(db, 'SELECT EXISTS (SELECT 1 FROM builds_owed)', { pluck: true }).get() === 1
}

/** Whether the steps have rows or tags to settle. */
export function buildsToStep(db: Database): boolean {
  return statement(db, "SELECT EXISTS (SELECT 1 FROM builds_owed WHERE kind IN ('s', 't'))", { pluck: true }).get() === 1
}

/** How many rows the steps have left, a tag counted as its rows. */
export function buildsLeft(db: Database): number {
  expandTags(db)
  return statement(db, "SELECT COUNT(*) FROM builds_owed WHERE kind IN ('s', 'b')", { pluck: true }).get() as number
}

/**
 * The rows the writes since the last drain left to build (`b`), settled in a
 * transaction of their own: `DRAIN_BUILDS` at most, the rest left to the
 * steps. Returns how many rows it settled.
 */
export function settleBuilds(db: Database): number {
  if (!owesRows(db)) return 0
  return db.transaction(() => {
    const builds = new TextBuilds(db)
    const take = statement(db, "SELECT id FROM builds_owed WHERE kind = 'b' LIMIT ?", { pluck: true })
    let settled = 0
    for (;;) {
      const ids = take.all(Math.min(CHUNK, DRAIN_BUILDS - settled)) as string[]
      if (ids.length === 0) break
      for (const id of ids) settleOwed(db, builds, id)
      settled += ids.length
      if (settled >= DRAIN_BUILDS) {
        leaveToSteps(db)
        break
      }
    }
    return settled
  })()
}

/** The log's two questions, in one statement: rows for the drain, and rows or tags for the steps. */
const LOG_STATE = "SELECT EXISTS (SELECT 1 FROM builds_owed WHERE kind = 'b') AS rows, EXISTS (SELECT 1 FROM builds_owed WHERE kind IN ('s', 't')) AS steps"

/**
 * The drain's builds (`settleBuilds`), the log asked once for a write that
 * logged none, as a write on a row no tag builds: whether the steps have rows
 * or tags left after it.
 */
export function drainBuilds(db: Database): boolean {
  const state = statement(db, LOG_STATE).get() as { rows: number; steps: number }
  if (state.rows === 0) return state.steps === 1
  settleBuilds(db)
  return buildsToStep(db)
}

/** The drain's rows left, as the steps' rows. */
function leaveToSteps(db: Database): void {
  statement(
    db,
    "INSERT INTO builds_owed (kind, id) SELECT 's', id FROM builds_owed b WHERE b.kind = 'b' " +
      "AND NOT EXISTS (SELECT 1 FROM builds_owed s WHERE s.kind = 's' AND s.id = b.id)",
  ).run()
  statement(db, "DELETE FROM builds_owed WHERE kind = 'b'").run()
}

/** The rows a tag with a formula builds or built: those whose line names it, and those carrying it. */
const TAG_ROWS =
  'SELECT r.block_id AS id FROM built_rows r WHERE r.tag_id = @tag UNION ' +
  'SELECT bt.block_id FROM tag_lineage l JOIN block_tags bt ON bt.tag = l.tag AND bt.implied = 0 WHERE l.tag_id = @tag AND l.depth = 0'

/** Each tag logged (`t`), read into its rows (`s`). */
function expandTags(db: Database): void {
  const tags = statement(db, "SELECT id FROM builds_owed WHERE kind = 't'", { pluck: true }).all() as string[]
  if (tags.length === 0) return
  const into = statement(
    db,
    `INSERT INTO builds_owed (kind, id) SELECT 's', t.id FROM (${TAG_ROWS}) t ` +
      "WHERE NOT EXISTS (SELECT 1 FROM builds_owed s WHERE s.kind = 's' AND s.id = t.id)",
  )
  const done = statement(db, "DELETE FROM builds_owed WHERE kind = 't' AND id = ?")
  for (const tag of tags) {
    into.run({ tag })
    done.run(tag)
  }
}

/**
 * One step of the builds the drain left (D9): each tag logged read into its
 * rows, then rows settled until `budget` ms have passed. Returns how many it
 * settled and whether any are left.
 */
export function stepBuilds(db: Database, budget = STEP_BUILD_MS): { settled: number; more: boolean } {
  return db.transaction(() => {
    const started = performance.now()
    expandTags(db)
    const builds = new TextBuilds(db)
    const take = statement(db, "SELECT id FROM builds_owed WHERE kind = 's' LIMIT ?", { pluck: true })
    let settled = 0
    let spent = false
    while (!spent) {
      const ids = take.all(CHUNK) as string[]
      if (ids.length === 0) break
      for (const id of ids) {
        settleOwed(db, builds, id)
        settled++
        spent = performance.now() - started >= budget
        if (spent) break
      }
    }
    return { settled, more: buildsToStep(db) }
  })()
}

/** A logged row settled, and taken off the log whichever way it was logged. */
function settleOwed(db: Database, builds: TextBuilds, row: string): void {
  try {
    settleRow(db, builds, row)
  } catch (err) {
    // A row whose settle fails is left as it is, and off the log, so the next drain doesn't meet it again.
    console.error(`[built-text] the row ${row} could not be built:`, err)
  }
  statement(db, "DELETE FROM builds_owed WHERE kind IN ('b', 's') AND id = ?").run(row)
}

/** One row's start, build or stop (the module's head). */
function settleRow(db: Database, builds: TextBuilds, row: string): void {
  const content = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(row) as string | undefined
  if (content === undefined) return
  const line = statement(db, 'SELECT tag_id, typed, stopped FROM built_rows WHERE block_id = ?').get(row) as Line | undefined
  const tags = formulaTagsOn(db, row)
  const first = tags[0]
  if (first === undefined) {
    if (line !== undefined) stop(db, row, line)
    return
  }
  if (line === undefined) statement(db, 'INSERT INTO built_rows (block_id, tag_id, typed) VALUES (?, ?, ?)').run(row, first.id, typedAsKept(content))
  else if (!tags.some((t) => t.id === line.tag_id)) statement(db, 'UPDATE built_rows SET tag_id = ? WHERE block_id = ?').run(first.id, row)
  if (line?.stopped === 1) return
  store(db, row, builds.of(row))
}

/** Building stops: the typed text back as the row's text, unless an edit outside Aleph stopped it; the line goes. */
function stop(db: Database, row: string, line: Line): void {
  if (line.stopped === 0) statement(db, 'UPDATE blocks SET content = ? WHERE id = ? AND content IS NOT ?').run(line.typed, row, line.typed)
  statement(db, 'DELETE FROM built_rows WHERE block_id = ?').run(row)
}

/** A build stored: its text as the row's, `updated_at` untouched, and where the typed text stands; or why it failed, the text kept. */
function store(db: Database, row: string, built: Build | null): void {
  if (built === null) return
  if ('error' in built) {
    statement(db, 'UPDATE built_rows SET error = ? WHERE block_id = ? AND error IS NOT ?').run(built.why, row, built.why)
    return
  }
  statement(db, 'UPDATE blocks SET content = ? WHERE id = ? AND content IS NOT ?').run(built.content, row, built.content)
  statement(
    db,
    'UPDATE built_rows SET place = @place, before = @before, after = @after, error = NULL WHERE block_id = @row ' +
      'AND (place IS NOT @place OR before IS NOT @before OR after IS NOT @after OR error IS NOT NULL)',
  ).run({ row, place: built.place, before: built.before, after: built.after })
}
