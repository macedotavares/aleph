// The link picker's search and the recent rows: the hits a picker shows for
// what is typed, the rows Cmd+F lists by id, and the rows an empty picker
// opens on (docs/plans/split-blocks.md, seam 7).
//
// Port of src-tauri/src/commands/blocks.rs. The SQL is carried over verbatim;
// only the parameter-binding idiom changes (rusqlite `?1`/`params![]` becomes
// better-sqlite3 `?` with positional arguments). Ordering clauses are
// load-bearing — sibling order and the canonical-placement choice both depend
// on them — so none of them were touched.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { sharedAmong, sharesAny } from '../db/shared-rows.js'
import { rawAll } from './sql-rows.js'
import { SEARCH_ROW_SELECT, inOutline, canonicalizeSearchHits, toSearchItem, decorateSearchItems } from './result-rows.js'
import {
  typedWords,
  searchWords,
  wordMatchOf,
  WordMatch,
  rankByWords,
  startsWithWords,
  matchesWords,
  ANCHOR_BLOCK_IDS,
  type BlockWithPlacement,
  type FormulaSlotShape,
  type Typed,
  present,
} from '@aleph/shared'
import { LIBRARY_BLOCK_ID } from '@aleph/org'
import { readNames } from './names.js'
import { matchQuery, PICKER_SCOPE, startsQuery, nearQuery, insideQuery } from './search-match.js'
import { denser, walkNewest, walkedRow, type WalkedRow } from './newest-walk.js'
import { blockLabel } from './code-blocks.js'
import type { Ctx } from './context.js'
import { isSchemaBlock } from './schema-blocks.js'
import { CALENDAR_BLOCK_IDS_SQL, calendarBlockSql, isCalendarBlock } from './calendar-blocks.js'
import { countUpTo, planning } from './candidates.js'
import { inFieldSql } from './node-places.js'
import { formulaFitNamed, formulaFitSourcesSql, formulaSearchSql } from './formula-fit-sql.js'
import { outOfReach } from './unplaced-blocks.js'

/**
 * `alias` is no Date or Number field's value with no place in the outline:
 * such a block is a value, never a node to link, and the pickers leave it
 * out (Miguel's answer of 2026-10-15).
 */
export function notDateOrNumberValue(alias: string): string {
  // Asked of the block at hand, by its values (EA5): read as the set of
  // every such value, it read every value at each keystroke.
  return (
    `(NOT EXISTS (SELECT 1 FROM block_property_values dv ` +
    `JOIN block_properties dbp ON dbp.id = dv.property_id ` +
    `JOIN property_definitions dpd ON dpd.id = dbp.property_id ` +
    `WHERE dv.ref_block_id = ${alias}.id AND dpd.type IN ('date', 'number')) ` +
    `OR EXISTS (SELECT 1 FROM placements dp WHERE dp.block_id = ${alias}.id))`
  )
}

/**
 * The picker's rows for what is typed. `fit`, the place under a formula's
 * caret, keeps every read to the rows that may fit it, before the 40 are
 * counted: the formula picker's prefilter (FX3,
 * docs/plans/fx3-picking-and-pointing.md 2.3, `formula-fit-sql.ts`), so 40
 * hits that don't fit never crowd out one that does.
 */
export function searchBlocks(ctx: Ctx, query: string, fit?: FormulaSlotShape): BlockWithPlacement[] {
  const { db } = ctx

  // The calendar's years, months and days are left out: their headings
  // carry weekday and month names ("@mon" would list every Monday), and a
  // date comes in through the @ menu's date row, which finds its day
  // (docs/plans/datetree-names.md). So are the Date and Number fields'
  // values (`<2026-09-21 Mon>`, `12`), for the same words and digits.

  // The search rule (S5, docs/plans/s5-one-search.md): every word typed
  // starts one of the row's words, or is one of its forms, in any order,
  // read from its text as it shows and its other names. The index holds a
  // link by its label, so "pedido da marta" finds "pedido da [[id:…][Marta
  // Miranda]]" (your Move to… of 2026-10-27).
  const typed = typedWords(query)
  const match = matchQuery(typed, PICKER_SCOPE)
  if (match === null) return []
  // The blocks whose text starts with what was typed.
  const starts = present(startsQuery(typed.words))

  // The 40 the list draws from: twice the rows listed, as the block named
  // what was typed goes first (below). Those whose text starts with what was
  // typed come first, so the block named it stays however many newer rows
  // hold its words apart; then the ones changed last.
  const hitIds = pickerHits(ctx, typed, { match, starts, tags: tagsNamed(db, query) }, fit)
  const rank = new Map(hitIds.map((hit, i) => [hit, i]))
  const rows = rawAll(db, `${SEARCH_ROW_SELECT} WHERE b.id IN (SELECT value FROM json_each(?))`, LIBRARY_BLOCK_ID, JSON.stringify(hitIds)).sort(
    (a, b) => present(rank.get(a[0] as string)) - present(rank.get(b[0] as string)),
  )
  const merged = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem)))

  // A node one of whose other names holds what was typed, where its own
  // name doesn't (docs/plans/other-names.md): the @ menu lists a row for
  // each such name. A node whose own name matches is one row (Miguel's
  // answer of 2026-10-22).
  const aliases = new Map(
    (
      db
        .prepare('SELECT id, aliases FROM blocks WHERE aliases IS NOT NULL AND id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(merged.map((h) => h.block.id))) as Array<{ id: string; aliases: string }>
    ).map((r) => [r.id, readNames(r.aliases)]),
  )
  const ownWords = (h: BlockWithPlacement) => searchWords(blockLabel(h.block.content, h.block.kind))
  // The block named what was typed, whole, or one of whose other names is,
  // leads; the rest keep their order by date (Miguel's look of 2026-10-10:
  // "Marta Pereira" sat under two tasks edited later that mention her).
  const exact = (h: BlockWithPlacement) =>
    wordMatchOf(ownWords(h), typed) === WordMatch.Exactly ||
    (aliases.get(h.block.id)?.some((name) => wordMatchOf(searchWords(name), typed) === WordMatch.Exactly) ?? false)
  const ordered = [...merged.filter(exact), ...merged.filter((h) => !exact(h))]
  const items = decorateSearchItems(ctx, ordered.slice(0, PICKER_ROWS))
  for (const item of items) {
    const names = (aliases.get(item.block.id) ?? []).filter((name) => wordMatchOf(searchWords(name), typed) !== null)
    if (names.length > 0 && wordMatchOf(ownWords(item), typed) === null) item.matchedNames = names
  }
  return withSharedNodes(db, items.length < PICKER_ROWS ? [...items, ...nearPickerRows(ctx, typed, items, PICKER_ROWS - items.length, fit)] : items)
}

/** `items`, each block a shared node holds with that node's id: one read, and none where nothing is shared. */
function withSharedNodes(db: Database, items: BlockWithPlacement[]): BlockWithPlacement[] {
  if (items.length === 0 || !sharesAny(db)) return items
  const nodes = sharedAmong(
    db,
    items.map((item) => item.block.id),
  )
  for (const item of items) {
    const node = nodes.get(item.block.id)
    if (node !== undefined) item.sharedNode = node
  }
  return items
}

/** How many rows a picker lists. */
const PICKER_ROWS = 20

/**
 * A picker with room left takes the rows what was typed may have meant
 * (S5, docs/plans/s5-one-search.md, The rule 5; your answer of 2026-10-27):
 * a typed word no row holds finds its typo's neighbours, or else the words
 * holding it inside them, and a typed word every row holds finds those
 * holding it inside a longer word too. Newest first, after the rest, each
 * marked `near`: the picker lists them under a label, and Enter alone never
 * picks one. None when the index lists more such rows than a walk would
 * read: a word that common inside others names nothing.
 */
function nearPickerRows(ctx: Ctx, typed: Typed, listed: readonly BlockWithPlacement[], room: number, fit?: FormulaSlotShape): BlockWithPlacement[] {
  const { db } = ctx
  const typo = nearQuery(db, typed, PICKER_SCOPE)
  const query = typo?.query ?? insideQuery(db, typed, PICKER_SCOPE)
  const left = outOfReach(db)
  if (query === null || denser(db, query, planning.lookupCap(db, PICKER_HITS), left)) return []
  const ids = db
    .prepare(
      `SELECT b.id FROM search_words f CROSS JOIN blocks b ON b.rowid = f.rowid
        WHERE search_words MATCH ? AND ${PICKER_LISTS_SQL('b', fit)} AND b.id NOT IN (SELECT value FROM json_each(?))
        ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${room * 2}`,
    )
    .pluck()
    .all(query, JSON.stringify([...listed.map((h) => h.block.id), ...left])) as string[]
  if (ids.length === 0) return []
  const rank = new Map(ids.map((id, i) => [id, i]))
  const rows = rawAll(db, `${SEARCH_ROW_SELECT} WHERE b.id IN (SELECT value FROM json_each(?))`, LIBRARY_BLOCK_ID, JSON.stringify(ids)).sort(
    (a, b) => present(rank.get(a[0] as string)) - present(rank.get(b[0] as string)),
  )
  const shown = new Set(listed.map((h) => h.block.id))
  const near = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem))).filter((h) => !shown.has(h.block.id))
  return decorateSearchItems(ctx, near.slice(0, room)).map((h) => ({ ...h, near: [...(typo?.near ?? [])] }))
}

/**
 * The tags whose name the rule finds what was typed in, by the match
 * alone: a tag picker creates what was typed on Enter, so it lists no tag
 * a typo would find. Their names read off the index on `block_tags(tag)`
 * one at a time, as a tag needs no block under Tags to be carried.
 */
function tagsNamed(db: Database, query: string): string[] {
  const names = statement(
    db,
    `WITH RECURSIVE names(tag) AS (
       SELECT MIN(tag) FROM block_tags
       UNION ALL SELECT (SELECT MIN(tag) FROM block_tags WHERE tag > names.tag) FROM names WHERE names.tag IS NOT NULL
     )
     SELECT tag FROM names WHERE tag IS NOT NULL`,
    { pluck: true },
  ).all() as string[]
  return rankByWords(names, query, (t) => t.replace(/_/g, ' '), 0).map((r) => r.item)
}

/** How many rows a picker draws its list from. */
const PICKER_HITS = 40

/** What a picker leaves out: the trash, the calendar's years, months and days, the Date and Number values; and what `fit` doesn't take. */
const PICKER_LISTS_SQL = (b: string, fit?: FormulaSlotShape) =>
  `${b}.id NOT IN (SELECT block_id FROM trash) AND ${b}.id NOT IN (${CALENDAR_BLOCK_IDS_SQL}) AND ${notDateOrNumberValue(b)}${fit === undefined ? '' : ` AND ${formulaSearchSql(fit, b)}`}`

/**
 * A picker's 40: the rows whose text starts with what was typed, newest
 * first, then the rest the words find, or that carry a tag `tags` names,
 * newest first. Each kind is read from the index's list while it holds
 * fewer rows than a walk would read (EA5's `lookupCap`), and else by
 * walking the rows newest first, each tested by the rule, until the 40 are
 * found: one letter matched half the workspace, which the list read and
 * sorted at each keystroke (E19, docs/plans/s5-one-search.md). In a
 * formula's place, where the words are that common, the rows that may fit
 * are read when they are the fewer (`fittingRows`).
 */
function pickerHits(
  ctx: Ctx,
  typed: Typed,
  { match, starts, tags }: { match: string; starts: string; tags: readonly string[] },
  fit?: FormulaSlotShape,
): string[] {
  const { db } = ctx
  const cap = planning.lookupCap(db, PICKER_HITS)
  const startsDense = denser(db, starts, cap)
  // The rows of a shared node the outline holds nowhere are the newest there are, and would take the 40 (#2450).
  const left = outOfReach(db)
  let matchDense: boolean | undefined
  const isMatchDense = () => (matchDense ??= denser(db, match, cap))
  if (fit !== undefined && (startsDense || isMatchDense())) {
    const side = fittingRows(db, typed, fit, cap)
    if (side !== null)
      return hitsAmong(
        db,
        typed,
        side.filter((r) => !left.has(r.id)),
        { tags, fit, left },
      )
  }
  const listed = (query: string, skip: readonly string[]) =>
    db
      .prepare(
        `SELECT b.id FROM search_words f CROSS JOIN blocks b ON b.rowid = f.rowid
          WHERE search_words MATCH ? AND ${PICKER_LISTS_SQL('b', fit)} AND b.id NOT IN (SELECT value FROM json_each(?))
          ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${PICKER_HITS}`,
      )
      .pluck()
      .all(query, JSON.stringify([...skip, ...left])) as string[]
  // Of the rows a walk's page takes, those a picker lists: no calendar year,
  // month or day, no Date or Number value, nothing `fit` leaves out, asked of
  // those rows alone.
  const listable = (ids: string[]) =>
    new Set(
      statement(
        db,
        `SELECT b.id FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND NOT ${calendarBlockSql('b.id')} AND ${notDateOrNumberValue('b')}${fit === undefined ? '' : ` AND ${formulaSearchSql(fit, 'b')}`}`,
        { pluck: true },
      ).all(JSON.stringify(ids)) as string[],
    )

  const first = startsDense ? walkNewest(db, (r) => startsWithWords(r.text, typed.words), PICKER_HITS, cap, { skip: left, listable }) : null
  const startsFirst = first?.map((r) => r.id) ?? listed(starts, [])
  if (startsFirst.length >= PICKER_HITS) return startsFirst
  const held = new Set(startsFirst)
  const want = PICKER_HITS - held.size

  if (isMatchDense()) {
    const carried = new Set(carriersOf(db, tags))
    const rest = walkNewest(db, (r) => carried.has(r.id) || matchesWords([...r.text, ...r.names], typed), want, cap, {
      skip: new Set([...held, ...left]),
      listable,
    })
    if (rest !== null) return [...startsFirst, ...rest.map((r) => r.id)]
  }
  // The words' rows and the tags' carriers, newest first, as one list.
  return [...startsFirst, ...newestOf(db, [...listed(match, [...held]), ...carriersListed(db, tags, [...held, ...left], fit)], want)]
}

/**
 * The rows that may fit `fit` and that a picker lists, newest first, each
 * as the index holds its words, when the indexes name no more than `cap`
 * of them (`formulaFitSourcesSql`); null when they name more, or can't name
 * them. Read when the typed words are held by more rows than a walk reads:
 * a word half the workspace holds, in a place where none of those rows fits,
 * walked twice and then read whole from the index's list (FX3 step 5).
 */
function fittingRows(db: Database, typed: Typed, fit: FormulaSlotShape, cap: number): WalkedRow[] | null {
  if (!formulaFitNamed(fit, typed) || countUpTo(db, formulaFitSourcesSql(fit), [], cap) > cap) return null
  const rows = statement(
    db,
    `SELECT b.id, b.content, b.kind, b.aliases, b.note FROM blocks b
      WHERE b.rowid IN (${formulaFitSourcesSql(fit)}) AND ${PICKER_LISTS_SQL('b', fit)}
      ORDER BY b.updated_at DESC, b.rowid DESC`,
  ).all() as Array<{ id: string; content: string; kind: string | null; aliases: string | null; note: string }>
  return rows.map(walkedRow)
}

/** A picker's 40 among the rows that may fit (`fittingRows`), as the list reads them from the index: the same rule, the same order. */
function hitsAmong(
  db: Database,
  typed: Typed,
  side: readonly WalkedRow[],
  { tags, fit, left }: { tags: readonly string[]; fit: FormulaSlotShape; left: ReadonlySet<string> },
): string[] {
  const startsFirst = side
    .filter((r) => startsWithWords(r.text, typed.words))
    .slice(0, PICKER_HITS)
    .map((r) => r.id)
  if (startsFirst.length >= PICKER_HITS) return startsFirst
  const held = new Set(startsFirst)
  const byWords = side
    .filter((r) => !held.has(r.id) && matchesWords([...r.text, ...r.names], typed))
    .slice(0, PICKER_HITS)
    .map((r) => r.id)
  return [...startsFirst, ...newestOf(db, [...byWords, ...carriersListed(db, tags, [...held, ...left], fit)], PICKER_HITS - held.size)]
}

/** The newest 40 carriers of `tags` a picker lists, but those in `skip`. */
function carriersListed(db: Database, tags: readonly string[], skip: readonly string[], fit?: FormulaSlotShape): string[] {
  if (tags.length === 0) return []
  return db
    .prepare(
      `SELECT b.id FROM (SELECT DISTINCT block_id AS id FROM block_tags WHERE tag IN (SELECT value FROM json_each(?))) c
            CROSS JOIN blocks b ON b.id = c.id
            WHERE ${PICKER_LISTS_SQL('b', fit)} AND b.id NOT IN (SELECT value FROM json_each(?))
            ORDER BY b.updated_at DESC, b.rowid DESC LIMIT ${PICKER_HITS}`,
    )
    .pluck()
    .all(JSON.stringify(tags), JSON.stringify(skip)) as string[]
}

/** The newest `want` of `ids`, once each, by when they changed. */
function newestOf(db: Database, ids: readonly string[], want: number): string[] {
  const order = new Map(
    (
      db.prepare('SELECT id, updated_at AS at, rowid FROM blocks WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)) as Array<{
        id: string
        at: number
        rowid: number
      }>
    ).map((r) => [r.id, r]),
  )
  const rest = [...new Set(ids)].sort((a, b) => {
    const x = present(order.get(a))
    const y = present(order.get(b))
    return y.at - x.at || y.rowid - x.rowid
  })
  return rest.slice(0, want)
}

/** The blocks carrying one of `tags`, for the walk's test. */
function carriersOf(db: Database, tags: readonly string[]): string[] {
  if (tags.length === 0) return []
  return db.prepare('SELECT DISTINCT block_id FROM block_tags WHERE tag IN (SELECT value FROM json_each(?))').pluck().all(JSON.stringify(tags)) as string[]
}

/**
 * The search rows of `ids`, in that order, drawn as `searchBlocks` draws
 * them: clones folded into their node, what the outline doesn't hold left
 * out, tags and path filled in. Cmd+F's two groups list their hits through it
 * (docs/plans/s3-search-box.md).
 */
export function searchRowsFor(ctx: Ctx, ids: readonly string[]): BlockWithPlacement[] {
  if (ids.length === 0) return []
  const rows = rawAll(
    ctx.db,
    `${SEARCH_ROW_SELECT} WHERE b.id IN (${ids.map(() => '?').join(',')}) ` + 'AND b.id NOT IN (SELECT block_id FROM trash)',
    LIBRARY_BLOCK_ID,
    ...ids,
  )
  const byId = new Map(
    rows.map((r) => {
      const item = toSearchItem(r)
      return [item.block.id, item] as const
    }),
  )
  const ordered = ids.map((id) => byId.get(id)).filter((x): x is BlockWithPlacement => x !== undefined)
  return decorateSearchItems(ctx, inOutline(ctx, canonicalizeSearchHits(ctx, ordered)))
}

/**
 * `alias` has no place of its own and is the node of a field's value: its
 * only place is the field (FD5), which a node picker counts as a place, as
 * `liveBlocks` does ("a named entry is where it's named"). `inOutline` then
 * keeps it when its holder is live. `placed` is the alias of the row's
 * chosen placement, null for a block with none.
 */
const VALUE_NODE_SQL = (alias: string, placed: string) => `(${placed}.id IS NULL AND ${inFieldSql(`${alias}.id`)})`

/**
 * The blocks edited most recently, for a node picker with nothing typed yet:
 * the search node's node clause and `move to…` open on these. Live, placed
 * blocks with a name, drawn like a search hit, and a field's value that is a
 * node of its own (shown by its field's breadcrumb), Date and Number values
 * too, as nothing is typed to match; anchors, schema blocks and calendar
 * structure are left out.
 */
export function recentBlocks(ctx: Ctx, limit = 12, within?: ReadonlySet<string>): BlockWithPlacement[] {
  const { db } = ctx
  // `within` keeps the list to those blocks (Connect…'s picker).
  const rows = rawAll(
    db,
    `${SEARCH_ROW_SELECT}
         WHERE b.id NOT IN (SELECT block_id FROM trash)
         AND b.id NOT IN (SELECT value FROM json_each(?))
         AND TRIM(b.content) <> ''
         AND (p.parent_id IS NOT NULL OR ${VALUE_NODE_SQL('b', 'p')})
         ${within === undefined ? '' : 'AND b.id IN (SELECT value FROM json_each(?))'}
         ORDER BY b.updated_at DESC
         LIMIT ?`,
    // Over-fetched: the filters below drop some, and a wrapper collapses
    // into the block it links to.
    LIBRARY_BLOCK_ID,
    JSON.stringify([...outOfReach(db)]),
    ...(within === undefined ? [] : [JSON.stringify([...within])]),
    limit * 4,
  )
  const items = inOutline(ctx, canonicalizeSearchHits(ctx, rows.map(toSearchItem)))
    .filter((h) => !ANCHOR_BLOCK_IDS.has(h.block.id) && !isSchemaBlock(db, h.block.id) && !isCalendarBlock(db, h.block.id))
    .slice(0, limit)
  return withSharedNodes(db, decorateSearchItems(ctx, items))
}
