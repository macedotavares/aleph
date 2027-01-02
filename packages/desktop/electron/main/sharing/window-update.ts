// A window's edit of a shared node's document, taken into this computer's copy of it and sent on (D7, D29).

import type { LiveNode } from './node.js'
import { pump } from './node-send.js'
import { peersIn } from './shared-document.js'

/**
 * Takes `bytes` from window `windowId`. The update must hold the operations of Loro peers that are this computer's own
 * or new: a peer another device's record named is refused, since a record carries one device's operations.
 */
export function takeUpdate(node: LiveNode, windowId: number, bytes: Uint8Array): Promise<void> {
  return node.enqueue(() => {
    const { state, document } = node
    const peers = peersIn(bytes)
    const device = node.host.actor.device
    if (state.role !== 'edit' || peers === null || peers.some((peer) => (state.peers[peer] ?? device) !== device)) {
      node.host.note('update', 'refused')
      return
    }
    const fresh = peers.filter((peer) => state.own[peer] === undefined)
    for (const peer of fresh) node.own(peer)
    // A new peer is named in the state before its operations are kept: a stop between the two leaves nothing unsent.
    if (fresh.length > 0) node.save()
    const ids = document.take(bytes)
    document.save()
    // A window writes a row's record and its text, never a list: the index's lists are the take's (`translate.ts`).
    document.structureTaken()
    node.projection.mark(ids)
    node.show(bytes, windowId)
    node.unsent.note(peers, document.counters(), state.own)
    pump(node)
  })
}
