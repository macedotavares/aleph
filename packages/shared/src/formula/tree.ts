// Walks of a formula's parse: the first node a pick names, and the reads of
// the nodes above THIS a parse holds with a count or a tag written in it
// (#1576), which a computed column reads for its whole batch at once.

import type { FormulaAncestorBy, FormulaNode } from '../types/formula.js'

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
