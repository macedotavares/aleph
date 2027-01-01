// A query without the groups it can do without. Aleph's Search panel shows
// one list of clauses, all of them or any: a group inside it runs, but the
// panel doesn't show it, and drops it at the next change made there.

import type { FilterNode } from '@aleph/shared'

export type QueryGroup = Extract<FilterNode, { kind: 'all' | 'any' }>
type GroupKind = QueryGroup['kind']

const isGroup = (node: FilterNode): node is QueryGroup => node.kind === 'all' || node.kind === 'any'

const other = (kind: GroupKind): GroupKind => (kind === 'all' ? 'any' : 'all')

/** The same question with every Not on a clause of its own. */
function pushed(node: FilterNode, not: boolean): FilterNode {
  if (node.kind === 'not') return pushed(node.child, !not)
  if (isGroup(node)) return { kind: not ? other(node.kind) : node.kind, children: node.children.map((c) => pushed(c, not)) }
  return not ? { kind: 'not', child: node } : node
}

/** Two clauses of an Any that one clause asks: two tags, or two values of one property. */
function joined(a: FilterNode, b: FilterNode): FilterNode | null {
  if (a.kind === 'tag' && b.kind === 'tag' && a.op === 'has-any' && b.op === 'has-any') {
    return { ...a, tags: [...new Set([...(a.tags ?? []), ...(b.tags ?? [])])] }
  }
  if (a.kind !== 'property' || b.kind !== 'property' || a.key !== b.key || a.op !== b.op) return null
  // "Is false" takes a row with no value too, which no list of values does.
  const lists = a.op === 'has-any' || (a.op === 'eq' && a.values.every((v) => v.type !== 'boolean'))
  return lists ? { ...a, values: [...a.values, ...b.values] } : null
}

function gathered(node: FilterNode): FilterNode {
  if (!isGroup(node)) return node
  const out: FilterNode[] = []
  for (const child of node.children.map(gathered)) {
    for (const part of child.kind === node.kind ? child.children : [child]) {
      const at = node.kind === 'any' ? out.findIndex((o) => joined(o, part) !== null) : -1
      const held = out[at]
      if (held === undefined) out.push(part)
      else out[at] = joined(held, part) ?? held
    }
  }
  const [only] = out
  return out.length === 1 && only !== undefined ? only : { kind: node.kind, children: out }
}

/** `node` as one list of clauses, all of them or any, with a group inside only where nothing else asks the same. */
export function flattened(node: FilterNode): QueryGroup {
  const flat = gathered(pushed(node, false))
  return isGroup(flat) ? flat : { kind: 'all', children: [flat] }
}

/** Whether a query holds a group the Search panel doesn't show. */
export const holdsInnerGroup = (node: QueryGroup): boolean => node.children.some(isGroup)
