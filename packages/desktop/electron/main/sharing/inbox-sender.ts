// The invitations this person's Aleph leaves in other people's inboxes
// (docs/formats/shared-node.md, An invitation in an inbox;
// docs/formats/instance-api.md, The inbox): what tells someone the owner named
// in a node that it is theirs to take, on whatever instance they go by a
// handle, and with their Aleph closed.
//
// Naming someone grants them in the room and wraps the content key at once
// (`network.ts`). The invitation is owed from then on, in the node's own state
// (`NodeState.inbox`), so a stop of Aleph or an instance that is away loses
// none. It is left once the room's log holds the person's grant, since the
// relay opens the room to nobody the log doesn't name: the person's instance
// is asked for their computers, the invitation's key is wrapped for each, and
// the invitation is put in their inbox. An instance that doesn't take it is
// asked again after 30 seconds, then at twice that each time, up to 30 minutes,
// and at each start, wake and line that comes up.
//
// An invitation this computer left is taken back with the sender's delete
// (`inbox-owed.ts`) once it has done its work or lost it: the room's log holds
// the person's accept, the owner took them out of the node, or the node is no
// longer shared. Until then the instance counts it against this person, also
// after its person declined it (What a delete leaves).
//
// The computer that named the person leaves the invitation and takes it back.
// Another computer of the owner's holds no entry for it and does neither.

import { invitationDevices } from '@aleph/identity'
import type { MemberRole, PublicKeyHex } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { clientFor } from '../published/client.js'
import type { InboxDeletes } from './inbox-owed.js'
import { membersNow } from './owner-word.js'
import type { KeptInvite } from './node-store.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import type { Wait } from './relay-client.js'

/** How long after an instance didn't take an invitation it is asked again, at first and at most. */
const AGAIN_FIRST_MS = 30_000
const AGAIN_MOST_MS = 30 * 60_000

export interface SenderHost {
  actor: Actor
  people: People
  deletes: InboxDeletes
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  nodes: () => ReadonlyMap<string, LiveNode>
  /** The node's name as plain text, for the invitation's box. */
  title: (node: LiveNode) => string
  note: (what: string, code: string) => void
}

export class InboxSender {
  /** The passes, one at a time: an invitation is never left twice, nor taken back while it is being left. */
  private line: Promise<void> = Promise.resolve()
  private againMs = AGAIN_FIRST_MS
  private cancelAgain: (() => void) | null = null
  private stopped = false

  constructor(private readonly host: SenderHost) {}

  stop(): void {
    this.stopped = true
    this.cancelAgain?.()
    this.cancelAgain = null
  }

  /** The owner named `person`, whose inbox is on `domain`, in `node`: an invitation is owed, in place of any owed or left before. */
  invite(node: LiveNode, person: PublicKeyHex, domain: string): void {
    this.takeBack(node, person)
    node.state.inbox = [...(node.state.inbox ?? []), { person, domain }]
    node.save()
    this.settle(node)
  }

  /** Brings the invitations of `node`, or of every node, in line with their rooms: each owed one is left, and each that did its work is taken back. */
  settle(node?: LiveNode): void {
    if (this.stopped) return
    const pass = this.line.then(async () => {
      let waits = false
      for (const one of node === undefined ? [...this.host.nodes().values()] : [node]) waits = (await this.pass(one)) || waits
      if (waits) this.again()
      else if (node === undefined) this.againMs = AGAIN_FIRST_MS
    })
    this.line = pass.catch((error: unknown) => {
      // A key store that can't sign now, most likely: the next pass tries again.
      this.host.note('invite', error instanceof Error ? error.name : 'failed')
      this.again()
    })
  }

  /** Every pass asked for so far has run: for a test. */
  idle(): Promise<void> {
    return this.line
  }

  /** The system woke, or a line came up: every instance is asked again now, whatever the wait stood at. */
  wake(): void {
    this.againMs = AGAIN_FIRST_MS
    this.settle()
  }

  private again(): void {
    if (this.stopped || this.cancelAgain !== null) return
    const after = this.againMs
    this.againMs = Math.min(after * 2, AGAIN_MOST_MS)
    this.cancelAgain = this.host.wait(after, () => {
      this.cancelAgain = null
      this.settle()
    })
  }

  /** The node is no longer shared from this computer: every invitation it left is taken back. */
  letGo(node: LiveNode): void {
    for (const { person } of node.state.inbox ?? []) this.takeBack(node, person)
  }

  /**
   * The same for a node that went from this computer with its invitations kept in its state on disk, the room's `queue`:
   * a stop held while its Undo notice showed, which an Undo would have made live again with them (`held-stop.ts`).
   */
  letGoKept(room: PublicKeyHex, queue: readonly KeptInvite[]): void {
    for (const entry of queue) if (entry.left !== undefined) this.owe(room, entry, entry.left)
  }

  /** The entry for `person` taken out of the node's state, and the invitation it left, if any, owed a delete. */
  private takeBack(node: LiveNode, person: PublicKeyHex): void {
    const queue = node.state.inbox ?? []
    const entry = queue.find((held) => held.person === person)
    if (entry === undefined) return
    node.state.inbox = queue.filter((held) => held !== entry)
    if (!node.closed) node.save()
    if (entry.left !== undefined) this.owe(node.room, entry, entry.left)
  }

  private owe(room: PublicKeyHex, { person, domain }: KeptInvite, sentAt: string): void {
    this.host.deletes.add({ domain, person, from: this.host.actor.person, room, sent_at: sentAt })
  }

  /** One node's invitations. True when one is still owed that an instance didn't take. */
  private async pass(node: LiveNode): Promise<boolean> {
    if (node.closed || node.keys.node === null || node.state.stage !== 'open') return false
    let waits = false
    for (const entry of [...(node.state.inbox ?? [])]) {
      const member = membersNow(node).find(({ person }) => person === entry.person)
      const heard = node.roster()?.members.find(({ person }) => person === entry.person)
      // Its work is done once the room's log holds their accept, and lost once the owner took them out.
      if (member === undefined || heard?.accepted === true) this.takeBack(node, entry.person)
      // The relay lets them in from the moment its log holds their grant: until then the invitation would lead nowhere.
      else if (entry.left === undefined && heard !== undefined) waits = !(await this.leave(node, entry, member.role)) || waits
    }
    return waits
  }

  /** Leaves the invitation `entry` owes. False when the person's instance didn't take it. */
  private async leave(node: LiveNode, entry: KeptInvite, role: MemberRole): Promise<boolean> {
    const { actor, people, deletes, fetch, clock, note } = this.host
    const { person, domain } = entry
    // An invitation taken back from the same inbox goes first: its delete, arriving after, could take the new one for the old.
    if (deletes.owesAt(person, actor.person, node.room)) await deletes.send()
    if (deletes.owesAt(person, actor.person, node.room)) return false
    const [own, card] = [await people.self(), actor.card()]
    if (own === null || card === null) return false
    const client = clientFor(domain, fetch)
    // The person's computers, as their instance lists them: `invitationDevices` checks each statement itself.
    const listed = await client.readDevices({ params: { person } })
    if (!listed.ok) {
      if (listed.code !== 'unreachable') note('invite', listed.code)
      return false
    }
    const invitation = await actor.invite({
      to: person,
      devices: invitationDevices(person, listed.value.statements, listed.value.removals),
      ...own,
      room: node.room,
      relay: node.state.relay,
      node: node.id,
      role,
      title: this.host.title(node),
      card,
      at: clock(),
    })
    const answer = await client.leaveInvitation({ params: { person, from: actor.person, room: node.room }, body: invitation })
    if (!answer.ok) {
      if (answer.code !== 'unreachable') note('invite', answer.code)
      return false
    }
    const sentAt = invitation.invitation.sent_at
    // The owner may have taken them out, or stopped sharing the node, while the instance answered: what was left is taken back.
    if (node.closed || !(node.state.inbox ?? []).includes(entry)) this.owe(node.room, entry, sentAt)
    else {
      entry.left = sentAt
      node.save()
    }
    return true
  }
}
