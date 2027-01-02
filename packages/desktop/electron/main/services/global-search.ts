// Cmd+F (docs/plans/s3-search-box.md). The text search: the blocks named
// what is typed, then those holding its words in that order, or one of
// whose other names does (docs/plans/other-names.md), then those holding
// every word, best first; with room left, what a typo may have meant and
// the words holding a typed one. It reads the one full-text index by the
// search rule, as every place a search is typed does (S5,
// docs/plans/s5-one-search.md). `searchAll` merges it with the meaning
// index into Cmd+F's one list (2026-10-14), after the blocks named from
// what is typed (2026-10-20). Connect…'s picker reads the same list kept to
// the blocks its question reaches (2026-10-20).

import { flattenOrgLabel } from '@aleph/org'
import { ANCHOR_BLOCK_IDS,
  CODE_KIND,
  CONTAINER_KINDS,
  holdsRun,
  matchesWords,
  phraseRanges,
  rankByWords,
  searchWords,
  sharedWordShare,
  startsWithWords,
  typedWords,
  type BlockKind,
  type BlockWithPlacement,
  type SemanticHit, present } from '@aleph/shared'
import type { Ctx } from './context.js'
import { notDateOrNumberValue, searchRowsFor } from './block-search.js'
import { CALENDAR_BLOCK_IDS_SQL } from './calendar-blocks.js'
import { readNames } from './names.js'
import { insideQuery, matchQuery, nearQuery, runQuery, startsQuery, type SearchScope } from './search-match.js'
import { rankOneList } from './search-rank.js'
import { planning } from './candidates.js'
import { denser, walkNewest, type WalkedRow } from './newest-walk.js'
import { outOfReach } from './unplaced-blocks.js'

/** How many candidates the index hands over for each tier. */
const CANDIDATES = 400
/** How many a walk reads newest first for a tier the index lists in too many rows: the one list ranks its first 24. */
const WALKED = 48

/** What Cmd+F reads (S5, The rule 3): a row's text, its other names and its note. */
const SCOPE: SearchScope = 'text names note'

/** A row's text as it shows, a code block's whole code (C3). */
function shownText(content: string, kind: string | null): string {
  return kind === CODE_KIND ? content : flattenOrgLabel(content)
}

export function searchMatches(ctx: Ctx, query: string, limit = 12): BlockWithPlacement[] {
  const found = textMatches(ctx, query, limit)
  if (found === null) return []
  // Over-asked: clones fold into their node, and a node reached twice counts once.
  return withNear(searchRowsFor(ctx, found.ids.slice(0, limit * 2)), found.near).slice(0, limit)
}

/** The text search's rows, best first, over-asked; those named exactly what was typed; and the rows found by what it may have meant. */
interface TextMatches {
  ids: string[]
  named: Set<string>
  /** A row found by a typo's neighbour or a word holding a typed word: the neighbours it holds, which its marks draw whole. */
  near: Map<string, string[]>
}

/**
 * The text search (S5, docs/plans/s5-one-search.md, The rule): the blocks
 * named exactly what was typed, then those holding the typed words in that
 * order, those one of whose other names holds them, the carriers of a tag
 * whose name does, and those holding every typed word; with room left, the
 * rows a typo's neighbours find, and the rows holding a typed word inside
 * a longer one. Null for nothing typed.
 */
function textMatches(ctx: Ctx, query: string, limit: number, scope?: ReadonlySet<string>, left = outOfReach(ctx.db)): TextMatches | null {
  const typed = typedWords(query)
  if (typed.words.length === 0) return null
  const clause = scopeClause(scope, 'b.id')
  const args = scopeArgs(scope)
  interface Found { id: string; content: string; kind: string | null; aliases?: string | null }
  const ranked = (match: string): Found[] =>
    ctx.db
      .prepare(
        `SELECT b.id, b.content, b.kind, b.aliases FROM search_words f JOIN blocks b ON b.rowid = f.rowid
          WHERE search_words MATCH ? AND b.id NOT IN (SELECT block_id FROM trash) AND b.id NOT IN (SELECT value FROM json_each(?)) ${clause}
          ORDER BY bm25(search_words) LIMIT ${CANDIDATES}`,
      )
      .all(match, JSON.stringify([...left]), ...args) as Found[]
  // A tier whose match the index lists in more rows than a walk reads
  // (one letter, "de") takes its rows newest first by the walk, each tested
  // by the rule as `test` asks it: ranking them all read them all (E19).
  const cap = planning.lookupCap(ctx.db, CANDIDATES)
  const find = (match: string | null, test?: (r: WalkedRow) => boolean): Found[] => {
    if (match === null) return []
    if (test === undefined || !denser(ctx.db, match, cap)) return ranked(match)
    return walkNewest(ctx.db, (r) => (scope === undefined || scope.has(r.id)) && test(r), WALKED, cap, { skip: left }) ?? ranked(match)
  }
  const inRun = (r: WalkedRow) => holdsRun(r.text, typed.words) || holdsRun(r.names, typed.words) || holdsRun(r.note, typed.words)
  const everyWord = (r: WalkedRow) => matchesWords([...r.text, ...r.names, ...r.note], typed)

  // Each tier asks the index only when the ones above it came up short.
  const ids: string[] = []
  const seen = new Set<string>()
  const take = (found: Iterable<string>) => {
    for (const id of found) if (!seen.has(id) && (scope === undefined || scope.has(id))) { seen.add(id); ids.push(id) }
  }
  const same = (words: readonly string[]) => words.length === typed.words.length && words.every((w, i) => w === typed.words[i])
  // What was typed, whole, as a block's text or one of its other names,
  // comes first: bm25 scores a name held twice, or in a text and its note,
  // above the name alone.
  const run = find(runQuery(typed.words, SCOPE), inRun)
  take(run.filter((c) => same(searchWords(shownText(c.content, c.kind)))).map((c) => c.id))
  const otherNamed = find(matchQuery(typed, 'names'))
  take(otherNamed.filter((c) => readNames(c.aliases ?? null).some((n) => same(searchWords(n)))).map((c) => c.id))
  const named = new Set(ids)
  take(run.map((c) => c.id))
  // A node one of whose other names holds it (docs/plans/other-names.md).
  take(otherNamed.map((c) => c.id))
  // A tag whose name matches lists what carries it.
  take(tagCarriers(ctx, query, left, scope))
  if (ids.length < limit) take(find(matchQuery(typed, SCOPE), everyWord).map((c) => c.id))
  const near = new Map<string, string[]>()
  if (ids.length < limit) {
    const typo = nearQuery(ctx.db, typed, SCOPE)
    const inside = typo === null ? insideQuery(ctx.db, typed, SCOPE) : null
    const query = typo?.query ?? inside
    // A word that common inside others names nothing: its rows stay out.
    for (const c of query === null || denser(ctx.db, query, cap, left) ? [] : ranked(query)) {
      if (seen.has(c.id)) continue
      near.set(c.id, typo === null ? [] : [...typo.near])
    }
    take(near.keys())
  }
  return { ids, named, near }
}

/** The carriers of each tag whose name the rule finds what was typed in, live ones, up to the candidates' count. */
function tagCarriers(ctx: Ctx, query: string, left: ReadonlySet<string>, scope?: ReadonlySet<string>): string[] {
  const names = ctx.db.prepare('SELECT DISTINCT tag FROM block_tags').pluck().all() as string[]
  const matching = rankByWords(names, query, (t) => t.replace(/_/g, ' ')).filter((r) => r.match !== null).map((r) => r.item)
  if (matching.length === 0) return []
  const clause = scopeClause(scope, 'bt.block_id')
  const args = scopeArgs(scope)
  return ctx.db
    .prepare(
      `SELECT DISTINCT bt.block_id FROM block_tags bt
        WHERE bt.tag IN (SELECT value FROM json_each(?)) AND bt.block_id NOT IN (SELECT block_id FROM trash)
          AND bt.block_id NOT IN (SELECT value FROM json_each(?)) ${clause}
        LIMIT ${CANDIDATES}`,
    )
    .pluck()
    .all(JSON.stringify(matching), JSON.stringify([...left]), ...args) as string[]
}

/** The rows found by what was typed may have meant, marked so (`BlockWithPlacement.near`). */
function withNear(rows: BlockWithPlacement[], near: ReadonlyMap<string, string[]>): BlockWithPlacement[] {
  if (near.size === 0) return rows
  return rows.map((r) => {
    const words = near.get(r.block.id)
    return words === undefined ? r : { ...r, near: words }
  })
}

/** How many blocks named from what is typed are read before they're ordered. */
const NAME_POOL = 400

/**
 * The blocks named from what is typed (TASKS.md, Search, your answers of
 * 2026-10-20): their own text, or one of their other names, starts with the
 * query, word by word, its last word as a prefix, so "noe" names Noemi
 * Sandoval from the third letter, and "n" from the first. A block named
 * exactly what was typed first; then tagged before untagged, the shorter
 * name first, the one edited last breaking a tie. Anchors, containers, the
 * calendar's years, months and days and Date and Number values name nothing
 * here, as no search lists them.
 */
export function namedFrom(ctx: Ctx, query: string, scope?: ReadonlySet<string>, left = outOfReach(ctx.db)): string[] {
  const typed = typedWords(query)
  const words = typed.words
  if (words.length === 0) return []
  const { db } = ctx
  const clause = scopeClause(scope, 'b.id')
  const args = scopeArgs(scope)
  const candidates = (match: string | null) =>
    match === null
      ? []
      : (db
          .prepare(
            `SELECT b.id, b.content, b.kind, b.aliases FROM search_words f JOIN blocks b ON b.rowid = f.rowid
              WHERE search_words MATCH ? AND b.id NOT IN (SELECT block_id FROM trash) AND b.id NOT IN (SELECT value FROM json_each(?))
                AND b.id NOT IN (${CALENDAR_BLOCK_IDS_SQL}) AND ${notDateOrNumberValue('b')} ${clause}
              LIMIT ${NAME_POOL}`,
          )
          .all(match, JSON.stringify([...left]), ...args) as Array<{ id: string; content: string; kind: BlockKind | null; aliases: string | null }>)
  // Each block's shortest name the query starts, in words.
  const name = new Map<string, string[]>()
  const keep = (id: string, named: string[]) => {
    const was = name.get(id)
    if (was === undefined || named.length < was.length) name.set(id, named)
  }
  const nameable = (b: { id: string; kind: BlockKind | null }) =>
    !ANCHOR_BLOCK_IDS.has(b.id) && !(b.kind !== null && CONTAINER_KINDS.includes(b.kind)) && b.kind !== CODE_KIND
  for (const b of candidates(startsQuery(words))) {
    if (!nameable(b)) continue
    const named = searchWords(flattenOrgLabel(b.content))
    if (startsWithWords(named, words)) keep(b.id, named)
  }
  for (const b of candidates(matchQuery(typed, 'names'))) {
    if (ANCHOR_BLOCK_IDS.has(b.id)) continue
    for (const n of readNames(b.aliases)) {
      const named = searchWords(n)
      if (startsWithWords(named, words)) keep(b.id, named)
    }
  }
  if (name.size === 0) return []
  const ids = JSON.stringify([...name.keys()])
  const tagged = new Set(db.prepare('SELECT DISTINCT block_id FROM block_tags WHERE block_id IN (SELECT value FROM json_each(?))').pluck().all(ids) as string[])
  const edited = new Map(
    (db.prepare('SELECT id, updated_at AS at FROM blocks WHERE id IN (SELECT value FROM json_each(?))').all(ids) as Array<{ id: string; at: number }>)
      .map((r) => [r.id, r.at]),
  )
  const exact = (id: string) => present(name.get(id)).join(' ') === words.join(' ')
  const chars = (id: string) => present(name.get(id)).join(' ').length
  return [...name.keys()].sort((a, b) =>
    Number(exact(b)) - Number(exact(a))
    || Number(tagged.has(b)) - Number(tagged.has(a))
    || present(name.get(a)).length - present(name.get(b)).length
    || chars(a) - chars(b)
    || (edited.get(b) ?? 0) - (edited.get(a) ?? 0)
    || (a < b ? -1 : a > b ? 1 : 0))
}

/** How many of the meaning index's closest blocks join the text search's. */
const MEANING_POOL = 40

/** A query's clause keeping `column` to `scope`; nothing with no scope. Its argument is `scopeArgs`. */
function scopeClause(scope: ReadonlySet<string> | undefined, column: string): string {
  return scope === undefined ? '' : `AND ${column} IN (SELECT value FROM json_each(?))`
}

/** The argument `scopeClause`'s `?` binds: the scope as JSON; none with no scope. */
function scopeArgs(scope: ReadonlySet<string> | undefined): string[] {
  return scope === undefined ? [] : [JSON.stringify([...scope])]
}
/** A query this short is noise to the model. */
const MIN_MEANING_CHARS = 3

/**
 * Cmd+F's one list (docs/plans/s3-search-box.md, "One list"): the blocks
 * named from what is typed first (`namedFrom`), then what the text search
 * and the meaning index find, merged and ranked by `rankOneList`. Under
 * three letters, or with no meaning index to ask, the text search alone
 * after the names, as it was. `scope` keeps every half of it to those
 * blocks (Connect…'s picker, the blocks a question reaches).
 */
export async function searchAll(ctx: Ctx, query: string, limit = 10, scope?: ReadonlySet<string>): Promise<BlockWithPlacement[]> {
  if (searchWords(query).length === 0) return []
  // The rows of a shared node the outline holds nowhere would take the places of your own (#2450).
  const left = outOfReach(ctx.db)
  const named = namedFrom(ctx, query, scope, left)
  const rest = await mergedMatches(ctx, query, limit, { scope, left })
  return withNear(searchRowsFor(ctx, [...new Set([...named, ...rest.ids])].slice(0, limit * 2)), rest.near).slice(0, limit)
}

/** The text search and the meaning index's blocks, best first: Cmd+F's list after its names. */
async function mergedMatches(ctx: Ctx, query: string, limit: number, { scope, left }: { scope: ReadonlySet<string> | undefined; left: ReadonlySet<string> }): Promise<{ ids: string[]; near: Map<string, string[]> }> {
  const found = textMatches(ctx, query, 12, scope, left)
  if (found === null) return { ids: [], near: new Map() }
  const near = found.near
  if (query.trim().length < MIN_MEANING_CHARS || ctx.semantic === undefined) return { ids: found.ids.slice(0, limit * 2), near }
  let hits: SemanticHit[]
  try {
    hits = await ctx.semantic.search(query, MEANING_POOL, scope === undefined ? undefined : [...scope])
  } catch {
    // why: the worker isn't running (no model, or it stopped): the text search stands.
    return { ids: found.ids.slice(0, limit * 2), near }
  }
  const cosine = new Map(hits.filter((h) => scope === undefined || scope.has(h.blockId)).map((h) => [h.blockId, h.score]))
  const textRank = new Map(found.ids.slice(0, 24).map((id, i) => [id, i]))
  const ids = [...new Set([...textRank.keys(), ...cosine.keys()])]
  const texts = new Map(
    (ctx.db
      .prepare('SELECT id, content, note, kind FROM blocks WHERE id IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify(ids)) as Array<{ id: string; content: string; note: string; kind: string | null }>)
      .map((b) => [b.id, { title: b.kind === CODE_KIND ? b.content : flattenOrgLabel(b.content), note: b.note }]),
  )
  const tagged = new Set(
    ctx.db
      .prepare('SELECT DISTINCT block_id FROM block_tags WHERE block_id IN (SELECT value FROM json_each(?))')
      .pluck()
      .all(JSON.stringify(ids)) as string[],
  )
  const phrase = (id: string): number => {
    const t = texts.get(id)
    if (t === undefined) return 0
    if (phraseRanges(t.title, query).length > 0) return 1
    return phraseRanges(t.note, query).length > 0 ? 0.5 : 0
  }
  const ranked = rankOneList(
    ids.map((id) => {
      const t = texts.get(id)
      return {
        id,
        cosine: cosine.get(id) ?? null,
        words: sharedWordShare(t === undefined ? '' : `${t.title} ${t.note}`, query),
        phrase: phrase(id),
        tagged: tagged.has(id),
        pinned: found.named.has(id),
        textRank: textRank.get(id) ?? null,
      }
    }),
    limit * 2,
  )
  return { ids: ranked, near }
}
