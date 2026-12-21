// Walks of a formula's parse: the first node a pick names, the reads of the
// nodes above THIS a parse holds with a count or a tag written in it (#1576),
// which a computed column reads for its whole batch at once, and the lists it
// reads from the graph with THIS (FX6, D22), which a computed column's rows
// read when asked and keep nowhere. And the first read a tag's text formula
// refuses (backlog #31), which reads its own row alone.

import type { FormulaAncestorBy, FormulaNode, FormulaSource, FormulaWord } from '../types/formula.js'

/** The first node of a tree that `pick` names, in reading order; undefined when none does. */
export function firstNodeOf<T>(node: FormulaNode, pick: (node: FormulaNode) => T | undefined): T | undefined {
  const own = pick(node)
  if (own !== undefined) return own
  switch (node.kind) {
    case 'call':
    case 'ancestor':
      for (const arg of node.args) {
        const found = firstNodeOf(arg, pick)
        if (found !== undefined) return found
      }
      return undefined
    case 'unary':
    case 'percent':
      return firstNodeOf(node.arg, pick)
    case 'binary':
      return firstNodeOf(node.left, pick) ?? firstNodeOf(node.right, pick)
    case 'field':
    case 'field-name':
      return firstNodeOf(node.of, pick)
    case 'let':
      for (const part of [...node.values, node.body]) {
        const found = firstNodeOf(part, pick)
        if (found !== undefined) return found
      }
      return undefined
    default:
      return undefined
  }
}

/**
 * The nodes above THIS that `body` reads with what is written in it: PARENT and SIBLINGS,
 * ANCESTOR with a whole count of 1 or more, ANCESTOR with a link (a tag's, or
 * a node read as a count, which the read then says is no tag). Each once; an
 * ANCESTOR whose count is worked out is left to the evaluation.
 */
export function ancestorReadsOf(body: FormulaNode): FormulaAncestorBy[] {
  const found = new Map<string, FormulaAncestorBy>()
  firstNodeOf(body, (node) => {
    const by = writtenBy(node)
    if (by !== null) found.set('tag' in by ? `#${by.tag}` : String(by.levels), by)
    return undefined
  })
  return [...found.values()]
}

function writtenBy(node: FormulaNode): FormulaAncestorBy | null {
  // SIBLINGS finds the parent as PARENT does (FX6, D9).
  if (node.kind === 'word' && (node.word === 'PARENT' || node.word === 'SIBLINGS')) return { levels: 1 }
  if (node.kind !== 'ancestor' || node.args.length !== 1) return null
  const arg = node.args[0]
  if (arg?.kind === 'link') return { tag: arg.link.id }
  return arg?.kind === 'number' && Number.isInteger(arg.value) && arg.value >= 1 ? { levels: arg.value } : null
}

/** The functions that read a list from the graph, each by the kind of its source. */
const GRAPH_FUNCTIONS: ReadonlyMap<string, FormulaSource['kind']> = new Map([
  ['REFS', 'refs'],
  ['LINKS', 'links'],
  ['PLACES', 'places'],
  ['DESCENDANTS', 'descendants'],
])

/** The names LET binds where a walk stands, each with whether it stands for THIS. */
type Names = ReadonlyMap<string, boolean>

const NO_NAMES: Names = new Map()

/** Whether a node names THIS: the word, or a name LET binds to it. */
function namesThis(node: FormulaNode | undefined, names: Names): boolean {
  if (node?.kind === 'local') return names.get(node.name.toUpperCase()) === true
  return node?.kind === 'word' && node.word === 'THIS'
}

/**
 * The kinds of list `body` reads from the graph with THIS (FX6, D22):
 * `REFS(THIS)`, `REFS(THIS; [Field])`, `LINKS(THIS)`, `PLACES(THIS)` and
 * `DESCENDANTS(THIS)`, THIS written or a name LET binds to it. Each once. A
 * property's formula that reads one reads it when a row is worked out and
 * keeps none, and a change set stales its rows by these kinds.
 */
export function graphReadsOf(body: FormulaNode): Array<FormulaSource['kind']> {
  const found = new Set<FormulaSource['kind']>()
  graphReads(body, NO_NAMES, found)
  return [...found]
}

function graphReads(node: FormulaNode, names: Names, found: Set<FormulaSource['kind']>): void {
  const each = (parts: readonly FormulaNode[]): void => {
    for (const part of parts) graphReads(part, names, found)
  }
  switch (node.kind) {
    case 'call': {
      const kind = GRAPH_FUNCTIONS.get(node.name.toUpperCase())
      if (kind !== undefined && namesThis(node.args[0], names)) found.add(kind)
      each(node.args)
      return
    }
    case 'ancestor':
      each(node.args)
      return
    case 'unary':
    case 'percent':
      graphReads(node.arg, names, found)
      return
    case 'binary':
      each([node.left, node.right])
      return
    case 'field':
    case 'field-name':
      graphReads(node.of, names, found)
      return
    case 'let': {
      // Each name stands for its value from the next pair on, as the evaluation binds it.
      let scope = names
      node.names.forEach((name, i) => {
        const value = node.values[i]
        if (value === undefined) return
        graphReads(value, scope, found)
        scope = new Map(scope).set(name.toUpperCase(), namesThis(value, scope))
      })
      graphReads(node.body, scope, found)
      return
    }
    default:
  }
}

/**
 * A read a tag's text formula refuses (backlog #31, docs/plans/built-text.md
 * D2), for its words (`formulaErrorWords`, reason `title`): a word that names
 * another node or a list, a function that reads the graph or the clock, a link
 * to another node, another node's property, or a property set by something
 * (`by`, as its Set by names it), which the world finds as it reads one.
 */
export type TitleRead =
  | { readonly kind: 'word'; readonly word: Exclude<FormulaWord, 'THIS'> }
  | { readonly kind: 'function'; readonly name: string }
  | { readonly kind: 'link' }
  | { readonly kind: 'property' }
  | { readonly kind: 'set-by'; readonly by: string }

/** The functions a text formula refuses: they read the graph, a node's day or the clock. */
const BEYOND_ROW: ReadonlySet<string> = new Set(['REFS', 'LINKS', 'PLACES', 'DESCENDANTS', 'DAYOF', 'TODAY'])

/**
 * The first read in `body`, in reading order, that goes beyond the row a
 * tag's text formula builds; null when it reads the row alone: THIS (its
 * typed text), THIS's own properties (`[@Field]`, `THIS[Field]`, or through a
 * name LET binds to THIS) and plain values. Refused: PARENT, CHILDREN, ABOVE,
 * SIBLINGS, ANCESTORS, ANCESTOR(…), REFS, LINKS, PLACES, DESCENDANTS, DAYOF,
 * TODAY, a link to a node, and a property of anything but THIS. A property
 * set by a formula or a system variable is the world's to refuse, as it
 * reads one: the parse doesn't say which a property is.
 */
export function titleReadProblem(body: FormulaNode): TitleRead | null {
  return titleRead(body, NO_NAMES)
}

/** The first refused read of each part, in order. */
function firstTitleRead(parts: readonly FormulaNode[], names: Names): TitleRead | null {
  for (const part of parts) {
    const found = titleRead(part, names)
    if (found !== null) return found
  }
  return null
}

function titleRead(node: FormulaNode, names: Names): TitleRead | null {
  switch (node.kind) {
    case 'link':
      return { kind: 'link' }
    case 'word':
      return node.word === 'THIS' ? null : { kind: 'word', word: node.word }
    case 'ancestor':
      return { kind: 'function', name: 'ANCESTOR' }
    case 'call': {
      const name = node.name.toUpperCase()
      return BEYOND_ROW.has(name) ? { kind: 'function', name } : firstTitleRead(node.args, names)
    }
    case 'unary':
    case 'percent':
      return titleRead(node.arg, names)
    case 'binary':
      return firstTitleRead([node.left, node.right], names)
    case 'field':
      // A property of THIS is the row's own; of anything else, another node's, once what names it reads nothing refused.
      return titleRead(node.of, names) ?? (namesThis(node.of, names) ? null : { kind: 'property' })
    case 'field-name':
      return titleRead(node.of, names)
    case 'let': {
      let scope = names
      for (const [i, name] of node.names.entries()) {
        const value = node.values[i]
        if (value === undefined) continue
        const found = titleRead(value, scope)
        if (found !== null) return found
        scope = new Map(scope).set(name.toUpperCase(), namesThis(value, scope))
      }
      return titleRead(node.body, scope)
    }
    default:
      return null
  }
}
