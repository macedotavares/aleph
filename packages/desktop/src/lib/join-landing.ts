// Which of the nodes now here a request to join brought
// (docs/plans/shared-node.md, D34). The sharing service says that something
// changed and no more, so each read of the requests and the nodes is held
// against the last: a request that left the list, with a node of someone
// else's that wasn't here before, is a node that landed.

import type { SharedJoin, SharedNodeDetails } from '@aleph/shared'

/**
 * A reader of the lists, fed each read in turn, answering the nodes to say
 * have landed. `asked` holds the rooms this window asked to join; `focused`
 * picks the one window that speaks for a request made before it opened, such
 * as before a restart.
 */
export function joinLanding(asked: Set<string>, focused: () => boolean) {
  /** The rooms waiting at the last read; null before the first. */
  let waiting: Set<string> | null = null
  let earlier = new Set<string>()
  const known = new Set<string>()

  return (joins: readonly SharedJoin[], nodes: readonly SharedNodeDetails[]): SharedNodeDetails[] => {
    const rooms = new Set(joins.map((join) => join.room))
    if (waiting === null) {
      earlier = rooms
      waiting = rooms
      for (const node of nodes) known.add(node.node)
      return []
    }
    // A request of this window's own counts as waiting from the moment it is sent: the answer can beat the next read.
    const left = [...new Set([...waiting, ...asked])].filter((room) => !rooms.has(room))
    const fresh = nodes.filter((node) => node.owner !== node.you && !known.has(node.node))
    waiting = rooms
    for (const node of nodes) if (node.owner === node.you) known.add(node.node)
    // A node can be listed a moment before its request leaves, so with requests still waiting it stays fresh.
    if (left.length === 0 && joins.length > 0) return []
    const mine = left.some((room) => asked.has(room)) || (left.some((room) => earlier.has(room)) && focused())
    for (const node of fresh) known.add(node.node)
    if (fresh.length > 0) for (const room of left) asked.delete(room)
    return mine ? fresh : []
  }
}
