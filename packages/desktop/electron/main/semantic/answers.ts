// What the semantic worker last answered for each page's Related and each
// search node's clause by meaning, and which of them a pass's vectors could
// change (EA9, docs/plans/ea9-semantic-index-by-change.md, §4): the window
// reads one again when a pass names it, where it read Related at every pause
// and polled the index's status for the clauses. A clause's pool no pass has
// named since is answered as kept: a search node by meaning ran whole after
// every pause in the writes (EA8, until P5 kept it), and asked the model for
// its text each time, 40 nodes 1.6 s of the worker at 100k.

import type { SemanticHit } from '@aleph/shared'
import { present } from '@aleph/shared'

/** One kept answer: what it ranked by, what it listed, and below what score a vector stays out of it. */
interface Answer {
  /** Null when it was asked before there was anything to rank by: any vector changes it. */
  vector: Float32Array | null
  hits: readonly SemanticHit[]
  listed: ReadonlySet<string>
  limit: number
  /** The last hit's score when the list was full; with room left, anything enters. */
  floor: number
  /** Related's page and its rows, whose vectors its rank vector reads. */
  rows: ReadonlySet<string>
  /** No pass has named it since it was answered. */
  current: boolean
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

function answerOf(vector: Float32Array | null, hits: readonly SemanticHit[], limit: number, rows: ReadonlySet<string>): Answer {
  return {
    vector,
    hits,
    listed: new Set(hits.map((h) => h.blockId)),
    limit,
    floor: hits.length < limit ? -Infinity : present(hits.at(-1)).score,
    rows,
    current: true,
  }
}

function keep(into: Map<string, Answer>, key: string, answer: Answer): void {
  into.delete(key)
  into.set(key, answer)
  if (into.size > KEPT) into.delete(present(into.keys().next().value))
}

/** Whether a change to `changed` could change what `answer` lists. */
function touches(answer: Answer, changed: ReadonlySet<string>, vectorOf: (id: string) => Float32Array | undefined): boolean {
  if (answer.vector === null) return true
  for (const id of changed) {
    if (answer.listed.has(id) || answer.rows.has(id)) return true
    const v = vectorOf(id)
    if (v === undefined) continue
    let score = 0
    for (let k = 0; k < v.length; k++) score += (v[k] ?? 0) * (answer.vector[k] ?? 0)
    if (score >= answer.floor - ROUNDING) return true
  }
  return false
}

export class KeptAnswers {
  private readonly related = new Map<string, Answer>()
  private readonly pools = new Map<string, Answer>()

  /** Related's answer for `page`: its rank vector, null with none yet, and its rows a level a list. */
  keepRelated(page: string, rank: Float32Array | null, levels: readonly string[][], hits: readonly SemanticHit[], limit: number): void {
    keep(this.related, page, answerOf(rank, hits, limit, new Set([page, ...levels.flat()])))
  }

  /** A clause's pool by meaning, by its text: the vector its text embeds to, null before there was anything to rank. */
  keepPool(text: string, vector: Float32Array | null, hits: readonly SemanticHit[], limit: number): void {
    keep(this.pools, text, answerOf(vector, hits, limit, new Set()))
  }

  /**
   * A clause's kept pool for `limit` hits: its hits while no pass has named
   * it, and the vector its text embeds to either way.
   */
  pool(text: string, limit: number): { hits: readonly SemanticHit[] | null; vector: Float32Array | null } | null {
    const kept = this.pools.get(text)
    if (kept === undefined) return null
    return { hits: kept.current && kept.limit === limit ? kept.hits : null, vector: kept.vector }
  }

  get empty(): boolean {
    return this.related.size === 0 && this.pools.size === 0
  }

  /**
   * The pages and clauses a pass that made, took out or brought back the
   * vectors of `changed` could have changed, which stop being current.
   * `above` holds the blocks `changed` sits under within Related's depth: a
   * page's rows gained since it was asked.
   */
  named(changed: ReadonlySet<string>, vectorOf: (id: string) => Float32Array | undefined, above: ReadonlySet<string>): Named {
    if (changed.size === 0) return { related: [], queries: [] }
    const related = [...this.related].filter(([page, a]) => above.has(page) || touches(a, changed, vectorOf))
    const queries = [...this.pools].filter(([, a]) => touches(a, changed, vectorOf))
    for (const [, a] of [...related, ...queries]) a.current = false
    return { related: related.map(([page]) => page), queries: queries.map(([text]) => text) }
  }

  /** Every kept answer: a whole pass ended, and none says it still indexes. */
  all(): Named {
    for (const a of [...this.related.values(), ...this.pools.values()]) a.current = false
    return { related: [...this.related.keys()], queries: [...this.pools.keys()] }
  }
}
