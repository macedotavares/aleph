// The tag a Calendar level gives its nodes (backlog #59,
// docs/plans/calendar-tags.md).
//
// Settings › Calendar names one tag for every year, one for every month and
// one for every day, each by its tag block's id (`calendarTags` in the
// workspace's settings, kept in the index like every setting). A node of the
// level carries the tag with no line in any file: `block_tags` holds it as a
// row marked `implied` (migration v53). Every statement that reads a node's
// tags reads it; what writes, copies or keeps a node's tags reads
// `implied = 0`.
//
// The rows are what the setting and the Calendar's nodes say, and nothing
// else decides them:
//
// - a level's tag is its setting's tag block while that block is a live tag,
//   under its name of the moment. A rename moves the rows with every other
//   row of the tag (`renameTag`). In the Trash it gives nothing, and restored
//   it gives again;
// - a node's level is its place: one, two or three places under the Calendar,
//   as `isCalendarBlock` reads it;
// - a node that carries the same tag as a tag of its own (typed on its
//   heading, added on its row) keeps that row, and gets no implied one.
//
// `settleCalendarTags` makes the rows so for the whole Calendar: at the end
// of a load, and when the setting or its tag's liveness changes.
// `settleCalendarTagsOf` makes them so for the nodes a write touched: a day
// made, a reload's headings, another device's change, a version restored, a
// tag taken off a day. Both write only the rows that differ, so the index is
// at every moment what a load of the files builds.

import type { Database } from 'better-sqlite3'
import { CALENDAR_LEVELS, present, type CalendarLevel, type CalendarLevelTags } from '@aleph/shared'
import { DAYS_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import { settleStoredSources } from './tag-fields.js'

/** The tag block a level's setting names. */
interface LevelTag {
  level: CalendarLevel
  /** 1 for a year, 2 for a month, 3 for a day. */
  depth: number
  tagId: string
}

/** A level's tag with the name it gives now; null while its block is in the Trash, gone, or no tag. */
interface NamedLevelTag extends LevelTag {
  name: string | null
}

/** The settings' rows that name the levels' tags: a leaf a level (`settingsLeaves`). */
const SETTING_KEYS = CALENDAR_LEVELS.map((level) => JSON.stringify(['calendarTags', level]))

/**
 * The tag blocks the settings of each index name, as this process last read
 * them: a write that touches no Calendar tag (a tag taken off a row, a block
 * trashed) then asks the index nothing. Every write of the setting and every
 * settle of the whole Calendar forgets it. A tag's name and whether it is
 * live are read at each use, since a rename and the Trash change them.
 */
const known = new WeakMap<Database, LevelTag[]>()

/** The setting changed in `db`, or may have: the next ask reads it again. */
export function forgetCalendarTags(db: Database): void {
  known.delete(db)
}

function readLevelTags(db: Database): LevelTag[] {
  const rows = statement(db, 'SELECT key, value FROM workspace_settings WHERE key IN (?, ?, ?)').all(...SETTING_KEYS) as Array<{ key: string; value: string }>
  const out: LevelTag[] = []
  for (const r of rows) {
    const depth = SETTING_KEYS.indexOf(r.key) + 1
    let tagId: unknown
    try {
      tagId = JSON.parse(r.value)
    } catch {
      continue // why: a row another build wrote in a shape this one can't parse names no tag, as the settings' reader takes it.
    }
    if (depth === 0 || typeof tagId !== 'string' || tagId === '') continue
    out.push({ level: present(CALENDAR_LEVELS[depth - 1]), depth, tagId })
  }
  return out
}

/** The tag block each level's setting names. */
function levelTags(db: Database): LevelTag[] {
  let tags = known.get(db)
  if (tags === undefined) {
    tags = readLevelTags(db)
    known.set(db, tags)
  }
  return tags
}

/** Each level's tag with the name it gives now: its block's text while it is a live tag. */
function namedLevelTags(db: Database): NamedLevelTag[] {
  const nameOf = statement(
    db,
    'SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? ' +
      "WHERE b.id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)",
    { pluck: true },
  )
  return levelTags(db).map((t) => ({ ...t, name: (nameOf.get(TAGS_BLOCK_ID, t.tagId) as string | undefined) ?? null }))
}

/** Whether any level's setting names a tag: with none, no node carries a level's tag, and a read asks the index nothing. */
function namesLevelTags(db: Database): boolean {
  return levelTags(db).length > 0
}

/**
 * The tag the days' level gives the day `blockId`, by its name of the moment;
 * null for a node that is no day, for a day no level tags, and for one that
 * carries the tag as its own.
 */
export function dayTagOf(db: Database, blockId: string): string | null {
  if (!namesLevelTags(db)) return null
  const tag = (statement(db, 'SELECT tag FROM block_tags WHERE block_id = ? AND implied = 1', { pluck: true }).get(blockId) as string | undefined) ?? null
  return tag !== null && depthOf(db, blockId) === 3 ? tag : null
}

/** Whether `blockId` is a tag block some level's setting names, live or in the Trash. */
export function isCalendarTag(db: Database, blockId: string): boolean {
  return levelTags(db).some((t) => t.tagId === blockId)
}

/** The tag each level gives now, as Settings › Calendar shows it: none for a level whose tag is in the Trash. */
export function getCalendarTags(db: Database): CalendarLevelTags {
  const out: CalendarLevelTags = { year: null, month: null, day: null }
  for (const t of namedLevelTags(db)) if (t.name !== null) out[t.level] = { tagId: t.tagId, name: t.name }
  return out
}

/** The years, the months and the days, by their places alone: one, two and three places under the Calendar, `@days`. */
const YEARS = 'SELECT y.block_id FROM placements y WHERE y.parent_id = @days'
const MONTHS = 'SELECT m.block_id FROM placements m JOIN placements y ON m.parent_id = y.block_id WHERE y.parent_id = @days'
const DAYS =
  'SELECT d.block_id FROM placements d JOIN placements m ON d.parent_id = m.block_id ' +
  'JOIN placements y ON m.parent_id = y.block_id WHERE y.parent_id = @days'

/** The implied rows that no level gives: a row whose node left its level, or whose level gives another tag now, or none. */
const DROP_STALE =
  'DELETE FROM block_tags WHERE implied = 1 AND NOT (' +
  `(@year IS NOT NULL AND tag = @year AND block_id IN (${YEARS})) ` +
  `OR (@month IS NOT NULL AND tag = @month AND block_id IN (${MONTHS})) ` +
  `OR (@day IS NOT NULL AND tag = @day AND block_id IN (${DAYS})))`

/** A level's tag on each of its nodes that lacks it, at the node's own making's time. */
const give = (level: string): string =>
  `INSERT OR IGNORE INTO block_tags (block_id, tag, created_at, implied) SELECT b.id, @tag, b.created_at, 1 FROM blocks b WHERE b.id IN (${level})`
const GIVE: Record<CalendarLevel, string> = { year: give(YEARS), month: give(MONTHS), day: give(DAYS) }

/** The nodes carrying a tag their level gives that hold a stored field row. */
const LEVEL_FIELD_HOLDERS =
  'SELECT DISTINCT bt.block_id FROM block_tags bt WHERE bt.implied = 1 AND EXISTS (SELECT 1 FROM block_properties bp WHERE bp.block_id = bt.block_id)'

/**
 * The implied rows of the whole Calendar made what the setting says: each
 * level's rows of another tag, or of none, go, and each node of a level that
 * lacks its tag gets it, at its own making's time. A real tag of the same
 * name stands as it is. It reads the implied rows by their own index and the
 * Calendar's nodes by their places, never `block_tags` whole, and writes
 * nothing where nothing differs.
 */
export function settleCalendarTags(db: Database): void {
  forgetCalendarTags(db)
  const tags = namedLevelTags(db)
  const nameOf = (level: CalendarLevel): string | null => tags.find((t) => t.level === level)?.name ?? null
  if (tags.every((t) => t.name === null) && statement(db, 'SELECT 1 FROM block_tags WHERE implied = 1 LIMIT 1').get() === undefined) return
  db.transaction(() => {
    statement(db, DROP_STALE).run({ days: DAYS_BLOCK_ID, year: nameOf('year'), month: nameOf('month'), day: nameOf('day') })
    for (const level of CALENDAR_LEVELS) {
      const tag = nameOf(level)
      if (tag !== null) statement(db, GIVE[level]).run({ days: DAYS_BLOCK_ID, tag })
    }
    // A stored field such a tag binds is its tag's, as a load settles every other (`settleStoredSources`).
    const holders = statement(db, LEVEL_FIELD_HOLDERS, { pluck: true }).all() as string[]
    if (holders.length > 0) settleStoredSources(db, holders)
  })()
}

/** The depth of `blockId` under the Calendar, 1 to 3, by any of its places; 0 for a node of no level. */
function depthOf(db: Database, blockId: string): number {
  const parentsOf = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', { pluck: true })
  let level = [blockId]
  for (let depth = 1; depth <= 3; depth++) {
    const up = level.flatMap((id) => parentsOf.all(id) as string[])
    if (up.includes(DAYS_BLOCK_ID)) return depth
    level = up
  }
  return 0
}

/**
 * The implied rows of `blockIds` made what the setting says, each node alone:
 * after a write that made a Calendar node, wrote a node's tags again or took
 * a tag off one. With no level's tag set it asks the index nothing.
 */
export function settleCalendarTagsOf(db: Database, blockIds: Iterable<string>): void {
  if (levelTags(db).length === 0) return
  const tags = namedLevelTags(db)
  const drop = statement(db, 'DELETE FROM block_tags WHERE block_id = ? AND implied = 1 AND tag IS NOT ?')
  const give = statement(db, 'INSERT OR IGNORE INTO block_tags (block_id, tag, created_at, implied) SELECT id, ?, created_at, 1 FROM blocks WHERE id = ?')
  for (const id of blockIds) {
    const depth = depthOf(db, id)
    const name = depth === 0 ? null : (tags.find((t) => t.depth === depth)?.name ?? null)
    drop.run(id, name)
    if (name !== null) give.run(name, id)
  }
}
