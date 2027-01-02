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
// When it reads. When its wait at the person's instance answers that the inbox
// changed (`inbox-wait.ts`), which is how a share shows within a second or two
// with Network closed and nothing else shared. At a start and when a workspace
// opens; once the person takes a handle; when the computer wakes, and when a
// line to a relay comes up, which is when the network returns; when a window
// opens Network, and every 30 seconds while it shows; when a relay says this
// person was named in a room (`granted`), which is the quick path while a line
// is open for another node; and every five minutes. A read that reaches no
// instance is tried again after 15 seconds, then at twice that each time, up to
// the five minutes.
//
// What the person answers. Accepting follows the room (`arrival.ts`), and once
// the node is open here the invitation is deleted. Declining deletes it. Both
// are the person's own delete, which every computer of theirs sees at its next
// read (`inbox-owed.ts`). Blocking deletes too, so that a blocked person's
// invitations take no place in the inbox: at the block and at every read
// after it, each invitation from them is held back first (`inbox-held.ts`) and
// then deleted. Held back, it shows nowhere while the block stands, and is a
// request again once they are unblocked, on each of the person's computers.
// Who is blocked is kept with the people met, in the folder's copy too, which
// is read again at each read here, so the block holds on their other computers.
//
// A computer approved after an invitation was made has no wrap of its key
// (`no-wrap`). Another of the person's computers, which can open it, passes it
// the key in a note in the workspace's folder (`inbox-notes.ts`), and passes
// every later computer each key this way once a read was answered and once the
// computer is approved. An invitation nothing here opens is kept and tried
// again whenever a note changes, so what it answered is never remembered. The
// folder is looked at every 15 seconds while an invitation waits for its key
// or for the person's word, or while this computer knows no instance of a
// person with others, which the same note names: that instance's inbox is read
// from then on. Any other look asks the network nothing.

import { checkInboxInvitation } from '@aleph/identity'
import {
  INSTANCE_PROTOCOL,
  type InboxAway,
  type InboxInvitation,
  type MemberRole,
  type NetworkAnswer,
  type NetworkRequest,
  type PublicKeyHex,
} from '@aleph/shared'
import { auditScope } from '../audit.js'
import type { Actor } from '../identity/actor.js'
import { clientFor, type PublishClient } from '../published/client.js'
import type { InboxHeld } from './inbox-held.js'
import type { InboxNotes } from './inbox-notes.js'
import type { InboxDeletes, OwedDelete } from './inbox-owed.js'
import { InboxWait } from './inbox-wait.js'
import type { People } from './people.js'
import type { Wait } from './relay-client.js'

/** How often the inbox is read with nothing else asking. */
const READ_EVERY_MS = 5 * 60_000
/** How long after a read that reached no instance the next one is tried, at first. */
const AWAY_FIRST_MS = 15_000
/** How often the folder is looked at for another computer's note while something waits for one. */
const LOOK_EVERY_MS = 15_000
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
  /** The invitations a block held back. */
  heldBack: InboxHeld
  /** What the person's computers say to each other of the inbox, and the others they have. */
  notes: InboxNotes
  devices: () => readonly PublicKeyHex[]
  /** This person's instance, and whether they go by a handle there: someone with none has no inbox. */
  home: () => string
  held: () => boolean
  /** Keeps the instance another computer of this person's named as theirs here too. */
  hold: (domain: string) => void
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  /** How the node of `room` stands on this computer: `open` once its rows are made, `coming` before, null with none. */
  holds: (room: PublicKeyHex) => 'open' | 'coming' | null
  /** The room the index holds the shared node `node` in while the node isn't live here, and its owner where its manifest names one; null otherwise. */
  roomOf: (node: string) => HeldRoom | null
  /** Follows the room of `invited` and lands its node, with no word asked of the person. */
  revive: (invited: Invited) => Promise<NetworkAnswer>
  changed: () => void
  note: (what: string, code: string) => void
}

const keyOf = (from: PublicKeyHex, room: PublicKeyHex): string => `${from} ${room}`

/** A shared node's room as the index holds it, its owner where its manifest names one, and whether the node ended: the index marks it, or its ending runs now. */
export interface HeldRoom {
  room: PublicKeyHex
  owner: PublicKeyHex | null
  ended: boolean
}

/**
 * What `room`, which `from` says is a node's, is against the room the index holds that node in (`held`). `accepted`
 * for that same room, which only the node's key opens: the person said yes on another computer of theirs, whose log
 * brought the room, so it is followed unasked. `forged` for a room someone other than the node's owner opened for its
 * block, since following it would put that person's rows in the node with no word asked. Null for any other, which
 * waits for the person's word as any share does, and where the index holds no room. Null too for the same room of a
 * node the index marks ended: the owner shared it with the person again after the ending, and that share waits for
 * their word once the copy is made, as a first one does (backlog #2390).
 */
export function againstHeld(held: HeldRoom | null, room: PublicKeyHex, from: PublicKeyHex): 'accepted' | 'forged' | null {
  if (held === null) return null
  if (held.room === room) return held.ended ? null : 'accepted'
  return held.owner !== null && held.owner !== from ? 'forged' : null
}

/**
 * What keeps the inbox at `client`'s instance from being read, from the answer it gave; null when nothing of its own
 * does. A later protocol may refuse the read in any way, `not-found` among them, so a refusal is followed by a read of
 * the protocol the instance speaks.
 */
async function awayFrom(client: PublishClient, answer: { ok: boolean; code?: string }): Promise<InboxAway | null> {
  const { domain } = client
  if (answer.ok) return null
  if (answer.code === 'unreachable') return { domain, newer: false }
  const protocol = await client.protocol()
  return protocol !== null && protocol > INSTANCE_PROTOCOL ? { domain, newer: true } : null
}

export class InboxReader {
  /** The invitations the last read answered that opened here, by sender and room. */
  private opened = new Map<string, Invited>()
  /** What each invitation read in this run opened as, by its signature, so one is checked and opened once. */
  private seen = new Map<string, Invited | null>()
  /** What each invitation a block held back opened as, by its signature, once its sender was unblocked. */
  private aside = new Map<string, Invited | null>()
  /** The invitations of the last read the instance answered, as it held them, by signature; null before the first. */
  private raw: ReadonlyMap<string, InboxInvitation> | null = null
  /** The invitations no key here opens, by signature: each is tried again when a note changes, and at each read. */
  private readonly unopened = new Map<string, InboxInvitation>()
  /** Those of them noted in this run, once each. */
  private readonly toldNoWrap = new Set<string>()
  private cancelLook: (() => void) | null = null
  /** The invitations this person answered in this run, by signature: a read that was on its way meanwhile brings none back. */
  private readonly answered = new Set<string>()
  private reading: Promise<void> | null = null
  /** A read was asked for while one ran: its answer may be older than what was asked about. */
  private again = false
  /** Whether the person went by a handle at the last read: with none there is no inbox, and nothing is asked. */
  private held = false
  /** The instance whose inbox the last read couldn't read, which Network names; null once one could, and for someone with no inbox. */
  private unread: InboxAway | null = null
  /** The wait after the next read that reaches no instance. */
  private awayMs = AWAY_FIRST_MS
  private cancelNext: (() => void) | null = null
  /** The rooms a relay announced that a read was sent after, once a run each. */
  private readonly chased = new Set<PublicKeyHex>()
  /** The invitations whose room was followed unasked in this run, by their signature. */
  private readonly revived = new Set<string>()
  private restoring: Promise<void> = Promise.resolve()
  private stopped = false
  /** The wait at this person's instance, whose answer that the inbox changed is a read now. */
  private readonly waiting: InboxWait

  constructor(private readonly host: ReaderHost) {
    const { actor, home, held, fetch, clock, wait, note } = host
    this.waiting = new InboxWait({ actor, home, held, fetch, clock, wait, note, read: () => this.read() })
  }

  /** Reads now, and from then on at its own pace. */
  start(): void {
    void this.read()
  }

  stop(): void {
    this.stopped = true
    this.cancelNext?.()
    this.cancelNext = null
    this.cancelLook?.()
    this.cancelLook = null
    this.waiting.stop()
  }

  /** The computer woke, or a line to a relay came up: the inbox is read, and the wait at the instance opened again on a line that is alive. */
  wake(): Promise<void> {
    this.waiting.wake()
    return this.read()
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
      // Someone who goes by a handle now waits at their instance, once a read has seen what the inbox holds.
      this.waiting.open()
    }
    this.reading = run()
      .catch((error: unknown) => {
        // A key store that can't sign now, most likely: the next read tries again.
        this.host.note('inbox', error instanceof Error ? error.name : 'failed')
        this.schedule(false)
      })
      .finally(() => {
        this.reading = null
        this.lookLater()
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

  /** What a refused read leaves, `unread` already set from it. False when no instance answered. */
  private refused(code: string): boolean {
    if (code === 'unreachable') return false
    // What a later protocol answers says nothing of the inbox, so what was read before stands until Aleph is updated.
    if (this.unread?.newer === true) return true
    // An instance from before the inbox answers `not-found`, and one this person left `not-registered`: neither holds anything to show.
    if (code === 'not-found' || code === 'not-registered') {
      this.keep(new Map())
      this.letGoOfGone(new Map())
    } else this.host.note('inbox', code)
    return true
  }

  /** One read. False when no instance answered it. */
  private async readOnce(): Promise<boolean> {
    const { host } = this
    // What the person's other computers wrote into the folder since: who is blocked, and what was held back.
    host.people.look()
    if (host.notes.look()) await this.tryUnopened()
    this.learnHome()
    await this.restore()
    this.held = host.held()
    if (!this.held) {
      this.unread = null
      this.keep(new Map())
      return true
    }
    const domain = host.home()
    const body = await host.actor.inboxRead({ domain, at: host.clock() })
    const client = clientFor(domain, host.fetch)
    const answer = await client.readInbox({ params: { person: host.actor.person }, body })
    this.unread = await awayFrom(client, answer)
    if (!answer.ok) return this.refused(answer.code)
    const next = new Map<string, Invited>()
    const seen = new Map<string, Invited | null>()
    const raw = new Map<string, InboxInvitation>()
    for (const invitation of answer.value.invitations) {
      if (this.holdBack(invitation)) continue
      raw.set(invitation.sig, invitation)
      const invited = await this.openOnce(invitation, this.seen, seen)
      if (invited === null) continue
      next.set(keyOf(invited.from, invited.room), invited)
      // Answered while it was held back, with its delete lost on the way: it is deleted now.
      if (host.heldBack.answered(invited.from, invited.room, invited.sentAt)) host.deletes.add(this.owedFor(invited))
    }
    this.seen = seen
    this.raw = raw
    this.keep(next)
    await this.restore()
    this.letGoOfGone(raw)
    this.settle()
    await this.pass()
    await host.deletes.send()
    return true
  }

  /**
   * What `invitation` opened as in this run, which `known` holds, or opens as now; `next` holds it from then on. One no
   * key here opens goes to `unopened` and into neither, because a key may come with another computer's note.
   */
  private async openOnce(invitation: InboxInvitation, known: ReadonlyMap<string, Invited | null>, next: Map<string, Invited | null>): Promise<Invited | null> {
    const { sig } = invitation
    const had = known.get(sig)
    const invited = had === undefined ? await this.open(invitation) : had
    if (invited === 'no-wrap') {
      this.unopened.set(sig, invitation)
      return null
    }
    this.unopened.delete(sig)
    next.set(sig, invited)
    return invited
  }

  /** What no key opened is kept only while the inbox (`raw`), or what a block held back from someone unblocked since, still holds it. */
  private letGoOfGone(raw: ReadonlyMap<string, InboxInvitation>): void {
    const { heldBack, people } = this.host
    const aside = new Set(heldBack.held().flatMap((held) => (people.of(held.invitation.from).blocked ? [] : [held.sig])))
    for (const sig of this.unopened.keys()) if (!raw.has(sig) && !aside.has(sig)) this.unopened.delete(sig)
  }

  /** Another computer's note changed, so it may hold the key of an invitation nothing here opened: each is tried again. */
  private async tryUnopened(): Promise<void> {
    let shown = false
    for (const [sig, invitation] of [...this.unopened]) {
      if (this.host.people.of(invitation.invitation.from).blocked) continue
      const invited = await this.open(invitation)
      // A read meanwhile opened it itself, or found it gone.
      if (invited === 'no-wrap' || !this.unopened.delete(sig)) continue
      if (this.raw?.has(sig) !== true) this.aside.set(sig, invited)
      else {
        this.seen.set(sig, invited)
        if (invited !== null) this.opened.set(keyOf(invited.from, invited.room), invited)
      }
      shown = true
    }
    if (shown) this.host.changed()
  }

  /** The note this computer leaves its person's others, brought in line with what they may still answer. Nothing is known of that before the first read the instance answered. */
  private async pass(): Promise<void> {
    const { raw } = this
    if (raw === null || this.stopped) return
    const held = new Map(this.host.heldBack.held().map((invitation) => [invitation.sig, invitation]))
    await this.host.notes.pass(this.pending().flatMap(({ sig }) => raw.get(sig) ?? held.get(sig) ?? []))
  }

  /** The person's other computers changed: one approved since is passed the key of each invitation it has no wrap of, and one removed gets none. */
  passOn(): void {
    if (this.stopped) return
    void this.pass()
    this.lookLater()
  }

  /** A computer that holds no handle takes the instance another of the person's named, once: one it has already stands. True when it took one. */
  private learnHome(): boolean {
    const domain = this.host.held() ? null : this.host.notes.domain()
    if (domain === null) return false
    this.host.hold(domain)
    return this.host.held()
  }

  /** The next look at the folder's notes, while something waits for one. */
  private lookLater(): void {
    this.cancelLook?.()
    this.cancelLook = null
    const { held, devices } = this.host
    const waits = this.unopened.size > 0 || this.pending().length > 0 || (!held() && devices().length > 0)
    if (this.stopped || !waits) return
    this.cancelLook = this.host.wait(LOOK_EVERY_MS, () => {
      this.cancelLook = null
      void auditScope('inbox-notes', () => this.lookAtNotes())
    })
  }

  /** One look at the folder's notes between two reads. With nothing changed there it opens nothing, writes nothing and asks nobody anything. */
  private async lookAtNotes(): Promise<void> {
    // A read that runs now looks itself, and sets the next look once it is done.
    if (this.stopped || this.reading !== null) return
    try {
      if (this.host.notes.look()) {
        await this.tryUnopened()
        this.settle()
        await this.pass()
        this.host.changed()
      }
      if (this.learnHome()) await this.read()
    } catch (error) {
      // why: a key store that can't open now, most likely: the next read tries again.
      this.host.note('inbox-notes', error instanceof Error ? error.name : 'failed')
    }
    this.lookLater()
  }

  /** What `invitation` says, once it passed its check and opened with a key this computer holds or was passed; `no-wrap` for one no key here opens, and null for any other that didn't open. */
  private async open(invitation: InboxInvitation): Promise<Invited | null | 'no-wrap'> {
    const { actor, people, notes, note } = this.host
    const check = checkInboxInvitation(invitation, actor.person, { removals: actor.removalsFor(invitation.signer) })
    if (!check.ok) {
      note('inbox', check.reason)
      return null
    }
    const opened = await actor.openInvitation(invitation, notes.boxes(invitation))
    if (!opened.ok) {
      const noWrap = opened.reason === 'no-wrap'
      if (!noWrap || !this.toldNoWrap.has(invitation.sig)) note('inbox', opened.reason)
      if (!noWrap) return null
      this.toldNoWrap.add(invitation.sig)
      return 'no-wrap'
    }
    // Their instance is asked whether the handle they state is theirs before it is shown (`People.states`).
    people.states(check.from, check.domain)
    const { relay, node, role, title, cut, card } = opened
    const [sentAt, name] = [invitation.invitation.sent_at, card.profile.name ?? null]
    return { from: check.from, room: check.room, sentAt, relay, node, role, title, cut, name, sig: invitation.sig }
  }

  /**
   * An invitation from someone blocked is held back, then deleted from the inbox, where it would take a place for as
   * long as the block stands. It is checked first and never opened: a computer with no wrap of its key holds it back
   * too, for the person's others to open. True for one that was held back, or that waits for the next read to be.
   */
  private holdBack(invitation: InboxInvitation): boolean {
    const { actor, people, heldBack, deletes, note } = this.host
    const { from, room, sent_at: sentAt } = invitation.invitation
    if (!people.of(from).blocked) return false
    const check = checkInboxInvitation(invitation, actor.person, { removals: actor.removalsFor(invitation.signer) })
    // One that fails its check is no invitation of theirs: it goes the way of any other that fails, noted once a run.
    if (!check.ok) return false
    try {
      heldBack.hold(invitation)
    } catch (error) {
      // why: what can't be kept is not deleted; the next read tries both again. A path names a person, so the code alone is noted.
      note('inbox-held', (error as NodeJS.ErrnoException).code ?? 'failed')
      return true
    }
    deletes.add({ domain: this.host.home(), person: actor.person, from, room, sent_at: sentAt })
    return true
  }

  /**
   * What was held back is read again from the folder, and each invitation of someone unblocked since is opened, once
   * a run. Nothing of someone blocked is opened, so their instance is asked nothing.
   */
  private restore(): Promise<void> {
    // One at a time, so the later look is the one that stands.
    this.restoring = this.restoring
      .then(() => this.restoreOnce())
      .catch((error: unknown) => {
        // A key store that can't open now, most likely: the next read tries again.
        this.host.note('inbox-held', error instanceof Error ? error.name : 'failed')
      })
    return this.restoring
  }

  private async restoreOnce(): Promise<void> {
    const { heldBack, people } = this.host
    let moved = heldBack.look()
    const aside = new Map<string, Invited | null>()
    for (const invitation of heldBack.held()) {
      if (people.of(invitation.invitation.from).blocked) continue
      const shown = this.aside.get(invitation.sig) ?? null
      const invited = await this.openOnce(invitation, this.aside, aside)
      moved = moved || (shown === null && invited !== null)
    }
    this.aside = aside
    if (moved) this.host.changed()
  }

  /** Someone was blocked or unblocked: what they sent is held back at a read made now, or shown again from what was held back. */
  blocked(): void {
    if (this.stopped) return
    void this.restore().then(() => this.read())
  }

  /**
   * Everything the person may still answer: what the inbox holds, and what a block held back from someone unblocked
   * since. An invitation in both, whose delete is on its way, is the one held back.
   */
  private pending(): Invited[] {
    const { heldBack, people } = this.host
    const out = new Map<string, Invited>()
    for (const [key, invited] of this.opened) if (!this.isAnswered(invited)) out.set(key, invited)
    for (const invitation of heldBack.held()) {
      const invited = this.aside.get(invitation.sig) ?? null
      if (invited === null || people.of(invited.from).blocked || out.has(keyOf(invited.from, invited.room))) continue
      out.set(keyOf(invited.from, invited.room), invited)
    }
    return [...out.values()]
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
   * Whether the person still has a word to give on `invited`, which is pending: its sender isn't blocked, its node
   * isn't here, and the index holds no room that answers it (`againstHeld`).
   */
  private waits(invited: Invited): boolean {
    const { people, holds, roomOf } = this.host
    if (people.of(invited.from).blocked || holds(invited.room) !== null) return false
    return againstHeld(roomOf(invited.node), invited.room, invited.from) === null
  }

  /**
   * Whether `invited`, as the inbox holds it, was answered: in this run, before it with the delete still on its way
   * to the instance, or while it was held back, on any computer of the person's.
   */
  private isAnswered(invited: Invited): boolean {
    const { deletes, heldBack } = this.host
    return this.answered.has(invited.sig) || deletes.owes(this.owedFor(invited)) || heldBack.answered(invited.from, invited.room, invited.sentAt)
  }

  /**
   * `invited` is answered: it shows no more. One the inbox holds has its delete owed to the instance. One a block
   * held back was deleted then, and what is held of it goes on each of the person's computers.
   */
  private answer(invited: Invited): void {
    const inInbox = this.opened.get(keyOf(invited.from, invited.room))?.sig === invited.sig && !this.answered.has(invited.sig)
    this.answered.add(invited.sig)
    this.host.heldBack.answer(invited.from, invited.room, invited.sentAt)
    if (inInbox) this.host.deletes.add(this.owedFor(invited))
  }

  /**
   * The invitations whose node is open on this computer are deleted from the inbox: the person accepted here, or on
   * another computer of theirs whose accept reached this one through the workspace. One whose room the index holds,
   * with the node not here yet, has that room followed. One that names a room someone else opened for the block of a
   * node the index holds is a forgery: it shows nowhere and is deleted (`againstHeld`). Called when a node lands too.
   */
  settle(): void {
    for (const invited of this.pending()) {
      const holds = this.host.holds(invited.room)
      if (holds === 'open') this.answer(invited)
      else if (holds === null) this.unasked(invited)
    }
  }

  /** What is done with `invited` with no word asked of the person: nothing, for one that waits for theirs. */
  private unasked(invited: Invited): void {
    const against = againstHeld(this.host.roomOf(invited.node), invited.room, invited.from)
    if (against === 'accepted') this.revive(invited)
    else if (against === 'forged') {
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
    return this.pending()
      .filter((invited) => this.waits(invited))
      .map(({ from, room, node, role, title, cut, name }) => {
        people.learn(from)
        const sender = people.of(from)
        return { room, node, title, ...(cut ? { cut: true as const } : {}), role, from: { ...sender, name: sender.name ?? name } }
      })
  }

  /** The invitation from `from` for `room` that waits for this person's word, or null. */
  find(room: PublicKeyHex, from: PublicKeyHex): Invited | null {
    return this.pending().find((invited) => invited.from === from && invited.room === room && this.waits(invited)) ?? null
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

  /** A window opened Network, or still shows it: the inbox is read, unless a read runs now. Settles once that read is done. */
  look(): Promise<void> {
    return this.reading ?? this.read()
  }

  /** The instance this person's last read of their inbox got nothing it can read from, so a node shared with them may wait there unseen; null while it reads. */
  away(): InboxAway | null {
    return this.unread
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
