// What the Share window and Network ask of a shared node's people
// (docs/plans/network.md, rules 3, 13, 22 and 25; docs/plans/network-1-people.md,
// step 1a.4): the owner names someone, and on the other side the node waits
// for the person it was shared with.
//
// Naming someone needs nobody's Aleph but the owner's: the node's key grants
// them their role, and the content key is wrapped for their own key at once.
// The relay then tells their devices of the room (`granted`), and each follows
// it as a member does.
//
// A node nobody asked for is held outside the index and outside every file
// until this person opens it: its files are in app data alone, in the stage
// `joining` with `waiting` set, so no row of it is made (`SharingService.land`).
// From someone new it waits in Requests, and it goes from this computer whole
// when they are declined or blocked. Its title is read from the node itself,
// which arrives with it: an invitation that carries a title of its own waits
// for the instance's inbox (step 1a.3), and then nothing else need arrive first.
//
// Accepting lands the node as a join by a link does, last on today's page
// (`landJoin`). Where a node nobody placed lives is the trial's to say
// (docs/plans/network-1-people.md, section 5): `accept` is where that changes.
//
// Changing what someone may do is one more statement about them, signed like
// the first (step 1d). It takes no new content key, since they go on reading:
// from its place in the room's log on, the relay and every member's Aleph
// refuse what someone who can view writes. Taking a person out of a node,
// leaving one and stopping its sharing are `endings.ts`'s (SN4 step 3).

import { makeMemberGrant } from '@aleph/identity'
import {
  plainInline,
  type MemberGrant,
  type MemberRole,
  type NetworkAction,
  type NetworkAnswer,
  type NetworkFailure,
  type NetworkRequest,
  type PublicKeyHex,
  type RelayServerMessage,
  type RoomControl,
  type NodeMember,
} from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import type { Ctx } from '../services/context.js'
import { sayHere, waitsFor } from './accepted.js'
import { sendPresence } from './node-duties.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import { labelsOf } from './projection.js'

/** What ends someone's time in a node, or the node's sharing. */
export type EndingAction = Extract<NetworkAction, { do: 'remove' | 'leave' | 'stop' }>

/** The relay's word that a room's owner named this person. */
export type Granted = Extract<RelayServerMessage, { type: 'granted' }>

/** What the calls need of the service that holds the nodes. */
export interface NetworkHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  ctx: () => Ctx
  people: People
  /** The person this computer acts for. */
  you: PublicKeyHex
  /** Shares a node of this person's that isn't shared yet. */
  share: (node: string) => Promise<{ ok: true } | { ok: false; reason: NetworkFailure }>
  /** Follows the room someone named this person in, with no request. */
  follow: (word: Granted) => void
  /** Takes a node that waits off this computer: it stops, and its files go. */
  drop: (node: LiveNode) => Promise<void>
  /** Takes someone out of a node, leaves one, or stops sharing one (`endings.ts`). */
  end: (action: EndingAction) => Promise<NetworkAnswer>
  changed: () => void
}

const DONE: NetworkAnswer = { ok: true }
const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

/** The node's name as plain text, from its own document: its first line, with what a mention names read as this index names it. */
export function titleOf(db: Database, node: LiveNode): string {
  const [line = ''] = (node.document.rowContent(node.id, labelsOf(db)) ?? '').split('\n')
  return plainInline(line).trim()
}

/** The members of `node` as the windows show them, each asked about once a run (`People.learn`): what they are called on their instance, and whether the owner waits for them. */
export function shownMembers(node: LiveNode, members: ReadonlyArray<{ person: PublicKeyHex; role: MemberRole }>, people: People): NodeMember[] {
  return members.map(({ person, role }) => {
    people.learn(person)
    const { handle, domain } = people.of(person)
    return {
      person,
      role,
      ...(handle === null || domain === null ? {} : { handle, domain }),
      ...(waitsFor(node, person) ? { waiting: true as const } : {}),
    }
  })
}

/** The owner's statements about people that the relay hasn't taken yet, oldest first. */
const waitingGrants = (node: LiveNode): MemberGrant[] => node.state.pending.filter((control): control is MemberGrant => 'role' in control)

/** What each person in the node may do, as the owner last said it: the roster's word, then that of the statements still on their way to the relay. */
export function membersNow(node: LiveNode): Array<{ person: PublicKeyHex; role: MemberRole }> {
  const roles = new Map((node.roster()?.members ?? [{ person: node.state.owner, role: 'edit' as const }]).map(({ person, role }) => [person, role]))
  for (const { subject, role } of waitingGrants(node)) roles.set(subject, role)
  return [...roles].map(([person, role]) => ({ person, role }))
}

/**
 * The time a statement about `person` is signed at: past every one before it. Of two about one person the later holds,
 * their times are whole seconds, and another of the owner's computers may have a clock ahead of this one.
 */
export function timeOver(node: LiveNode, person: PublicKeyHex): number {
  const before = [...node.state.controls.map(({ control }) => control), ...node.state.pending].flatMap((control) => {
    if ('leave' in control) return control.leave.person === person ? [Date.parse(control.leave.left_at) + 1000] : []
    return 'subject' in control && 'issued_at' in control && control.subject === person ? [Date.parse(control.issued_at) + 1000] : []
  })
  return Math.max(node.host.clock(), ...before)
}

/** Queues what the owner says about the node's people, in one write, and sends it. */
function say(node: LiveNode, ...controls: RoomControl[]): void {
  node.state.pending.push(...controls)
  node.save()
  node.host.emit({ kind: 'changed' })
  node.host.pump(node)
}

/** `person` named in the node with `role`, and its content key wrapped for them. False when this computer can't act for the owner now. */
async function grant(node: LiveNode, person: PublicKeyHex, role: MemberRole, people: People): Promise<boolean> {
  const { keys, state, host, document } = node
  // A node shared a moment ago has no roster until the relay takes its open: its first key is the one in use.
  const epoch = node.roster()?.epoch ?? 0
  const epochKey = keys.epochs.get(epoch)
  if (keys.node === null || epochKey === undefined) return false
  const wrap = await host.actor.wrap({ room: state.room, epoch, epochKey, to: person, kind: 'person' })
  // The card their instance answered with goes into the node, so every member reads the name at once.
  const card = people.cardFor(person)
  if (card !== null && !document.members().has(person)) node.writeCard(card)
  // The grant and the wrap are queued in one write: a stop between them would leave a member who can read nothing.
  say(node, makeMemberGrant(keys.node, { person, role, at: timeOver(node, person) }), wrap)
  return true
}

/** What `person` may do in the node, or null for someone who isn't in it, nor on their way in. */
const roleNow = (node: LiveNode, person: PublicKeyHex): MemberRole | null => membersNow(node).find((member) => member.person === person)?.role ?? null

export class Network {
  /** The rooms whose word was turned away while their owner is blocked: the relay says each once a connection, so an unblock takes them up from here. */
  private readonly turnedAway = new Map<PublicKeyHex, Granted>()
  /** The calls that change something, one at a time: a node on its way out is never followed again meanwhile. */
  private line: Promise<unknown> = Promise.resolve()

  constructor(private readonly host: NetworkHost) {}

  /** The nodes shared with this person that aren't open here, with who shared each. One whose document hasn't arrived isn't shown: it has no title yet. */
  requests(): NetworkRequest[] {
    const { nodes, people, ctx } = this.host
    return [...nodes().values()].flatMap((node) => {
      const { state, document } = node
      if (state.waiting !== true || !document.has(state.node)) return []
      people.learn(state.owner)
      const from = people.of(state.owner)
      const name = from.name ?? document.members().get(state.owner)?.profile.name ?? null
      return [{ room: state.room, node: state.node, title: titleOf(ctx().db, node), role: state.role, from: { ...from, name } }]
    })
  }

  /** The relay says someone named this person in a node: its room is followed, unless this person said no to it or to them. */
  granted(word: Granted): void {
    const { people, nodes, follow } = this.host
    if (people.of(word.owner).blocked) this.turnedAway.set(word.room, word)
    else if (!people.declined(word.owner, word.room) && ![...nodes().values()].some((node) => node.room === word.room)) follow(word)
  }

  /** One thing a window asks. A look-up runs beside the others, since it changes nothing and waits for an instance. */
  act(action: NetworkAction): Promise<NetworkAnswer> {
    if (action.do === 'find') return this.host.people.find(action.typed)
    const run = this.line.then(() => this.change(action))
    this.line = run.catch(() => {
      // why: the caller hears the failure; the next call runs all the same.
    })
    return run
  }

  private change(action: Exclude<NetworkAction, { do: 'find' }>): NetworkAnswer | Promise<NetworkAnswer> {
    if (action.do === 'share') return this.share(action)
    if (action.do === 'role') return this.setRole(action)
    if (action.do === 'remove' || action.do === 'leave' || action.do === 'stop') return this.host.end(action)
    return action.do === 'unblock' ? this.unblock(action.person) : this.answer(action)
  }

  private async share({ node: id, person, role }: Extract<NetworkAction, { do: 'share' }>): Promise<NetworkAnswer> {
    const { nodes, people, you } = this.host
    if (person === you) return refused('yourself')
    // Someone met on another instance, before this computer's own moved there: nothing would reach them.
    const { domain } = people.of(person)
    if (domain !== null && !people.isHome(domain)) return refused('elsewhere')
    if (nodes().get(id)?.state.stage !== 'open') {
      const shared = await this.host.share(id)
      if (!shared.ok) return shared
    }
    const node = nodes().get(id)
    if (node === undefined) return refused('failed')
    if (node.keys.node === null) return refused('not-owner')
    if (roleNow(node, person) !== null) return refused('already-member')
    if ((await node.run(() => grant(node, person, role, people))) !== true) return refused('failed')
    people.note(person, { known: true, blocked: false })
    return { ok: true, node: id }
  }

  /** Changes what someone in the node may do. Said again as it stands, it says nothing. */
  private async setRole({ node: id, person, role }: Extract<NetworkAction, { do: 'role' }>): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null || person === node.state.owner) return refused('not-owner')
    const done = await node.run(() => {
      const seed = node.keys.node
      const now = roleNow(node, person)
      if (seed === null || now === null) return Promise.resolve(false)
      if (now !== role) say(node, makeMemberGrant(seed, { person, role, at: timeOver(node, person) }))
      return Promise.resolve(true)
    })
    return done === true ? { ok: true, node: id } : refused('not-found')
  }

  private unblock(person: PublicKeyHex): NetworkAnswer {
    this.host.people.note(person, { blocked: false })
    for (const word of [...this.turnedAway.values()].filter(({ owner }) => owner === person)) {
      this.turnedAway.delete(word.room)
      this.granted(word)
    }
    return DONE
  }

  /** This person's word on a node that waits. */
  private async answer({ do: word, room }: Extract<NetworkAction, { do: 'accept' | 'decline' | 'block' }>): Promise<NetworkAnswer> {
    const node = [...this.host.nodes().values()].find((held) => held.room === room && held.state.waiting === true)
    if (node === undefined) return refused('not-found')
    return word === 'accept' ? this.accept(node) : this.refuse(node, word)
  }

  private async accept(node: LiveNode): Promise<NetworkAnswer> {
    const { people, changed } = this.host
    const { owner } = node.state
    people.note(owner, { known: true, blocked: false })
    await this.open(node)
    changed()
    // A block of the node's id that is something else here already leaves it waiting to land; the next start tries again.
    if (node.state.stage !== 'open') return refused('failed')
    return { ok: true, node: node.id }
  }

  /** A node that waited opened here: its rows are made in the index, and its owner's Aleph is told. */
  async open(node: LiveNode): Promise<void> {
    await node.run(async () => {
      delete node.state.waiting
      // This person's own name goes in, as they sign it: their instance may have no card of theirs to give the owner.
      const card = node.host.actor.card()
      if (card !== null && node.state.role === 'edit' && !node.document.members().has(card.profile.author)) node.writeCard(card)
      node.save()
      await node.host.land(node)
      node.host.pump(node)
    })
    sayHere(node, sendPresence)
  }

  private async refuse(node: LiveNode, word: 'decline' | 'block'): Promise<NetworkAnswer> {
    const { people, drop, changed } = this.host
    const { owner, room } = node.state
    const name = people.of(owner).name ?? node.document.members().get(owner)?.profile.name ?? null
    if (word === 'decline') people.decline(owner, room, true)
    else {
      // Everything of theirs that waits goes with it, and comes back if they are unblocked.
      people.note(owner, { blocked: true, known: false, name })
      for (const other of [...this.host.nodes().values()].filter((held) => held.state.waiting === true && held.state.owner === owner)) {
        this.turnedAway.set(other.room, { type: 'granted', room: other.room, node: other.id, owner })
        if (other !== node) await drop(other)
      }
    }
    await drop(node)
    changed()
    return DONE
  }

  /** Nodes that wait and no longer should, as a workspace opens or its index is read again: one another computer of this person's accepted opens, and one it refused goes. */
  async settle(isAccepted: (node: LiveNode) => boolean): Promise<void> {
    const { nodes, people, drop } = this.host
    for (const node of [...nodes().values()].filter((held) => held.state.waiting === true)) {
      if (isAccepted(node)) await this.open(node)
      else if (people.of(node.state.owner).blocked || people.declined(node.state.owner, node.room)) await drop(node)
    }
  }
}
