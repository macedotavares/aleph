// How a shared node's sharing ends, in part or whole (docs/plans/shared-node.md, SN4 step 3; docs/plans/network.md,
// rules 18 to 20): what the Share window asks of the service to take someone out of a node. Only the computer that
// holds the node's key can, since its key signs the removal (D23).

import type { NetworkAnswer, NetworkFailure, PublicKeyHex } from '@aleph/shared'
import { membersNow, type EndingAction } from './network.js'
import type { LiveNode } from './node.js'
import { removeMembers } from './removal.js'

/** What the endings need of the service that holds the nodes. */
export interface EndingsHost {
  nodes: () => ReadonlyMap<string, LiveNode>
}

const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

const inNode = (node: LiveNode, person: PublicKeyHex): boolean => membersNow(node).some((member) => member.person === person)

export class Endings {
  constructor(private readonly host: EndingsHost) {}

  /** One thing a window asks, run after the network's other changes (`Network.act`). */
  act(action: EndingAction): Promise<NetworkAnswer> {
    return this.remove(action)
  }

  /** Takes `person` out of the node: they keep what they hold, and nothing written after reaches them. */
  private async remove({ node: id, person }: Extract<EndingAction, { do: 'remove' }>): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null || person === node.state.owner) return refused('not-owner')
    const done = await node.run(() => (inNode(node, person) ? removeMembers(node, [person]) : Promise.resolve(null)))
    if (done === null) return refused('not-found')
    return done ? { ok: true, node: id } : refused('failed')
  }
}
