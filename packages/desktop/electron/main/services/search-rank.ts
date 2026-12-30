import { present } from '@aleph/shared'
// Cmd+F's one list (docs/plans/s3-search-box.md, "One list", 2026-10-14):
// what the text search and the meaning index find, merged and ranked as
// one. Chosen on your marks of 21 searches against evalspace.org
// (`scripts/cmdf-eval.ts`): today's two lists put a right result
// first in 10 of them, meaning alone in 17, meaning lifted by the query's
// words in 19.
//
// A query found whole as a phrase lifts a result further, a block's own
// text most, and a tag breaks a tie (a query such as "porque
// é que troquei" put a sentence holding its words before the tagged node
// named by them). Queries of one word take no phrase lift: their phrase is
// their word, which the word lift counts already.

/** A block either half found for the query. */
export interface RankCandidate {
  id: string
  /** Its cosine with the query, or null where the index has no vector for it. */
  cosine: number | null
  /** The share of the query's words it holds (`sharedWordShare`). */
  words: number
  /**
   * The query found whole (`phraseRanges`): 1 in the block's own text, 0.5
   * in its note alone, 0 nowhere or for a one-word query.
   */
  phrase: number
  /** It carries a tag: between two results scoring the same, it goes first. */
  tagged: boolean
  /** Named exactly what was typed, as its text or one of its other names: it comes first. */
  pinned: boolean
  /** Its place in the text search's list, or null where only meaning found it. */
  textRank: number | null
}

// The three numbers below are in the shipped model's cosines. They were set on
// evalspace with granite-97m (0.1, 0.1 and 0.07); bekko-a25m spreads a query's
// scores about 2.5 times as wide, so each is 2.5 times what it was, until
// `cmdf-eval` runs again on the marked searches (backlog #2278).
/** How much holding every word of the query lifts a result's cosine. */
export const WORD_LIFT = 0.25
/** How much the query found whole in a block's own text lifts it. */
export const PHRASE_LIFT = 0.25
/** A result scoring further than this below the best is left out. */
export const SCORE_MARGIN = 0.18

/**
 * The list, best first, at most `limit` long. Blocks named what was typed
 * first, in the text search's order. Then, by their cosine lifted by the
 * words they hold, those within `SCORE_MARGIN` of the best; a block the
 * index has no vector for (a new one, while it fills) scores as the lowest
 * that has one. With no vector at all (no model, or before the first pass),
 * the text search's order stands.
 */
export function rankOneList(candidates: readonly RankCandidate[], limit: number): string[] {
  const pinned = candidates.filter((c) => c.pinned).sort((a, b) => (a.textRank ?? Infinity) - (b.textRank ?? Infinity))
  const rest = candidates.filter((c) => !c.pinned)
  const cosines = rest.map((c) => c.cosine).filter((c): c is number => c !== null)
  let ranked: RankCandidate[]
  if (cosines.length === 0) {
    ranked = rest.filter((c) => c.textRank !== null).sort((a, b) => (a.textRank ?? 0) - (b.textRank ?? 0))
  } else {
    const floor = Math.min(...cosines)
    const score = (c: RankCandidate) => (c.cosine ?? floor) + WORD_LIFT * c.words + PHRASE_LIFT * c.phrase
    const sorted = [...rest].sort((a, b) =>
      score(b) - score(a) || Number(b.tagged) - Number(a.tagged) || (a.textRank ?? Infinity) - (b.textRank ?? Infinity))
    const best = sorted.length === 0 ? 0 : score(present(sorted[0]))
    ranked = sorted.filter((c) => score(c) >= best - SCORE_MARGIN)
  }
  return [...pinned, ...ranked].map((c) => c.id).slice(0, limit)
}
