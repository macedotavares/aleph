// Tana's full JSON export ("Tana JSON"), read for the two things the 2.1
// format leaves out: when each node was made, and what each search looks for.
//
// Tana doesn't document this file. What is read of it is what its own system
// nodes name: a search's conditions stand in the node that holds its
// settings, beside the field called Search expression, and each operator (NOT,
// LT, LINKS TO) is a node with that name. A shape this doesn't know gives
// no conditions, and the import says which searches came without them.

import { isObject } from './format.js'
import { decodeEntities } from './names.js'

/** One line of a search's conditions, as its query builder shows it. */
export interface TanaCondition {
  id: string
  /** Its words: a keyword or a text typed, or the name of what it names. */
  name: string
  /** The date it holds, when that is all it is. */
  date: string | null
  /** Whether it was typed here; otherwise it names a node. */
  typed: boolean
  /** What stands in an operator or a field; null for a line that is neither. */
  values: TanaCondition[] | null
}

export interface TanaFull {
  /** When each node was made, in ms, by Tana's id. */
  dates: Map<string, number>
  /** Each search's conditions, by its id. */
  searches: Map<string, TanaCondition[]>
}

interface Doc {
  id: string
  children: string[]
  props: Record<string, unknown>
}

const EXPRESSION_ID = 'SYS_A15'
const EXPRESSION_NAME = /^search expression$/iu
/** Deeper than any query a person writes: a file that loops ends here. */
const MOST_DEEP = 12

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

function readDocs(name: string, text: string): Map<string, Doc> {
  let json: unknown
  try {
    json = JSON.parse(text.replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error(`${name} isn't a JSON file.`)
  }
  if (!isObject(json) || !Array.isArray(json['docs'])) throw new Error(`${name} isn't Tana's full JSON export (Tana JSON).`)
  const docs = new Map<string, Doc>()
  for (const doc of json['docs'] as unknown[]) {
    if (!isObject(doc) || typeof doc['id'] !== 'string' || !isObject(doc['props'])) continue
    const children = Array.isArray(doc['children']) ? doc['children'].filter((c): c is string => typeof c === 'string') : []
    docs.set(doc['id'], { id: doc['id'], children, props: doc['props'] })
  }
  return docs
}

const DATE_SPAN = /<span[^>]*data-inlineref-date="([^"]*)"[^>]*>(?:<\/span>)?/iu

/** The date a name's markup holds: the day alone, or the JSON Tana keeps a date in. */
function dateIn(markup: string): string | null {
  const held = DATE_SPAN.exec(markup)?.[1]
  if (held === undefined) return null
  const text = decodeEntities(held)
  return /"dateTimeString"\s*:\s*"([^"]+)"/u.exec(text)?.[1] ?? (text.startsWith('{') ? null : text)
}

const wordsIn = (markup: string): string =>
  decodeEntities(markup.replace(/<[^>]*>/gu, ''))
    .replace(/\s+/gu, ' ')
    .trim()

class FullReader {
  constructor(private readonly docs: ReadonlyMap<string, Doc>) {}

  /** A search's conditions, or null where the file shows none. */
  conditions(search: Doc): TanaCondition[] | null {
    const settings = this.docs.get(textOf(search.props['_metaNodeId']))
    for (const id of settings?.children ?? []) {
      const entry = this.docs.get(id)
      const [key, ...lines] = entry?.children ?? []
      if (key === undefined || !(key === EXPRESSION_ID || EXPRESSION_NAME.test(wordsIn(this.nameOf(key))))) continue
      return lines.flatMap((line) => this.lines(line, id, 0))
    }
    return null
  }

  private nameOf(id: string): string {
    return textOf(this.docs.get(id)?.props['name'])
  }

  private lines(id: string, holder: string, depth: number): TanaCondition[] {
    if (depth > MOST_DEEP) return []
    const doc = this.docs.get(id)
    const markup = this.nameOf(id)
    const name = wordsIn(markup)
    if (doc?.props['_docType'] === 'tuple') {
      const [key, ...values] = doc.children
      if (key === undefined) return []
      return [{ id: key, name: wordsIn(this.nameOf(key)), date: null, typed: false, values: values.flatMap((v) => this.lines(v, id, depth + 1)) }]
    }
    const typed = doc !== undefined && textOf(doc.props['_ownerId']) === holder
    const date = dateIn(markup)
    if (typed && name === '' && date === null) return doc.children.flatMap((c) => this.lines(c, id, depth + 1))
    return [{ id, name, date: name === '' || date === name ? date : null, typed, values: null }]
  }
}

/** What Tana's full JSON export says that its 2.1 format doesn't. */
export function readTanaFull(name: string, text: string): TanaFull {
  const docs = readDocs(name, text)
  const reader = new FullReader(docs)
  const full: TanaFull = { dates: new Map(), searches: new Map() }
  for (const doc of docs.values()) {
    const at = doc.props['created']
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) full.dates.set(doc.id, at)
    if (doc.props['_docType'] !== 'search') continue
    const conditions = reader.conditions(doc)
    if (conditions !== null) full.searches.set(doc.id, conditions)
  }
  return full
}
