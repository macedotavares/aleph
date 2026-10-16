// Cmd+F (docs/plans/s3-search-box.md). The text search: the blocks named
// what is typed, then those whose text or note holds it, or one of whose
// other names does (docs/plans/other-names.md), then those holding most of
// it (a typo), best first. It reads `search_fts`, the trigram index V31
// keeps for Cmd+F alone; the pickers keep `searchBlocks`. `searchAll`
// merges it with the meaning index into Cmd+F's one list (2026-10-14).

import { flattenOrgLabel } from '@aleph/org'
import { CODE_KIND, phraseRanges, sharedWordShare, type BlockWithPlacement, type SemanticHit } from '@aleph/shared'
import type { Ctx } from './context.js'
import { searchBlocks, searchRowsFor } from './blocks.js'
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
function textMatches(ctx: Ctx, query: string, limit: number): { ids: string[]; named: Set<string> } | null {
  const q = fold(query)
  const grams = [...trigrams(q)]
  if (grams.length === 0) return null

  const quote = (t: string) => `"${t.replace(/"/g, '""')}"`
  const find = (match: string): Candidate[] =>
    ctx.db
      .prepare(
        `SELECT b.id, b.content, b.kind, b.note, bm25(search_fts) AS rank
           FROM search_fts JOIN blocks b ON b.rowid = search_fts.rowid
          WHERE search_fts MATCH ? AND b.id NOT IN (SELECT block_id FROM trash)
          ORDER BY rank LIMIT ${CANDIDATES}`,
      )
      .all(match) as Candidate[]

  // Each tier asks the index only when the ones above it came up short: the
  // phrase as typed, then every word somewhere, then a typo's trigrams. A
  // typo's query matches most of a large workspace, so it runs last.
  const ranked: string[] = []
  const seen = new Set<string>()
  const take = (ids: string[]) => {
    for (const id of ids) if (!seen.has(id)) { seen.add(id); ranked.push(id) }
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
        WHERE bt.tag LIKE ? AND bt.block_id NOT IN (SELECT block_id FROM trash) LIMIT ${CANDIDATES}`,
    )
    .pluck()
    .all(`%${query.trim()}%`) as string[])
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

/** How many of the meaning index's closest blocks join the text search's. */
const MEANING_POOL = 40
/** A query this short is noise to the model. */
const MIN_MEANING_CHARS = 3

/**
 * Cmd+F's one list (docs/plans/s3-search-box.md, "One list"): what the text
 * search and the meaning index find, merged and ranked by `rankOneList`.
 * Under three letters, or with no meaning index to ask, the text search
 * alone, as it was.
 */
export async function searchAll(ctx: Ctx, query: string, limit = 10): Promise<BlockWithPlacement[]> {
  const q = fold(query)
  if (q === '') return []
  const found = textMatches(ctx, query, 12)
  if (found === null || q.length < MIN_MEANING_CHARS || ctx.semantic === undefined) return searchMatches(ctx, query, limit)
  let hits: SemanticHit[] = []
  try {
    hits = await ctx.semantic.search(query, MEANING_POOL)
  } catch {
    // The worker isn't running (no model, or it stopped): the text search stands.
  }
  const cosine = new Map(hits.map((h) => [h.blockId, h.score]))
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
  return searchRowsFor(ctx, ranked).slice(0, limit)
}
