// The search rule asked of the one index (S5, docs/plans/s5-one-search.md).
// What a typed word matches is `@aleph/shared`'s (`search-words.ts`); this
// turns it into `search_words`' queries, and reads the table's dictionary
// for the two kinds a list takes when it has room: a typo's neighbours and
// the words holding a typed word inside them (The rule, 5).

import type { Database } from 'better-sqlite3'
import { TYPO_MIN_LETTERS, editsOf, type Typed, present } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { quoteIdent } from '../db/sql.js'

/** The columns a place reads (The rule, 3): the pickers the text and other names, Cmd+F and search nodes the note too; `names` alone, a node's other names. */
export type SearchScope = 'text' | 'names' | 'text names' | 'text names note'

/** What a picker reads (S5, The rule 3): a row's text and its other names. */
export const PICKER_SCOPE = 'text names' as const

/** FTS5 quotes a word so it matches as written. */
export function ftsQuote(word: string): string {
  return `"${word.replaceAll('"', '""')}"`
}

/** One typed word: a prefix, or one of its other forms whole. */
function wordTerm(word: string, variants: readonly string[]): string {
  const terms = [`${ftsQuote(word)}*`, ...variants.map(ftsQuote)]
  return terms.length === 1 ? present(terms[0]) : `(${terms.join(' OR ')})`
}

/** Every typed word held by a word of the row, in any order: the match (The rule, 2). Null for nothing typed. */
export function matchQuery(typed: Typed, scope: SearchScope): string | null {
  if (typed.words.length === 0) return null
  return `{${scope}} : (${typed.words.map((w, k) => wordTerm(w, present(typed.variants[k]))).join(' AND ')})`
}

/** The text starting with the typed words, word by word, the last a prefix: a row named from what's typed. */
export function startsQuery(words: readonly string[]): string | null {
  return words.length === 0 ? null : `{text} : ^ ${ftsQuote(words.join(' '))} *`
}

/** The typed words in that order, the last a prefix: a list's third tier. */
export function runQuery(words: readonly string[], scope: SearchScope): string | null {
  return words.length === 0 ? null : `{${scope}} : ${ftsQuote(words.join(' '))} *`
}

/** The typed words in that order, each whole: "contains exactly", and a name a row mentions. */
export function inOrderQuery(words: readonly string[], scope: SearchScope): string | null {
  return words.length === 0 ? null : `{${scope}} : ${ftsQuote(words.join(' '))}`
}

const COLUMNS: Record<SearchScope, readonly string[]> = {
  text: ['text'],
  names: ['names'],
  'text names': ['text', 'names'],
  'text names note': ['text', 'names', 'note'],
}
const LAST = String.fromCodePoint(0x10ffff)

/** The dictionary's columns for `scope`, as a clause binding none. */
function inScope(scope: SearchScope): string {
  return `col IN (${COLUMNS[scope].map((c) => `'${quoteIdent(c)}'`).join(', ')})`
}

/** Whether some row's word in `scope` starts with `word` or is one of its forms. */
function isHeld(db: Database, word: string, variants: readonly string[], scope: SearchScope): boolean {
  const prefixed = statement(db, `SELECT 1 FROM search_dictionary WHERE term >= ? AND term < ? AND ${inScope(scope)} LIMIT 1`, { pluck: true })
  if (prefixed.get(word, word + LAST) !== undefined) return true
  const whole = statement(db, `SELECT 1 FROM search_dictionary WHERE term = ? AND ${inScope(scope)} LIMIT 1`, { pluck: true })
  return variants.some((v) => whole.get(v) !== undefined)
}

/** How many of a typo's neighbours, or of the words holding a typed word, a query asks for. */
const NEAR_WORDS = 8

/** The dictionary's words one edit from `word`, in `scope`, the most used first. */
function typoNeighbours(db: Database, word: string, scope: SearchScope): string[] {
  if (word.length < TYPO_MIN_LETTERS) return []
  const rows = statement(db, `SELECT SUM(doc) FROM search_dictionary WHERE term = ? AND ${inScope(scope)}`, { pluck: true })
  const found: Array<[string, number]> = []
  for (const e of editsOf(word)) {
    const n = rows.get(e) as number | null
    if (n !== null && n > 0) found.push([e, n])
  }
  return found.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, NEAR_WORDS).map(([w]) => w)
}

/** The dictionary's words holding `word` past their first letter, in `scope`, the most used first. */
function wordsHolding(db: Database, word: string, scope: SearchScope): string[] {
  if (word.length < 3 || !/^[\p{L}\p{N}]+$/u.test(word)) return []
  return statement(
    db,
    `SELECT term FROM search_dictionary WHERE term GLOB ? AND ${inScope(scope)} GROUP BY term ORDER BY SUM(doc) DESC, term LIMIT ${NEAR_WORDS}`,
    { pluck: true },
  ).all(`?*${word}*`) as string[]
}

/** The words a near query stands each typed word for, and the words a result marks whole for it. */
export interface NearMatch {
  readonly query: string
  readonly near: readonly string[]
}

/**
 * The match with each typed word no row holds in `scope` read as what it
 * may have meant (The rule, 5): its typo's neighbours, or else the words
 * holding it inside them. Null when every typed word is held already, or
 * one of them is held by nothing near either.
 */
export function nearQuery(db: Database, typed: Typed, scope: SearchScope): NearMatch | null {
  const near: string[] = []
  let changed = false
  const terms: string[] = []
  for (const [k, word] of typed.words.entries()) {
    const variants = present(typed.variants[k])
    if (isHeld(db, word, variants, scope)) {
      terms.push(wordTerm(word, variants))
      continue
    }
    const meant = typoNeighbours(db, word, scope)
    const inside = meant.length > 0 ? [] : wordsHolding(db, word, scope)
    const words = meant.length > 0 ? meant : inside
    if (words.length === 0) return null
    changed = true
    if (meant.length > 0) near.push(...meant)
    terms.push(words.length === 1 ? ftsQuote(present(words[0])) : `(${words.map(ftsQuote).join(' OR ')})`)
  }
  return changed ? { query: `{${scope}} : (${terms.join(' AND ')})`, near } : null
}

/**
 * The words holding a typed word that rows also hold whole: for a list
 * with room left whose every typed word is held, the rows holding one of
 * them inside a longer word ("banco" in "multibanco", The rule, 5). Null
 * when no typed word sits inside another.
 */
export function insideQuery(db: Database, typed: Typed, scope: SearchScope): string | null {
  const terms: string[] = []
  let inside = false
  for (const [k, word] of typed.words.entries()) {
    const holding = wordsHolding(db, word, scope)
    if (holding.length > 0) inside = true
    const all = [`${ftsQuote(word)}*`, ...present(typed.variants[k]).map(ftsQuote), ...holding.map(ftsQuote)]
    terms.push(all.length === 1 ? present(all[0]) : `(${all.join(' OR ')})`)
  }
  return inside ? `{${scope}} : (${terms.join(' AND ')})` : null
}
