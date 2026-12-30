// How a shared node's sharing ends, in part or whole (docs/plans/shared-node.md, SN4 step 3; docs/plans/network.md,
// rules 18 to 20): what the Share window asks of the service to take someone out of a node, and what this computer
// does when a node is no longer shared with its person.
//
// Only the computer that holds the node's key takes someone out, since its key signs the removal (D23).
//
// Someone taken out keeps the node where they opened it, as a copy that stays as it is (rule 19): its rows stay in
// the index and in its file, the index marks the node `ended`, every change to it is refused
// (`../services/shared-guard.ts`), and its document and keys leave this computer. A node that still waited for
// their answer was never in their workspace, and goes whole. The room stays in the index, so each start asks the
// relay once, and a node shared with them again goes live as one found in the files does (`manifest.ts`).

import type { NetworkAnswer, NetworkFailure, PublicKeyHex } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { markEnded } from './manifest.js'
import { membersNow, type EndingAction } from './network.js'
import { removeNodeFiles } from './node-store.js'
import type { LiveNode } from './node.js'
import { removeMembers } from './removal.js'

/** What the endings need of the service that holds the nodes. */
export interface EndingsHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  /** The open workspace's context, null when the node's workspace is no longer the open one. */
  ctx: () => Ctx | null
  /** Takes `node` out of the nodes the service holds, so nothing more reaches it. False when it was gone already. */
  release: (node: LiveNode) => boolean
  /** The line to `relay` is stopped when nothing else uses it. */
  unused: (relay: string) => void
  /** Tells the windows the index changed, and that what the service shows did. */
  changed: () => void
  note: (what: string, code: string) => void
}

const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

const inNode = (node: LiveNode, person: PublicKeyHex): boolean => membersNow(node).some((member) => member.person === person)

export class Endings {
  /** The nodes being taken off this computer now, so one that ended is handled once. */
  private readonly ending = new Set<string>()

  constructor(private readonly host: EndingsHost) {}

  /**
   * `node` is no longer shared with this person (`standing.ts`). Called on the node's own line, which the node's
   * stop waits for, so the work starts after this turn of it.
   */
  ended(node: LiveNode): void {
    if (this.ending.has(node.id)) return
    this.ending.add(node.id)
    void Promise.resolve()
      .then(() => this.keepCopy(node))
      .catch((error: unknown) => {
        this.host.note('ended', error instanceof Error ? error.name : 'failed')
      })
      .finally(() => this.ending.delete(node.id))
  }

  /**
   * The node taken off this computer, and its rows kept as a copy where this person had opened it: the last of what
   * they typed is written into the index first, then the index marks it, and the document and the keys go.
   */
  private async keepCopy(node: LiveNode): Promise<void> {
    const { host } = this
    if (!host.release(node)) return
    const kept = node.state.stage === 'open' && node.state.waiting !== true
    const ctx = host.ctx()
    await node.stop(kept && ctx !== null)
    if (kept && ctx !== null) markEnded(ctx.db, node.id)
    removeNodeFiles(node.dir)
    host.unused(node.state.relay)
    host.changed()
  }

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
