// A node on its way to this computer after its person accepted the invitation
// that named it (docs/formats/shared-node.md, Opening one; `inbox-reader.ts`).
//
// Nothing of a node is fetched before the yes. Accepting reaches the relay the
// invitation names, follows the room as a member does (`Joins.find`), and waits
// for two things in turn. First the room's first document, which makes the
// node live on this computer and is held to the invitation: the same block,
// shared by the sender. From there the node is this person's, and a stop of
// Aleph loses nothing: its files are in app data, and the next start lands it.
// Then its rows, which arrive with its checkpoint and are made in the index
// (`landJoin`).
//
// The window that asked is answered with the node once its rows are made, so
// it can open it. A relay that can't be reached, or drops its line before the
// room's first document, leaves the invitation where it was, to be accepted
// again. A relay that refuses the room, or names another node or another
// owner, answers that the node is no longer here, and the person can decline
// what is left of it. A node whose rows can't be made here, as where a row of
// the person's own has its id, answers that it failed and leaves this
// computer, so its invitation waits again. A node of many rows may take longer
// than the window waits: it is answered with no node, and the node shows in
// Network when it has landed.

import type { NetworkAnswer, PublicKeyHex, RelayApart } from '@aleph/shared'
import type { Invited } from './inbox-reader.js'
import type { Joins } from './join.js'
import type { LiveNode } from './node.js'
import type { Wait } from './relay-client.js'

/** How long the room's first document may take once the relay's line is up. A line that drops ends the wait at once. */
const OPEN_MS = 30_000
/** How long the window that accepted waits for the node's rows before it is answered without them. */
export const LAND_MS = 60_000

/** Who waits for something to happen to a room's node, and the rooms an invitation named that gave none. */
export class Arrivals {
  private readonly waiting = new Map<PublicKeyHex, Set<() => void>>()
  private readonly refusals = new Set<PublicKeyHex>()

  /** Something happened to the node of `room`, or to every node when none is named: whoever waits looks again. */
  moved(room?: PublicKeyHex): void {
    const looks = room === undefined ? [...this.waiting.values()].flatMap((held) => [...held]) : [...(this.waiting.get(room) ?? [])]
    for (const look of looks) look()
  }

  /** The room an invitation named gave no node (`Joins.refuse`). */
  refused(room: PublicKeyHex): void {
    this.refusals.add(room)
    this.moved(room)
  }

  /** Whether `room` was refused since the last ask, which forgets it. */
  wasRefused(room: PublicKeyHex): boolean {
    return this.refusals.delete(room)
  }

  /** What `look` answers once it answers something, asked now and at each move of `room`'s node; null after `ms`. */
  until<T>(room: PublicKeyHex, wait: Wait, ms: number, look: () => T | null): Promise<T | null> {
    const first = look()
    if (first !== null) return Promise.resolve(first)
    return new Promise((resolve) => {
      const waiting = this.waiting.get(room) ?? new Set<() => void>()
      this.waiting.set(room, waiting)
      const done = (answer: T | null): void => {
        waiting.delete(again)
        if (waiting.size === 0) this.waiting.delete(room)
        cancel()
        resolve(answer)
      }
      const again = (): void => {
        const answer = look()
        if (answer !== null) done(answer)
      }
      waiting.add(again)
      const cancel = wait(ms, () => {
        done(null)
      })
    })
  }
}

/** What accepting needs of the service that holds the nodes and the lines. */
export interface ArrivalHost {
  arrivals: Arrivals
  joins: Joins
  wait: Wait
  /** Whether the relay at `relay` welcomes this computer, within a few seconds. */
  reached: (relay: string) => Promise<boolean>
  /** Why the relay didn't welcome this computer. */
  whyAway: (relay: string) => RelayApart | 'unreachable'
  /** Whether the line to `relay` is up now. */
  online: (relay: string) => boolean
  /** The line to `relay` is stopped when nothing else uses it. */
  unused: (relay: string) => void
  /** The live node that follows `room`, or null. */
  nodeOf: (room: PublicKeyHex) => LiveNode | null
  /** `node` leaves this computer with its files, for one whose rows couldn't be made. */
  discard: (node: LiveNode) => Promise<void>
}

const refused = (reason: RelayApart | 'unreachable' | 'not-found' | 'failed'): NetworkAnswer => ({ ok: false, reason })

/** How the wait for a node's rows ended, or null while it goes on. */
export function landed(node: LiveNode): 'open' | 'failed' | null {
  if (node.state.stage === 'open') return 'open'
  return node.landRefused || node.closed ? 'failed' : null
}

/** The node `invited` names brought to this computer, for the person who accepted it. */
export async function takeInvited(host: ArrivalHost, invited: Invited): Promise<NetworkAnswer> {
  const { arrivals, joins, wait } = host
  const { room, relay, node: id, from } = invited
  let node = host.nodeOf(room)
  if (node === null) {
    if (!(await host.reached(relay))) {
      const reason = host.whyAway(relay)
      host.unused(relay)
      return refused(reason)
    }
    arrivals.wasRefused(room)
    joins.find(id, room, relay, from)
    const first = await arrivals.until(
      room,
      wait,
      OPEN_MS,
      () => host.nodeOf(room) ?? (arrivals.wasRefused(room) ? 'refused' : host.online(relay) ? null : 'away'),
    )
    if (first === null || first === 'away' || first === 'refused') {
      joins.forget(room)
      host.unused(relay)
      return refused(first === 'refused' ? 'not-found' : 'unreachable')
    }
    node = first
  }
  const live = node
  const how = await arrivals.until(room, wait, LAND_MS, () => landed(live))
  if (how === 'failed') {
    // Kept, it would count as on its way, and the invitation would show nowhere.
    await host.discard(live)
    return refused('failed')
  }
  return how === 'open' ? { ok: true, node: id } : { ok: true }
}
