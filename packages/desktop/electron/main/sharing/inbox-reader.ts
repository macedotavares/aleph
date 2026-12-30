// This person's inbox at their instance, read (docs/formats/instance-api.md,
// The inbox; docs/formats/shared-node.md, An invitation in an inbox): how
// their Aleph learns that someone shared a node with them, on any instance and
// with their Aleph closed when it was shared.
//
// A read is one request this device signs. Each invitation in the answer is
// checked again here, whatever the instance checked, and opened with the key
// this computer holds: the title, the sender's card and the relay are in a box
// the instance can't read. An opened invitation is kept in memory and shown as
// a request. Nothing of the node is fetched before the person accepts, so
// nothing of it reaches this computer's disk until then.
//
// When it reads. At a start and when a workspace opens; once the person takes
// a handle; when the computer wakes, and when a line to a relay comes up, which
// is when the network returns; when a window opens Network, and every 30
// seconds while it shows; when a relay says this person was named in a room
// (`granted`), which is the quick path while a line is open for another node;
// and every five minutes. A read that reaches no instance is tried again after
// 15 seconds, then at twice that each time, up to the five minutes.
//
// What the person answers. Accepting follows the room (`arrival.ts`), and once
// the node is open here the invitation is deleted. Declining deletes it. Both
// are the person's own delete, which every computer of theirs sees at its next
// read (`inbox-owed.ts`). Blocking deletes nothing: everything the blocked
// person sent stays in the inbox and is hidden here, so it shows again when
// they are unblocked. Who is blocked is kept with the people met, in the
// folder's copy too, so the block holds on the person's other computers.
//
// A computer approved after an invitation was made has no wrap of its key
// (`no-wrap`). It shows nothing of that invitation, which the person's other
// computers open.

import { checkInboxInvitation } from '@aleph/identity'
import type { InboxInvitation, MemberRole, NetworkAnswer, NetworkRequest, PublicKeyHex } from '@aleph/shared'
import type { Actor } from '../identity/actor.js'
import { clientFor } from '../published/client.js'
import type { InboxDeletes, OwedDelete } from './inbox-owed.js'
import type { People } from './people.js'
import type { Wait } from './relay-client.js'

/** How often the inbox is read with nothing else asking. */
const READ_EVERY_MS = 5 * 60_000
/** How long after a read that reached no instance the next one is tried, at first. */
const AWAY_FIRST_MS = 15_000
/** The waits between the reads that look for an invitation a relay announced before the instance had it. */
const CHASE_MS = [1000, 3000, 8000]
/** The most rooms a run looks for at a relay's word: an inbox holds 200 invitations, and a relay is believed no further. */
const MOST_CHASED = 256

/** An invitation from this person's inbox, checked and opened. */
export interface Invited {
  from: PublicKeyHex
  room: PublicKeyHex
  /** When it was signed, as the invitation holds it: a delete names it. */
  sentAt: string
  relay: string
  /** The shared node's block id. */
  node: string
  role: MemberRole
  title: string
  cut: boolean
  /** The name on the sender's card, which their own device signed. */
  name: string | null
  /** The invitation's signature, which tells it from a later one for the same room. */
  sig: string
}

export interface ReaderHost {
  actor: Actor
  people: People
  deletes: InboxDeletes
  /** This person's instance, and whether they go by a handle there: someone with none has no inbox. */
  home: () => string
  held: () => boolean
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  /** How the node of `room` stands on this computer: `open` once its rows are made, `coming` before, null with none. */
  holds: (room: PublicKeyHex) => 'open' | 'coming' | null
  /** Whether the index holds `node` as a shared node: a copy this person kept of one they were in before, or one they accepted on another computer. */
  kept: (node: string) => boolean
  /** The room the index holds the shared node `node` in, and its owner where its manifest names one; null with none. */
  copyOf: (node: string) => Copy | null
  /** Follows the room of `invited` and lands its node, with no word asked of the person. */
  revive: (invited: Invited) => Promise<NetworkAnswer>
  changed: () => void
  note: (what: string, code: string) => void
}

const keyOf = (from: PublicKeyHex, room: PublicKeyHex): string => `${from} ${room}`

/** A shared node as the index holds it: its room, and its owner where its manifest names one. */
export interface Copy {
  room: PublicKeyHex
  owner: PublicKeyHex | null
}

/**
 * Whether `room`, which `from` says is the node of `copy`, is that node's own: true for the copy's own room, which
 * only the node's key opens, and for a room its owner opened, as they do when they share a node again after a stop.
 * False for a room someone else opened for its block, and null when this computer can't tell: it knows another room
 * for the node, and not yet its owner.
 */
export function ownsCopy(copy: Copy, room: PublicKeyHex, from: PublicKeyHex): boolean | null {
  if (copy.room === room || copy.owner === from) return true
  return copy.owner === null ? null : false
}

export class InboxReader {
  /** The invitations the last read answered that opened here, by sender and room. */
  private opened = new Map<string, Invited>()
  /** What each invitation read in this run opened as, by its signature, so one is checked and opened once. */
  private seen = new Map<string, Invited | null>()
  /** The invitations this person answered in this run, by signature: a read that was on its way meanwhile brings none back. */
  private readonly answered = new Set<string>()
  private reading: Promise<void> | null = null
  /** A read was asked for while one ran: its answer may be older than what was asked about. */
  private again = false
  /** Whether the person went by a handle at the last read: with none there is no inbox, and nothing is asked. */
  private held = false
  /** The wait after the next read that reaches no instance. */
  private awayMs = AWAY_FIRST_MS
  private cancelNext: (() => void) | null = null
  /** The rooms a relay announced that a read was sent after, once a run each. */
  private readonly chased = new Set<PublicKeyHex>()
  /** The invitations to a node this person keeps a copy of whose room was followed in this run, by their signature. */
  private readonly revived = new Set<string>()
  private stopped = false

  constructor(private readonly host: ReaderHost) {}

  /** Reads now, and from then on at its own pace. */
  start(): void {
    void this.read()
  }

  stop(): void {
    this.stopped = true
    this.cancelNext?.()
    this.cancelNext = null
  }

  /** The inbox read once more. A read asked for while one runs is followed by another, so its answer is never older than the asking. */
  read(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (this.reading !== null) {
      this.again = true
      return this.reading
    }
    const run = async (): Promise<void> => {
      do this.schedule(await this.readOnce())
      while (this.askedAgain())
    }
    this.reading = run()
      .catch((error: unknown) => {
        // A key store that can't sign now, most likely: the next read tries again.
        this.host.note('inbox', error instanceof Error ? error.name : 'failed')
        this.schedule(false)
      })
      .finally(() => {
        this.reading = null
      })
    return this.reading
  }

  /** Whether a read was asked for while the last one ran, which is taken up now. */
  private askedAgain(): boolean {
    const again = this.again && !this.stopped
    this.again = false
    return again
  }

  /** The next read on its own: five minutes on, or sooner after one that reached no instance. */
  private schedule(reached: boolean): void {
    this.cancelNext?.()
    if (this.stopped) return
    const after = reached ? READ_EVERY_MS : this.awayMs
    this.awayMs = reached ? AWAY_FIRST_MS : Math.min(this.awayMs * 2, READ_EVERY_MS)
    this.cancelNext = this.host.wait(after, () => {
      this.cancelNext = null
      void this.read()
    })
  }

  /** One read. False when no instance answered it. */
  private async readOnce(): Promise<boolean> {
    const { host } = this
    this.held = host.held()
    if (!this.held) {
      this.keep(new Map())
      return true
    }
    const domain = host.home()
    const body = await host.actor.inboxRead({ domain, at: host.clock() })
    const answer = await clientFor(domain, host.fetch).readInbox({ params: { person: host.actor.person }, body })
    if (!answer.ok) {
      // An instance from before the inbox answers `not-found`, and one this person left `not-registered`: neither holds anything to show.
      if (answer.code === 'not-found' || answer.code === 'not-registered') this.keep(new Map())
      else if (answer.code !== 'unreachable') host.note('inbox', answer.code)
      return answer.code !== 'unreachable'
    }
    const next = new Map<string, Invited>()
    const seen = new Map<string, Invited | null>()
    for (const invitation of answer.value.invitations) {
      const invited = this.seen.has(invitation.sig) ? (this.seen.get(invitation.sig) ?? null) : await this.open(invitation)
      seen.set(invitation.sig, invited)
      if (invited !== null) next.set(keyOf(invited.from, invited.room), invited)
    }
    this.seen = seen
    this.keep(next)
    this.settle()
    await host.deletes.send()
    return true
  }

  /** What `invitation` says, once it passed its check and opened with a key this computer holds; null for one that didn't. */
  private async open(invitation: InboxInvitation): Promise<Invited | null> {
    const { actor, people, note } = this.host
    const check = checkInboxInvitation(invitation, actor.person, { removals: actor.removalsFor(invitation.signer) })
    if (!check.ok) {
      note('inbox', check.reason)
      return null
    }
    const opened = await actor.openInvitation(invitation)
    if (!opened.ok) {
      note('inbox', opened.reason)
      return null
    }
    // Their instance is asked whether the handle they state is theirs before it is shown (`People.states`).
    people.states(check.from, check.domain)
    const { relay, node, role, title, cut, card } = opened
    const [sentAt, name] = [invitation.invitation.sent_at, card.profile.name ?? null]
    return { from: check.from, room: check.room, sentAt, relay, node, role, title, cut, name, sig: invitation.sig }
  }

  private keep(next: Map<string, Invited>): void {
    const before = JSON.stringify([...this.opened.values()])
    this.opened = next
    if (JSON.stringify([...next.values()]) !== before) this.host.changed()
  }

  private owedFor({ from, room, sentAt }: Invited): OwedDelete {
    return { domain: this.host.home(), person: this.host.actor.person, from, room, sent_at: sentAt }
  }

  /**
   * Whether the person still has a word to give on `invited`: its sender isn't blocked, its node isn't here, and it
   * wasn't answered. They gave their word before on a node they keep a copy of, which is followed again unasked (`settle`).
   */
  private waits(invited: Invited): boolean {
    const { people, holds, kept } = this.host
    return !people.of(invited.from).blocked && holds(invited.room) === null && !kept(invited.node) && !this.isAnswered(invited)
  }

  /** Whether `invited` was answered: in this run, or before it with the delete still on its way to the instance. */
  private isAnswered(invited: Invited): boolean {
    return this.answered.has(invited.sig) || this.host.deletes.owes(this.owedFor(invited))
  }

  /** `invited` is answered: it shows no more, and its delete is owed to the instance. */
  private answer(invited: Invited): void {
    this.answered.add(invited.sig)
    this.host.deletes.add(this.owedFor(invited))
  }

  /**
   * The invitations whose node is open on this computer are deleted from the inbox: the person accepted here, or on
   * another computer of theirs whose accept reached this one through the workspace. An invitation to a node they keep
   * a copy of, shared with them once more by its owner, has its room followed, so the copy goes live again where they
   * put it (`ownsCopy`). One that names a room someone else opened for the copy's block is a forgery, since following
   * it would put that person's rows in the copy with no word asked: it shows nowhere and is deleted. Called when a
   * node lands too.
   */
  settle(): void {
    for (const invited of this.opened.values()) {
      if (this.isAnswered(invited)) continue
      const holds = this.host.holds(invited.room)
      if (holds === 'open') this.answer(invited)
      else if (holds === null && this.host.kept(invited.node)) this.renew(invited)
    }
  }

  /** An invitation to a node this person keeps a copy of: followed when it names the node's own room, deleted when it names someone else's. */
  private renew(invited: Invited): void {
    const copy = this.host.copyOf(invited.node)
    const owns = copy === null ? null : ownsCopy(copy, invited.room, invited.from)
    if (owns === true) this.revive(invited)
    else if (owns === false) {
      this.host.note('inbox', 'bad-owner')
      this.answer(invited)
    }
  }

  /** Once a run for an invitation, and again at a later read after a relay that wasn't reached. Nothing of a blocked person's is followed. */
  private revive(invited: Invited): void {
    if (this.stopped || this.revived.has(invited.sig) || this.host.people.of(invited.from).blocked) return
    this.revived.add(invited.sig)
    const again = (): void => {
      this.revived.delete(invited.sig)
    }
    void this.host.revive(invited).then((answer) => {
      if (!answer.ok && answer.reason === 'unreachable') again()
    }, again)
  }

  /** The nodes shared with this person that wait for their word, as the windows show them. */
  requests(): NetworkRequest[] {
    const { people } = this.host
    return [...this.opened.values()]
      .filter((invited) => this.waits(invited))
      .map(({ from, room, node, role, title, cut, name }) => {
        people.learn(from)
        const sender = people.of(from)
        return { room, node, title, ...(cut ? { cut: true as const } : {}), role, from: { ...sender, name: sender.name ?? name } }
      })
  }

  /** The invitation from `from` for `room` that waits for this person's word, or null. */
  find(room: PublicKeyHex, from: PublicKeyHex): Invited | null {
    const invited = this.opened.get(keyOf(from, room))
    return invited !== undefined && this.waits(invited) ? invited : null
  }

  /** Everything `from` sent that this computer read, whether it shows or not. */
  from(person: PublicKeyHex): Invited[] {
    return [...this.opened.values()].filter((invited) => invited.from === person)
  }

  /** The person said no to `invited`: it is deleted from their inbox, which makes the no hold on each of their computers. */
  decline(invited: Invited): void {
    this.answer(invited)
    this.host.changed()
  }

  /** The service looked at its workspace again: the inbox of someone who took a handle since the last read is read now. */
  check(): void {
    if (!this.held && !this.stopped && this.host.held()) void this.read()
  }

  /** A window opened Network, or still shows it: the inbox is read, unless a read runs now. */
  look(): void {
    if (this.reading === null) void this.read()
  }

  /**
   * A relay says this person was named in `room`. The invitation may reach their instance a moment after the relay's
   * word, so a read that doesn't find it is followed by three more, a few seconds apart. A relay says the same of a
   * room this person declined at every welcome, so each room is looked for once a run.
   */
  granted(room: PublicKeyHex): void {
    if (this.stopped || this.chased.has(room) || this.chased.size >= MOST_CHASED || this.host.holds(room) !== null || this.has(room)) return
    this.chased.add(room)
    this.chase(room, 0)
  }

  private has(room: PublicKeyHex): boolean {
    return [...this.opened.values()].some((invited) => invited.room === room)
  }

  private chase(room: PublicKeyHex, tries: number): void {
    void this.read().then(() => {
      const wait = CHASE_MS[tries]
      if (this.stopped || wait === undefined || this.has(room) || this.host.holds(room) !== null) return
      this.host.wait(wait, () => {
        this.chase(room, tries + 1)
      })
    })
  }
}
