// What the semantic worker last answered for each page's Related and each
// search node's clause by meaning, and which of them a pass's vectors could
// change (EA9, docs/plans/ea9-semantic-index-by-change.md, §4): the window
// reads one again when a pass names it, where it read Related at every pause
// and polled the index's status for the clauses.

import type { SemanticHit } from '@aleph/shared'

/** One kept answer: what it ranked by, what it listed, and below what score a vector stays out of it. */
interface Answer {
  vector: Float32Array
  hits: ReadonlySet<string>
  /** The last hit's score when the list was full; with room left, anything enters. */
  floor: number
  /** Related's page and its rows, whose vectors its rank vector reads. */
  rows: ReadonlySet<string>
}

/** Answers kept past this many go, the least recently asked first: the windows show few. */
const KEPT = 64

/**
 * How far below the last hit a changed vector still names an answer: the
 * worker scores it by int8, the answer was ranked by float16 (within
 * 0.0017 on a million random vectors, 2026-10-26).
 */
const ROUNDING = 0.005

export interface Named {
  related: string[]
  queries: string[]
}

function answerOf(vector: Float32Array, hits: readonly SemanticHit[], limit: number, rows: ReadonlySet<string>): Answer {
  return {
    vector,
    hits: new Set(hits.map((h) => h.blockId)),
    floor: hits.length < limit ? -Infinity : hits.at(-1)!.score,
    rows,
  }
}

function keep(into: Map<string, Answer>, key: string, answer: Answer): void {
  into.delete(key)
  into.set(key, answer)
  if (into.size > KEPT) into.delete(into.keys().next().value!)
}

/** Whether a change to `changed` could change what `answer` lists. */
function touches(answer: Answer, changed: ReadonlySet<string>, vectorOf: (id: string) => Float32Array | undefined): boolean {
  for (const id of changed) {
    if (answer.hits.has(id) || answer.rows.has(id)) return true
    const v = vectorOf(id)
    if (v === undefined) continue
    let score = 0
    for (let k = 0; k < v.length; k++) score += v[k]! * answer.vector[k]!
    if (score >= answer.floor - ROUNDING) return true
  }
  return false
}

export class KeptAnswers {
  private readonly related = new Map<string, Answer>()
  private readonly pools = new Map<string, Answer>()

  /** Related's answer for `page`: its rank vector, and its rows a level a list. */
  keepRelated(page: string, rank: Float32Array, levels: readonly string[][], hits: readonly SemanticHit[], limit: number): void {
    keep(this.related, page, answerOf(rank, hits, limit, new Set([page, ...levels.flat()])))
  }

  /** A clause's pool by meaning, by its text. */
  keepPool(text: string, vector: Float32Array, hits: readonly SemanticHit[], limit: number): void {
    keep(this.pools, text, answerOf(vector, hits, limit, new Set()))
  }

  get empty(): boolean {
    return this.related.size === 0 && this.pools.size === 0
  }

  /**
   * The pages and clauses a pass that made, took out or brought back the
   * vectors of `changed` could have changed. `above` holds the blocks
   * `changed` sits under within Related's depth: a page's rows gained since
   * it was asked.
   */
  named(changed: ReadonlySet<string>, vectorOf: (id: string) => Float32Array | undefined, above: ReadonlySet<string>): Named {
    if (changed.size === 0) return { related: [], queries: [] }
    return {
      related: [...this.related].filter(([page, a]) => above.has(page) || touches(a, changed, vectorOf)).map(([page]) => page),
      queries: [...this.pools].filter(([, a]) => touches(a, changed, vectorOf)).map(([text]) => text),
    }
  }

  /** Every kept answer: a whole pass ended, and none says it still indexes. */
  all(): Named {
    return { related: [...this.related.keys()], queries: [...this.pools.keys()] }
  }
}
