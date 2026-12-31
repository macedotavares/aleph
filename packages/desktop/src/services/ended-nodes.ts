// What became of each node no longer shared with this person, as this window was
// told (backlog #2395; docs/plans/kept-copy.md): the copy they keep of it, or
// nothing. The navigation moves the places it remembers by it
// (`contexts/view-places.ts`), each tab, section and side pane alike.

import { windowSharedNodes } from './shared-nodes.js'

const copies = new Map<string, string | null>()
const listeners = new Set<(nodes: ReadonlySet<string>) => void>()
/** The nodes this window asked to leave, each until the answer says what became of it. */
const leaving = new Set<string>()

/**
 * The node `node` stopped being shared with this person, who keeps `copy` of it,
 * or nothing. It is remembered for the window's session, for the places that are
 * read again later: a tab closed, a pane the last launch left.
 */
export function nodeBecame(node: string, copy: string | null): void {
  leaving.delete(node)
  copies.set(node, copy)
  const nodes: ReadonlySet<string> = new Set([node])
  for (const listener of [...listeners]) listener(nodes)
}

/** This window asked to leave `node`; with `asked` false, the leave didn't happen. */
export function nodeLeaving(node: string, asked = true): void {
  if (asked) leaving.add(node)
  else leaving.delete(node)
}

/**
 * Whether what becomes of `node`, gone from the index, is still on its way to
 * this window, so its places wait: one it asked to leave, whose answer lands
 * after the node has left the shared nodes, or one shared with this person and
 * listed still, whose notice comes with the list that drops it. Their own node
 * ends for them with no word, so it waits for none.
 */
export function endingOnItsWay(node: string): boolean {
  if (leaving.has(node)) return true
  const details = windowSharedNodes().detailsOf(node)
  return details !== undefined && details.you !== details.owner
}

/** The copy kept of a node that ended: null where none was, undefined where the window heard of no ending. */
export function copyOfEnded(node: string): string | null | undefined {
  return copies.get(node)
}

/**
 * Hear each node whose places may have to move: one the window was told what
 * became of, and one that left the shared nodes with no word of it, as a node
 * left from another window does. Returns the way to stop.
 */
export function onEndedNodes(listener: (nodes: ReadonlySet<string>) => void): () => void {
  listeners.add(listener)
  const store = windowSharedNodes()
  let before = store.roles()
  const stop = store.subscribe(() => {
    const now = store.roles()
    const left = [...before.keys()].filter((node) => !now.has(node))
    before = now
    if (left.length > 0) listener(new Set(left))
  })
  return () => {
    listeners.delete(listener)
    stop()
  }
}
