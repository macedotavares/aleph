// Cmd+F (docs/plans/s3-search-box.md). The text search: the blocks named
// what is typed, then those whose text or note holds it, or one of whose
// other names does (docs/plans/other-names.md), then those holding most of
// it (a typo), best first. It reads `search_fts`, the trigram index V31
// keeps for Cmd+F alone; the pickers keep `searchBlocks`. `searchAll`
// merges it with the meaning index into Cmd+F's one list (2026-10-14),
// after the blocks named from what is typed (2026-10-20). Connect…'s picker
// reads the same list kept to the blocks its question reaches (2026-10-20).

import { flattenOrgLabel } from '@aleph/org'
import {
  ANCHOR_BLOCK_IDS,
  CODE_KIND,
  CONTAINER_KINDS,
  phraseRanges,
  sharedWordShare,
  type BlockKind,
  type BlockWithPlacement,
  type SemanticHit,
} from '@aleph/shared'
import type { Ctx } from './context.js'
import { DATE_AND_NUMBER_VALUES_SQL, searchBlocks, searchRowsFor } from './blocks.js'
import { CALENDAR_BLOCK_IDS_SQL } from './calendar-blocks.js'
import { nodesNamed } from './node-names.js'
import { rankOneList } from './search-rank.js'

/** Lower case, accents off: how Matches compares text, as the index does. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** A text's trigrams, as the index cuts them, less those at a word's edge. */
export function trigrams(text: string): Set<string> {
  const t = fold(text)
  const out = new Set<string>()
  for (let i = 0; i + 3 <= t.length; i++) {
    const g = t.slice(i, i + 3)
    if (g[0] !== ' ' && g[2] !== ' ') out.add(g)
  }
  return out
}

/** Below this share of the query's trigrams, a block is no match. */
const TYPO_FLOOR = 0.34
/** How many candidates the index hands over for scoring. */
const CANDIDATES = 400

type Candidate = { id: string; content: string; kind: string | null; note: string; rank: number }

export function searchMatches(ctx: Ctx, query: string, limit = 12): BlockWithPlacement[] {
  const q = fold(query)
  if (q === '') return []
  const found = textMatches(ctx, query, limit)
  // Two letters make no trigram: the prefix search answers, as it did.
  if (found === null) return searchBlocks(ctx, query).slice(0, limit)
  // Over-asked: clones fold into their node, and a node reached twice counts once.
  return searchRowsFor(ctx, found.ids.slice(0, limit * 2)).slice(0, limit)
}

/**
 * The text search's blocks, best first, over-asked, and those named exactly
 * what was typed. Null for a query too short to make a trigram, which the
 * prefix search answers.
 */
function textMatches(
  ctx: Ctx,
  query: string,
  limit: number,
  scope?: ReadonlySet<string>,
): { ids: string[]; named: Set<string> } | null {
  const q = fold(query)
  const grams = [...trigrams(q)]
  if (grams.length === 0) return null

  const quote = (t: string) => `"${t.replace(/"/g, '""')}"`
  const { clause, args } = scoped(scope, 'b.id')
  const find = (match: string): Candidate[] =>
    ctx.db
      .prepare(
        `SELECT b.id, b.content, b.kind, b.note, bm25(search_fts) AS rank
           FROM search_fts JOIN blocks b ON b.rowid = search_fts.rowid
          WHERE search_fts MATCH ? AND b.id NOT IN (SELECT block_id FROM trash) ${clause}
          ORDER BY rank LIMIT ${CANDIDATES}`,
      )
      .all(match, ...args) as Candidate[]

  // Each tier asks the index only when the ones above it came up short: the
  // phrase as typed, then every word somewhere, then a typo's trigrams. A
  // typo's query matches most of a large workspace, so it runs last.
  const ranked: string[] = []
  const seen = new Set<string>()
  const take = (ids: string[]) => {
    for (const id of ids) if (!seen.has(id) && (scope === undefined || scope.has(id))) { seen.add(id); ranked.push(id) }
  }
  // What was typed, whole, as a block's text or one of its other names,
  // comes first: bm25 scores a name held twice, or in a text and its note,
  // above the name alone.
  const phrase = find(quote(q))
  const text = (c: Candidate) => fold(c.kind === CODE_KIND ? c.content : flattenOrgLabel(c.content))
  take(phrase.filter((c) => text(c) === q).map((c) => c.id))
  take([...nodesNamed(ctx.db, (name) => name.trim() === q).keys()])
  const named = new Set(ranked)
  take(phrase.map((c) => c.id))
  // A node one of whose other names holds it (docs/plans/other-names.md).
  take([...nodesNamed(ctx.db, (name) => name.includes(q)).keys()])
  // A tag whose name holds the query lists what carries it, as today.
  take(ctx.db
    .prepare(
      `SELECT DISTINCT bt.block_id FROM block_tags bt
        WHERE bt.tag LIKE ? AND bt.block_id NOT IN (SELECT block_id FROM trash) ${scoped(scope, 'bt.block_id').clause}
        LIMIT ${CANDIDATES}`,
    )
    .pluck()
    .all(`%${query.trim()}%`, ...args) as string[])
  const words = q.split(' ').filter((w) => w.length >= 3)
  if (ranked.length < limit && words.length > 1) take(find(words.map(quote).join(' AND ')).map((c) => c.id))
  if (ranked.length < limit && q.length >= 4) {
    const typos = find(grams.map(quote).join(' OR '))
      .filter((c) => !seen.has(c.id))
      .map((c) => {
        // A code block's whole code is its text (C3).
        const own = trigrams(`${c.kind === CODE_KIND ? c.content : flattenOrgLabel(c.content)} ${c.note}`)
        return { id: c.id, share: grams.filter((g) => own.has(g)).length / grams.length, rank: c.rank }
      })
      .filter((c) => c.share >= TYPO_FLOOR)
      .sort((a, b) => b.share - a.share || a.rank - b.rank)
    take(typos.map((c) => c.id))
  }
  return { ids: ranked, named }
}

const WORD = /[\p{L}\p{N}]+/gu

/** A text's words, lower case and accents off, as the full-text index cuts them. */
function wordsOf(text: string): string[] {
  return fold(text).match(WORD) ?? []
}

/**
 * Whether `words` start with the query's, word by word, its last word as a
 * prefix: "noemi san" starts "Noemi Sandoval", as "noe" does.
 */
export function startsWithWords(words: readonly string[], query: readonly string[]): boolean {
  if (query.length === 0 || words.length < query.length) return false
  for (let i = 0; i < query.length - 1; i++) if (words[i] !== query[i]) return false
  return words[query.length - 1]!.startsWith(query[query.length - 1]!)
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
export function namedFrom(ctx: Ctx, query: string, scope?: ReadonlySet<string>): string[] {
  const words = wordsOf(query)
  if (words.length === 0) return []
  const { db } = ctx
  const { clause, args } = scoped(scope, 'b.id')
  const own = db
    .prepare(
      `SELECT b.id, b.content, b.kind FROM blocks_fts JOIN blocks b ON b.rowid = blocks_fts.rowid
        WHERE blocks_fts MATCH ? AND b.id NOT IN (SELECT block_id FROM trash)
          AND b.id NOT IN (${CALENDAR_BLOCK_IDS_SQL}) AND b.id NOT IN (${DATE_AND_NUMBER_VALUES_SQL}) ${clause}
        LIMIT ${NAME_POOL}`,
    )
    .all(`^ "${words.join(' ').replace(/"/g, '""')}" *`, ...args) as Array<{ id: string; content: string; kind: BlockKind | null }>
  // Each block's shortest name the query starts, in words.
  const name = new Map<string, string[]>()
  const keep = (id: string, named: string[]) => {
    const was = name.get(id)
    if (was === undefined || named.length < was.length) name.set(id, named)
  }
  for (const b of own) {
    if (ANCHOR_BLOCK_IDS.has(b.id) || (b.kind !== null && CONTAINER_KINDS.includes(b.kind)) || b.kind === CODE_KIND) continue
    const named = wordsOf(flattenOrgLabel(b.content))
    if (startsWithWords(named, words)) keep(b.id, named)
  }
  for (const [id, names] of nodesNamed(db, (n) => startsWithWords(n.match(WORD) ?? [], words))) {
    if (ANCHOR_BLOCK_IDS.has(id) || (scope !== undefined && !scope.has(id))) continue
    for (const n of names) keep(id, wordsOf(n))
  }
  if (name.size === 0) return []
  const ids = JSON.stringify([...name.keys()])
  const tagged = new Set(db.prepare('SELECT DISTINCT block_id FROM block_tags WHERE block_id IN (SELECT value FROM json_each(?))').pluck().all(ids) as string[])
  const edited = new Map(
    (db.prepare('SELECT id, updated_at AS at FROM blocks WHERE id IN (SELECT value FROM json_each(?))').all(ids) as Array<{ id: string; at: number }>)
      .map((r) => [r.id, r.at]),
  )
  const exact = (id: string) => name.get(id)!.join(' ') === words.join(' ')
  const chars = (id: string) => name.get(id)!.join(' ').length
  return [...name.keys()].sort((a, b) =>
    Number(exact(b)) - Number(exact(a))
    || Number(tagged.has(b)) - Number(tagged.has(a))
    || name.get(a)!.length - name.get(b)!.length
    || chars(a) - chars(b)
    || (edited.get(b) ?? 0) - (edited.get(a) ?? 0)
    || (a < b ? -1 : a > b ? 1 : 0))
}

/** How many of the meaning index's closest blocks join the text search's. */
const MEANING_POOL = 40

/** A query's clause keeping `column` to `scope`, and its argument; nothing with no scope. */
function scoped(scope: ReadonlySet<string> | undefined, column: string): { clause: string; args: string[] } {
  return scope === undefined
    ? { clause: '', args: [] }
    : { clause: `AND ${column} IN (SELECT value FROM json_each(?))`, args: [JSON.stringify([...scope])] }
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
  const q = fold(query)
  if (q === '') return []
  const named = namedFrom(ctx, query, scope)
  const rest = await mergedMatches(ctx, query, limit, scope)
  return searchRowsFor(ctx, [...new Set([...named, ...rest])].slice(0, limit * 2)).slice(0, limit)
}

/** The text search and the meaning index's blocks, best first: Cmd+F's list after its names. */
async function mergedMatches(ctx: Ctx, query: string, limit: number, scope?: ReadonlySet<string>): Promise<string[]> {
  const q = fold(query)
  const found = textMatches(ctx, query, 12, scope)
  if (found === null) {
    return searchBlocks(ctx, query).map((r) => r.block.id).filter((id) => scope === undefined || scope.has(id))
  }
  if (q.length < MIN_MEANING_CHARS || ctx.semantic === undefined) return found.ids.slice(0, limit * 2)
  let hits: SemanticHit[] = []
  try {
    hits = await ctx.semantic.search(query, MEANING_POOL, scope === undefined ? undefined : [...scope])
  } catch {
    // The worker isn't running (no model, or it stopped): the text search stands.
    return found.ids.slice(0, limit * 2)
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
  return rankOneList(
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
}
