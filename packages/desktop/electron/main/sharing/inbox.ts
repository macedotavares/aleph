// The inboxes, as the sharing service holds them for the open workspace
// (docs/plans/network-1-people.md, step 1a.3): this person's own, read
// (`inbox-reader.ts`), the invitations they leave in other people's
// (`inbox-sender.ts`), the deletes owed to both (`inbox-owed.ts`), what a block
// held back (`inbox-held.ts`), and the nodes on their way here after a yes
// (`arrival.ts`). This file makes them and tells each what the service hears: a start, a wake, a line that came up,
// a node that landed or went.
//
// An inbox is on an instance, so none of this needs a line to a relay. A relay
// is reached when this person accepts a node, and from then on for that node.
//
// A node this person keeps a copy of, shared with them once more by its owner,
// asks them nothing: they said yes to it before, and the copy is where they
// put it. Anyone else's room that names the copy's block is not followed. Its
// room is followed again when the invitation is read, and at once when a relay
// says so over a line that is up, which is the one way it reaches someone with
// no handle before their next start.

import type { NetworkAnswer, PublicKeyHex, RelayServerMessage } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { Arrivals, takeInvited } from './arrival.js'
import { InboxHeld } from './inbox-held.js'
import { InboxDeletes } from './inbox-owed.js'
import { InboxReader, ownsCopy, type Copy, type Invited } from './inbox-reader.js'
import { InboxSender } from './inbox-sender.js'
import type { Joins } from './join.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import type { Wait } from './relay-client.js'

export interface InboxHost {
  actor: Actor
  people: People
  /** The identity's folder in app data, this person's instance, and whether they go by a handle there. */
  dir: string
  /** The open workspace's folder, null with none open. */
  folder: () => string | null
  home: () => string
  held: () => boolean
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  nodes: () => ReadonlyMap<string, LiveNode>
  joins: () => Joins
  /** Whether the index holds `node` as a shared node, live here or not. */
  kept: (node: string) => boolean
  /** The room the index holds the shared node `node` in, and its owner where its manifest names one; null with none. */
  copyOf: (node: string) => Copy | null
  /** The node's name as plain text. */
  title: (node: LiveNode) => string
  reached: (relay: string) => Promise<boolean>
  online: (relay: string) => boolean
  unused: (relay: string) => void
  changed: () => void
  note: (what: string, code: string) => void
}

export class Inbox {
  readonly reader: InboxReader
  readonly sender: InboxSender
  private readonly deletes: InboxDeletes
  private readonly arrivals = new Arrivals()

  constructor(private readonly host: InboxHost) {
    const { actor, people, dir, fetch, clock, wait, note } = host
    this.deletes = new InboxDeletes({ dir, actor, fetch, clock, note })
    this.reader = new InboxReader({
      actor,
      people,
      deletes: this.deletes,
      heldBack: new InboxHeld({ dir, you: actor.person, folder: host.folder, note }),
      home: host.home,
      held: host.held,
      fetch,
      clock,
      wait,
      holds: (room) => {
        const node = this.nodeOf(room)
        return node === null ? null : node.state.stage === 'open' ? 'open' : 'coming'
      },
      kept: (node) => host.kept(node) && !host.nodes().has(node),
      copyOf: host.copyOf,
      revive: (invited) => this.take(invited),
      changed: host.changed,
      note,
    })
    this.sender = new InboxSender({ actor, people, deletes: this.deletes, fetch, clock, wait, nodes: host.nodes, title: host.title, note })
  }

  private nodeOf(room: PublicKeyHex): LiveNode | null {
    for (const node of this.host.nodes().values()) if (node.room === room) return node
    return null
  }

  /** The workspace's nodes are live: the inbox is read, and what a stop of Aleph left owed is sent. */
  start(): void {
    this.reader.start()
    this.sender.wake()
    void this.deletes.send()
  }

  /** The computer woke, or a line to a relay came up: the network is likely back, so everything that waits for an instance is tried now. */
  wake(): void {
    void this.reader.read()
    this.sender.wake()
    void this.deletes.send()
  }

  stop(): void {
    this.reader.stop()
    this.sender.stop()
    this.arrivals.moved()
  }

  /** The inbox read once more, and every invitation and delete owed tried once: for a test. */
  async settled(): Promise<void> {
    await this.sender.idle()
    await this.reader.read()
    await this.deletes.send()
  }

  /** Something happened to the node of `room`, or to any node: it went live, landed, stopped, or a line dropped. */
  moved(room?: PublicKeyHex): void {
    this.arrivals.moved(room)
    // A node that is open here answers its invitation: the person accepted, on this computer or another of theirs.
    this.reader.settle()
  }

  /**
   * A relay says this person was named in a room. The room of a node they keep a copy of is followed at once when it
   * is the copy's own (`ownsCopy`), and its open is held to the owner the relay names (`Joins.find`): anyone else's
   * room that names the block brings nothing into the copy. Any other room brings nothing in either: it is a reason
   * to read their inbox now, where the invitation is.
   */
  granted({ room, node, owner }: Extract<RelayServerMessage, { type: 'granted' }>, relay: string): void {
    const { host } = this
    const copy = host.copyOf(node)
    if (copy === null || host.nodes().has(node)) this.reader.granted(room)
    else if (ownsCopy(copy, room, owner) !== true) host.note('inbox', 'bad-owner')
    else if (!host.people.of(owner).blocked) host.joins().find(node, room, relay, owner)
  }

  /** A room an invitation named gave no node. */
  refused(room: PublicKeyHex): void {
    this.arrivals.refused(room)
  }

  /** The node `invited` names brought to this computer, for the person who accepted it. */
  take(invited: Invited): Promise<NetworkAnswer> {
    const { host } = this
    return takeInvited(
      {
        arrivals: this.arrivals,
        joins: host.joins(),
        wait: host.wait,
        reached: host.reached,
        online: host.online,
        unused: host.unused,
        nodeOf: (room) => this.nodeOf(room),
      },
      invited,
    )
  }
}
