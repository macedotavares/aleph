// The inboxes, as the sharing service holds them for the open workspace
// (docs/plans/network-1-people.md, step 1a.3): this person's own, read
// (`inbox-reader.ts`), the invitations they leave in other people's
// (`inbox-sender.ts`), the deletes owed to both (`inbox-owed.ts`), what a block
// held back (`inbox-held.ts`), what the person's computers pass each other
// (`inbox-notes.ts`), and the nodes on their way here after a yes
// (`arrival.ts`). This file makes them and tells each what the service hears: a start, a wake, a line that came up,
// a node that landed or went.
//
// An inbox is on an instance, so none of this needs a line to a relay. A relay
// is reached when this person accepts a node, and from then on for that node.
//
// A node this person accepted on another computer, whose room their log brought
// to this one, asks them nothing: its room is followed when the invitation is
// read, and at once when a relay says so over a line that is up. Anyone else's
// room that names the node's block is not followed. A node shared with them
// again after it ended for them is a share like any first one.
//
// An invitation for a node open here is deleted only once the node holds its
// stay on a line that is up, judged on the whole log (`LiveNode.settled`).
// Until then it is neither deleted, shown nor followed, so a node that comes
// back from a removal and a new share leaves the new share's request in place.

import type { NetworkAnswer, PublicKeyHex, RelayServerMessage } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { Arrivals, takeInvited, type ArrivalHost } from './arrival.js'
import { InboxHeld } from './inbox-held.js'
import { InboxNotes } from './inbox-notes.js'
import { InboxDeletes } from './inbox-owed.js'
import { InboxReader, againstHeld, type HeldRoom, type Invited } from './inbox-reader.js'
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
  /** The person's other computers, approved and not removed, as the service knows them now. */
  devices: () => readonly PublicKeyHex[]
  home: () => string
  held: () => boolean
  /** Keeps the instance another computer of this person's named as theirs here too. */
  hold: (domain: string) => void
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  nodes: () => ReadonlyMap<string, LiveNode>
  joins: () => Joins
  /** The room the index holds the shared node `node` in, live here or not, and its owner where its manifest names one; null with none. */
  roomOf: (node: string) => HeldRoom | null
  /** `node` leaves this computer with its files, for an accept whose rows couldn't be made (`arrival.ts`). */
  discard: (node: LiveNode) => Promise<void>
  /** The node's name as plain text. */
  title: (node: LiveNode) => string
  reached: (relay: string) => Promise<boolean>
  /** Why the relay didn't welcome this computer. */
  whyAway: ArrivalHost['whyAway']
  online: (relay: string) => boolean
  unused: (relay: string) => void
  changed: () => void
  note: (what: string, code: string) => void
}

export class Inbox {
  readonly reader: InboxReader
  readonly sender: InboxSender
  private readonly deletes: InboxDeletes
  /** Who waits for a node on its way here, by an invitation or by its link (`link-arrive.ts`). */
  readonly arrivals = new Arrivals()

  constructor(private readonly host: InboxHost) {
    const { actor, people, dir, folder, devices, home, held, hold, fetch, clock, wait, note } = host
    this.deletes = new InboxDeletes({ dir, actor, fetch, clock, note })
    this.reader = new InboxReader({
      actor,
      people,
      deletes: this.deletes,
      heldBack: new InboxHeld({ dir, you: actor.person, folder, note }),
      notes: new InboxNotes({ actor, folder, devices, home, held, clock, note }),
      devices,
      home,
      held,
      hold,
      fetch,
      clock,
      wait,
      holds: (room) => {
        const node = this.nodeOf(room)
        // A node the index marks ended answers no invitation: one that came after the ending waits for the person's word (backlog #2390).
        if (node === null || this.host.roomOf(node.id)?.ended === true) return null
        // Answered only where this computer holds the node's stay on a line that is up, its log whole: a node that was
        // away through a removal and a new share would otherwise delete the new share's request (docs/plans/accepted-stay.md, R6).
        return node.state.stage === 'open' && node.settled ? 'open' : 'coming'
      },
      roomOf: (node) => this.roomAway(node),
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
    void this.reader.wake()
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

  /** The room the index holds the shared node `node` in while the node isn't live here; null otherwise. */
  private roomAway(node: string): HeldRoom | null {
    return this.host.nodes().has(node) ? null : this.host.roomOf(node)
  }

  /**
   * A relay says this person was named in a room. A node's own room that the index holds, accepted on another computer
   * of theirs, is followed at once, held to the owner the relay names (`Joins.find`). A room someone else opened for
   * that node's block brings nothing in (`againstHeld`). Any other room brings nothing in either: it is a reason to
   * read their inbox now, where the invitation is.
   */
  granted({ room, node, owner }: Extract<RelayServerMessage, { type: 'granted' }>, relay: string): void {
    const { host } = this
    const against = againstHeld(this.roomAway(node), room, owner)
    if (against === null) this.reader.granted(room)
    else if (against === 'forged') host.note('inbox', 'bad-owner')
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
        whyAway: host.whyAway,
        online: host.online,
        unused: host.unused,
        nodeOf: (room) => this.nodeOf(room),
        discard: host.discard,
      },
      invited,
    )
  }
}
