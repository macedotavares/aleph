import { present } from './present'
// The one rule for what a search finds (docs/plans/s5-one-search.md, The
// rule). A text's words: letters and digits, accents off, lower case, the
// unspaced scripts cut by the system's word breaker. A match: each word
// typed starts one of a text's words, in any order, or is one of its other
// forms (a plural, a singular, a spelling from before or after the 1990
// agreement). The full-text index holds each row's words as `searchWords`
// cuts them, the queries ask for each typed word as `wordMatches` reads it,
// and the lists held in memory and the marks call the same functions, so
// none of them can disagree. The phone's search takes the rule too
// (`fixtures/search-words.json`).

/** A word's letters, lower case, accents off. */
export function foldWord(word: string): string {
  return word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

/** A word as a text holds it: folded, and where it stands in the text. */
export interface WordAt {
  readonly word: string
  readonly start: number
  readonly end: number
}

// A word starts with a letter or a digit; the marks after a letter belong
// to it, so text in decomposed form ("naïve") stays one word.
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu
// Scripts written without spaces between words, cut by `Intl.Segmenter`.
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u
let segmenter: Intl.Segmenter | undefined

/** A text's words as the rule cuts them, each with where it stands. */
export function wordsAt(text: string): WordAt[] {
  const out: WordAt[] = []
  for (const m of text.matchAll(WORD)) {
    const run = m[0]
    if (!UNSPACED.test(run)) {
      out.push({ word: foldWord(run), start: m.index, end: m.index + run.length })
      continue
    }
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' })
    for (const s of segmenter.segment(run)) {
      if (s.isWordLike) out.push({ word: foldWord(s.segment), start: m.index + s.index, end: m.index + s.index + s.segment.length })
    }
  }
  return out
}

/** A text's words, folded: what the index holds for it, and how a query is cut. */
export function searchWords(text: string): string[] {
  return wordsAt(text).map((w) => w.word)
}

// A plural's endings and the singular's, on folded text. The part before
// the ending keeps at least two letters, so "mais" is not "mal" and "reis"
// is not "rel". A bare "-es" comes off only where a singular ends as those
// that take it do, so "notes" is "note" and never "not".
const PLURALS: Array<[string, string, RegExp?]> = [
  ['oes', 'ao'], // reuniões, reunião
  ['aes', 'ao'], // alemães, alemão
  ['ais', 'al'], // animais, animal
  ['eis', 'el'], // papéis, papel
  ['ois', 'ol'], // lençóis, lençol
  ['uis', 'ul'], // azuis, azul
  ['ns', 'm'], // nuvens, nuvem
  ['ies', 'y'], // cities, city
  ['es', '', /(?:[rzsx]|ch|sh)$/], // flores, flor; vozes, voz; boxes, box
  ['s', ''], // casas, casa; notes, note
]

/** The singulars a folded word's endings allow, itself first. */
export function singularForms(word: string): string[] {
  const out = [word]
  if (word.endsWith('ss')) return out
  for (const [plural, singular, after] of PLURALS) {
    if (!word.endsWith(plural)) continue
    const stem = word.slice(0, -plural.length)
    if (stem.length < 2 || stem.length + singular.length < 3) continue
    if (after !== undefined && !after.test(stem)) continue
    out.push(stem + singular)
  }
  return out
}

/** The plurals a folded word may take, by the same table read back. */
function pluralForms(word: string): string[] {
  const out: string[] = []
  const stemmed = (ending: string, ...plurals: string[]) => {
    const stem = word.slice(0, -ending.length)
    if (stem.length >= 2) for (const p of plurals) out.push(stem + p)
  }
  if (word.endsWith('ao')) stemmed('ao', 'oes', 'aes', 'aos')
  else if (/[aeou]l$/.test(word)) stemmed(word.slice(-2), `${String(word.at(-2))}is`)
  else if (word.endsWith('m')) stemmed('m', 'ns')
  else if (/[^aeiou]y$/.test(word)) stemmed('y', 'ies')
  if (/(?:[rzsx]|ch|sh)$/.test(word)) out.push(`${word}es`)
  if (!word.endsWith('s')) out.push(`${word}s`)
  return out
}

// Pre-1990 spellings and the form they took after the 1990 agreement,
// folded (S1, docs/plans/s1-semantic-evaluation.md: your answer of
// 2026-09-30, a fold for the keyword half). European Portuguese keeps
// "facto" and "contacto".
const REFORM: ReadonlyArray<readonly [string, string]> = [
  ['accao', 'acao'], ['accoes', 'acoes'], ['acta', 'ata'], ['actas', 'atas'], ['acto', 'ato'],
  ['actos', 'atos'], ['adoptar', 'adotar'], ['baptismo', 'batismo'], ['exactidao', 'exatidao'],
  ['fraccao', 'fracao'], ['infraccao', 'infracao'], ['redaccao', 'redacao'], ['activo', 'ativo'], ['activa', 'ativa'],
  ['activos', 'ativos'], ['activas', 'ativas'], ['actividade', 'atividade'],
  ['actividades', 'atividades'], ['actual', 'atual'], ['actuais', 'atuais'],
  ['actualmente', 'atualmente'], ['actualizar', 'atualizar'], ['actualizacao', 'atualizacao'],
  ['adopcao', 'adocao'], ['afectar', 'afetar'], ['afectado', 'afetado'],
  ['arquitecto', 'arquiteto'], ['arquitecta', 'arquiteta'], ['arquitectura', 'arquitetura'],
  ['baptizado', 'batizado'], ['coleccao', 'colecao'], ['colectivo', 'coletivo'],
  ['correccao', 'correcao'], ['correcto', 'correto'], ['correcta', 'correta'],
  ['direccao', 'direcao'], ['director', 'diretor'], ['directora', 'diretora'],
  ['directo', 'direto'], ['directa', 'direta'], ['directamente', 'diretamente'],
  ['efectivo', 'efetivo'], ['efectuar', 'efetuar'], ['electrico', 'eletrico'],
  ['electrica', 'eletrica'], ['electricidade', 'eletricidade'], ['electronico', 'eletronico'],
  ['espectaculo', 'espetaculo'], ['exacto', 'exato'], ['exacta', 'exata'],
  ['exactamente', 'exatamente'], ['excepcao', 'excecao'], ['excepcional', 'excecional'],
  ['factura', 'fatura'], ['facturas', 'faturas'], ['facturacao', 'faturacao'],
  ['inactivo', 'inativo'], ['objectivo', 'objetivo'], ['objectivos', 'objetivos'],
  ['optimo', 'otimo'], ['optima', 'otima'], ['optimizacao', 'otimizacao'],
  ['optimizar', 'otimizar'], ['perspectiva', 'perspetiva'], ['projecto', 'projeto'],
  ['projectos', 'projetos'], ['proteccao', 'protecao'], ['reaccao', 'reacao'],
  ['recepcao', 'rececao'], ['respectivo', 'respetivo'], ['seccao', 'secao'],
  ['seleccao', 'selecao'], ['seleccionar', 'selecionar'], ['sector', 'setor'],
]
const RESPELLED = new Map<string, string>([...REFORM, ...REFORM.map(([a, b]) => [b, a] as const)])

/**
 * The other words a folded word stands for: its singulars and plurals, and
 * its spelling from before or after the 1990 agreement, with theirs. Read
 * from the word itself, so a saved search finds the same rows whatever the
 * workspace holds. None for a word under three letters, whose beginning
 * already finds them.
 */
export function wordVariants(word: string): string[] {
  if (word.length < 3) return []
  const out = new Set<string>()
  const respelled = RESPELLED.get(word)
  for (const w of respelled === undefined ? [word] : [word, respelled]) {
    out.add(w)
    for (const s of singularForms(w)) {
      out.add(s)
      const r = RESPELLED.get(s)
      if (r !== undefined) out.add(r)
    }
    for (const p of pluralForms(w)) out.add(p)
  }
  out.delete(word)
  return [...out]
}

/** Whether two words are the same word, accents, case and a plural aside. */
export function sameWord(a: string, b: string): boolean {
  const fa = singularForms(foldWord(a))
  const fb = new Set(singularForms(foldWord(b)))
  return fa.some((f) => fb.has(f))
}

/** Whether a text's folded word holds a typed one: it starts with it, or is one of its other forms. */
export function wordMatches(word: string, typed: string, variants: readonly string[] = wordVariants(typed)): boolean {
  return word.startsWith(typed) || variants.includes(word)
}

/** What was typed, cut into words, each with its other forms: asked of many texts, read once. */
export interface Typed {
  readonly words: readonly string[]
  readonly variants: ReadonlyArray<readonly string[]>
}

export function typedWords(query: string): Typed {
  const words = searchWords(query)
  return { words, variants: words.map(wordVariants) }
}

/** Whether every typed word is held by one of `words` (The rule, 2). */
export function matchesWords(words: readonly string[], typed: Typed): boolean {
  return typed.words.every((t, k) => words.some((w) => wordMatches(w, t, typed.variants[k])))
}

/** Whether `words` start with the typed ones, word by word, the last as a prefix: a name "named from" what's typed. */
export function startsWithWords(words: readonly string[], typed: readonly string[]): boolean {
  if (typed.length === 0 || words.length < typed.length) return false
  for (let i = 0; i < typed.length - 1; i++) if (words[i] !== typed[i]) return false
  return present(words[typed.length - 1]).startsWith(present(typed[typed.length - 1]))
}

/** Whether `words` hold the typed ones in that order, the last as a prefix: a list's third tier. */
export function holdsRun(words: readonly string[], typed: readonly string[]): boolean {
  const last = typed.length - 1
  if (last < 0) return false
  for (let i = 0; i + last < words.length; i++) {
    if (typed.every((t, k) => (k === last ? present(words[i + k]).startsWith(t) : words[i + k] === t))) return true
  }
  return false
}

/** Whether `words` hold the typed ones in that order, each whole: "contains exactly", and a name a row mentions. */
export function holdsInOrder(words: readonly string[], typed: readonly string[]): boolean {
  if (typed.length === 0) return false
  for (let i = 0; i + typed.length <= words.length; i++) if (typed.every((t, k) => words[i + k] === t)) return true
  return false
}

const EDIT_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/**
 * Every word one edit from a folded word: a letter dropped, two side by
 * side swapped, one replaced or one added. Asked of a dictionary of words,
 * they are a typo's neighbours (The rule, 5). Latin letters and digits
 * only: a word in another script takes no typos.
 */
export function editsOf(word: string): string[] {
  if (!/^[a-z0-9]+$/.test(word)) return []
  const out = new Set<string>()
  for (let i = 0; i <= word.length; i++) {
    const [left, right] = [word.slice(0, i), word.slice(i)]
    if (right !== '') out.add(left + right.slice(1))
    if (right.length > 1) out.add(left + right.charAt(1) + right.charAt(0) + right.slice(2))
    for (const c of EDIT_LETTERS) {
      if (right !== '') out.add(left + c + right.slice(1))
      out.add(left + c + right)
    }
  }
  out.delete(word)
  return [...out]
}

/** A typed word shorter than this is never read as a typo. */
export const TYPO_MIN_LETTERS = 4

/**
 * How a name answers what was typed, best first (The rule, 4 and 5):
 * named exactly, named from it, the words in order, every word, then the
 * two kinds a list takes when it has room, a typo and a word inside
 * another.
 */
export const WordMatch = { Exactly: 0, NamedFrom: 1, InOrder: 2, EveryWord: 3, Typo: 4, Inside: 5 } as const
export type WordMatch = (typeof WordMatch)[keyof typeof WordMatch]

/** Whether a match is one a list takes only when it has room: a picker lists these under a label. */
export function isNearMatch(kind: WordMatch): boolean {
  return kind === WordMatch.Typo || kind === WordMatch.Inside
}

/** How `words` answer what was typed by the match alone: null when some typed word is held by none. */
export function wordMatchOf(words: readonly string[], typed: Typed): WordMatch | null {
  const t = typed.words
  if (t.length === 0) return null
  if (words.length === t.length && words.every((w, i) => w === t[i])) return WordMatch.Exactly
  if (startsWithWords(words, t)) return WordMatch.NamedFrom
  if (!matchesWords(words, typed)) return null
  return t.length > 1 && holdsRun(words, t) ? WordMatch.InOrder : WordMatch.EveryWord
}

/**
 * Items held in memory (a tag's name, a field's, a select's choices, the
 * palette's commands, the Graph's labels) ranked by the rule: the items
 * whose name matches, best first, each with how it matched, the list's own
 * order kept between equals. With fewer than `room` matches, a typed word
 * that starts no word of any name finds the list's words one edit from it,
 * and a typed word found inside a word of a name lists that name; those
 * come after. Nothing typed keeps every item, in its order.
 */
export function rankByWords<T>(items: readonly T[], query: string, nameOf: (item: T) => string, room = Infinity): Array<{ item: T; match: WordMatch | null }> {
  return rankByNames(items, query, (item) => [searchWords(nameOf(item))], room)
}

/**
 * `rankByWords` for items with several names, each given as its words,
 * cut as `searchWords` cuts them (an emoji's name in six languages, then
 * its keywords): an item takes the first of its names that matches, and
 * ranks by that name's place, then by how it matched, then by the list's
 * order. One name is `rankByWords`. The words are given cut, so a list
 * asked at every key cuts them once.
 */
export function rankByNames<T>(items: readonly T[], query: string, namesOf: (item: T) => ReadonlyArray<readonly string[]>, room = Infinity): Array<{ item: T; match: WordMatch | null }> {
  const typed = typedWords(query)
  if (typed.words.length === 0) return items.map((item) => ({ item, match: null }))
  const found: Array<{ item: T; i: number; name: number; match: WordMatch }> = []
  const rest: Array<{ item: T; i: number; names: ReadonlyArray<readonly string[]> }> = []
  items.forEach((item, i) => {
    const names = namesOf(item)
    for (let name = 0; name < names.length; name++) {
      const match = wordMatchOf(present(names[name]), typed)
      if (match !== null) {
        found.push({ item, i, name, match })
        return
      }
    }
    rest.push({ item, i, names })
  })
  if (found.length < room && rest.length > 0) {
    const dictionary = new Set<string>()
    items.forEach((item) => {
      for (const words of namesOf(item)) for (const w of words) dictionary.add(w)
    })
    const held = (t: string, k: number) => [...dictionary].some((w) => wordMatches(w, t, typed.variants[k]))
    // What each typed word may have meant: itself where some word holds it,
    // else, long enough, its neighbours among the list's words.
    const meant = typed.words.map((t, k) => (held(t, k) ? [t] : t.length >= TYPO_MIN_LETTERS ? editsOf(t).filter((e) => dictionary.has(e)) : []))
    const typo = meant.every((m) => m.length > 0) && meant.some((m, k) => m[0] !== typed.words[k])
    for (const n of rest) {
      // The near kinds ask an item's words whole, as one name, ranked after
      // every matched name.
      const words = n.names.length === 1 ? present(n.names[0]) : n.names.flat()
      const name = n.names.length
      if (typo && meant.every((m) => m.some((t) => words.some((w) => w.startsWith(t))))) {
        found.push({ item: n.item, i: n.i, name, match: WordMatch.Typo })
      } else if (typed.words.every((t, k) => words.some((w) => wordMatches(w, t, typed.variants[k]) || (t.length >= 3 && w.includes(t))))) {
        found.push({ item: n.item, i: n.i, name, match: WordMatch.Inside })
      }
    }
  }
  const near = (m: WordMatch) => (isNearMatch(m) ? 1 : 0)
  return found
    .sort((a, b) => near(a.match) - near(b.match) || a.name - b.name || a.match - b.match || a.i - b.i)
    .map(({ item, match }) => ({ item, match }))
}

/** The runs a typed word holds inside `w` when no word starts with it. */
function insideMarks(text: string, w: WordAt, wanted: readonly string[], startsSome: ReadonlySet<string>): Array<[number, number]> {
  const marks: Array<[number, number]> = []
  for (const t of wanted) {
    if (startsSome.has(t) || t.length < 3) continue
    const at = w.word.indexOf(t)
    if (at > 0) marks.push(insideRange(text, w, at, t.length))
  }
  return marks
}

/** The runs where the typed words stand in order, whole, the last as a prefix. */
function typedRuns(text: string, words: readonly WordAt[], typed: readonly string[]): Array<[number, number]> {
  const out: Array<[number, number]> = []
  if (typed.length > 1) {
    for (let i = 0; i + typed.length <= words.length; i++) {
      const run = words.slice(i, i + typed.length)
      if (!run.every((w, k) => (k === typed.length - 1 ? w.word.startsWith(present(typed[k])) : w.word === typed[k]))) continue
      out.push([present(run[0]).start, prefixEnd(text, present(run.at(-1)), present(typed.at(-1)))])
      i += typed.length - 1
    }
  }
  return out
}

/**
 * Where `text` shows what was typed (The rule; Cmd+F's marks): the typed
 * words in order, whole, as one run; then in each other word, as much of it
 * as a typed word starts, the whole of it for one of its other forms or
 * for a typo's neighbour (`near`), and the run a typed word holds inside a
 * word when it starts none. Short words (under three letters) count only
 * inside the run, unless the query has none longer. [start, end) offsets
 * in `text`, in order.
 */
export function matchRanges(text: string, query: string, near: readonly string[] = []): Array<[number, number]> {
  const typed = searchWords(query)
  if (typed.length === 0) return []
  const words = wordsAt(text)
  const out = typedRuns(text, words, typed)
  const long = typed.filter((t) => t.length >= 3)
  const wanted = long.length > 0 ? long : typed
  const variants = new Map(wanted.map((t) => [t, wordVariants(t)]))
  const inRun = (w: WordAt) => out.some(([a, b]) => w.start >= a && w.start < b)
  const startsSome = new Set(wanted.filter((t) => words.some((w) => w.word.startsWith(t) || present(variants.get(t)).includes(w.word))))
  const marks: Array<[number, number]> = []
  for (const w of words) {
    if (inRun(w)) continue
    const prefix = wanted.filter((t) => w.word.startsWith(t)).sort((a, b) => b.length - a.length)[0]
    if (prefix !== undefined) { marks.push([w.start, prefixEnd(text, w, prefix)]); continue }
    if (wanted.some((t) => present(variants.get(t)).includes(w.word)) || near.includes(w.word)) { marks.push([w.start, w.end]); continue }
    marks.push(...insideMarks(text, w, wanted, startsSome))
  }
  return [...out, ...marks].sort((a, b) => a[0] - b[0])
}

/** The end in `text` of `prefix`'s letters at the start of `w`, whose letters may fold to fewer. */
function prefixEnd(text: string, w: WordAt, prefix: string): number {
  let end = w.start
  let folded = 0
  for (const ch of text.slice(w.start, w.end)) {
    if (folded >= prefix.length) break
    folded += foldWord(ch).length
    end += ch.length
  }
  // The marks after the last letter belong to it.
  while (end < w.end && /\p{M}/u.test(present(text[end]))) end++
  return end
}

/** The [start, end) in `text` of `length` folded letters from folded offset `at` inside `w`. */
function insideRange(text: string, w: WordAt, at: number, length: number): [number, number] {
  let start = -1
  let folded = 0
  let pos = w.start
  for (const ch of text.slice(w.start, w.end)) {
    if (start === -1 && folded >= at) start = pos
    if (start !== -1 && folded >= at + length) break
    folded += foldWord(ch).length
    pos += ch.length
  }
  return [start === -1 ? w.start : start, pos]
}
