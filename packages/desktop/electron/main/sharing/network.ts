// What the Share window and Network ask of a shared node's people
// (docs/plans/network.md, rules 3, 13, 22 and 25; docs/plans/network-1-people.md,
// steps 1a.3 and 1a.4): the owner names someone, and on the other side the
// person it was shared with answers.
//
// Naming someone needs nobody's Aleph but the owner's: the node's key grants
// them their role, and the content key is wrapped for their own key at once.
// What tells them is an invitation left in their inbox, on the instance their
// handle is on (`inbox-sender.ts`). Someone who goes by no handle has no
// inbox, and is reached with an invitation link.
//
// A node someone shared with this person is an invitation in their inbox until
// they answer (`inbox-reader.ts`): its title and who shares it are in the
// invitation, so nothing of the node is on this computer before the yes.
// Accepting follows its room and makes its rows in the index, in no place
// (`arrival.ts`, `landJoin`; docs/plans/network.md, rule 13): it shows in
// Network, and no file holds it until this person places it
// (`../services/shared-placed.ts`). Declining deletes the invitation, which
// holds on each of their computers. Blocking the sender hides everything they
// sent: each invitation is held back and deleted from the inbox, and shows
// again once they are unblocked (`inbox-held.ts`).
//
// Changing what someone may do is one more statement about them, signed like
// the first (step 1d) and numbered above it, so the later word holds however
// close the two are in time. It takes no new content key, since they go on
// reading: from its place in the room's log on, the relay and every member's
// Aleph refuse what someone who can view writes. Taking a person out of a
// node, leaving one and stopping its sharing are `endings.ts`'s (SN4 step 3).

import { makeMemberGrant, nextSeq } from '@aleph/identity'
import {
  addressOf,
  plainInline,
  type MemberRole,
  type NetworkAction,
  type NetworkAnswer,
  type NetworkFailure,
  type NetworkRequest,
  type PublicKeyHex,
  type RoomControl,
  type NodeMember,
  type SharedNodeDetails,
} from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { waitsFor } from './accepted.js'
import type { InboxReader, Invited } from './inbox-reader.js'
import type { LiveNode } from './node.js'
import type { People } from './people.js'
import { labelsOf } from './projection.js'

/** This person's word on a node someone shared with them. */
type Word = Extract<NetworkAction, { from: PublicKeyHex }>

/** What ends someone's time in a node, or the node's sharing, a held stop let go or taken back, and the answer to the notice that one ended. */
export type EndingAction = Extract<NetworkAction, { do: 'remove' | 'leave' | 'stop' | 'release-stop' | 'take-back-stop' | 'told' }>

const ENDINGS: ReadonlySet<NetworkAction['do']> = new Set(['remove', 'leave', 'stop', 'release-stop', 'take-back-stop', 'told'])
const isEnding = (action: NetworkAction): action is EndingAction => ENDINGS.has(action.do)

/** What the calls need of the service that holds the nodes. */
export interface NetworkHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  people: People
  /** The person this computer acts for. */
  you: PublicKeyHex
  /** Shares a node of this person's that isn't shared yet. */
  share: (node: string) => Promise<{ ok: true } | { ok: false; reason: NetworkFailure }>
  /** This person's inbox, as this computer read it. */
  inbox: Pick<InboxReader, 'requests' | 'find' | 'decline' | 'look' | 'away' | 'blocked'>
  /** Brings the node an invitation names to this computer (`arrival.ts`). */
  take: (invited: Invited) => Promise<NetworkAnswer>
  /** The owner named `person`, whose inbox is on `domain`, in `node`: an invitation is owed (`inbox-sender.ts`). */
  invite: (node: LiveNode, person: PublicKeyHex, domain: string) => void
  /** Who is in `node` changed: its invitations are brought in line. */
  invited: (node: LiveNode) => void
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

/**
 * That everyone can view `node`, as its owner said it, with the public page's address: the handle is read from the
 * owner's own claim on that instance, since the log holds none, and the address is null until one is known.
 */
export function shownAudience(node: LiveNode, people: People): Pick<SharedNodeDetails, 'everyone'> {
  const domain = node.roster()?.everyone?.domain
  if (domain === undefined) return {}
  const owner = people.of(node.state.owner)
  return { everyone: { address: owner.handle === null || owner.domain !== domain ? null : addressOf(domain, owner.handle, node.id) } }
}

/**
 * What each person in the node may do, as the owner last said it: the roster of the room's log and of the statements
 * still on their way to the relay, placed by their numbers. Someone whose removal waits is no member here.
 */
export function membersNow(node: LiveNode): Array<{ person: PublicKeyHex; role: MemberRole }> {
  const { state, host } = node
  const said = node.rosters.said(state.room, state.controls, state.pending, host.removals())
  return (said?.members ?? [{ person: state.owner, role: 'edit' as const }]).map(({ person, role }) => ({ person, role }))
}

/**
 * The number and the time the node's key signs its next statement with. The number is above every one this computer
 * knows for the room, in the log it heard and among the statements it signed that still wait: of two statements about
 * one person the higher number holds, so two changes of one second have an order, and a clock that runs ahead on
 * another of the owner's computers changes nothing (docs/formats/shared-node.md, The numbers of the node's key).
 */
export const signedNext = (node: LiveNode): { seq: number; at: number } => ({ seq: nextSeq(node.roster(), node.state.pending), at: node.host.clock() })

/** Queues what the owner says about the node, in one write, and sends it. */
export function say(node: LiveNode, ...controls: RoomControl[]): void {
  node.state.pending.push(...controls)
  node.save()
  node.host.emit({ kind: 'changed' })
  node.host.pump(node)
}

/** `person` named in the node with `role`, and its content key wrapped for them. False when this computer can't act for the owner now. */
async function grant(node: LiveNode, person: PublicKeyHex, role: MemberRole, people: People): Promise<boolean> {
  const { keys, state, host, document } = node
  // The key is the one of the epoch this computer last started, which may still wait for the relay with the removal
  // that started it: a wrap of the epoch before would give the person a key no record is sealed under from then on.
  // A node shared a moment ago has its open waiting too, and its first key is the one in use.
  const epoch = node.rosters.said(state.room, state.controls, state.pending, host.removals())?.epoch ?? 0
  const epochKey = keys.epochs.get(epoch)
  if (keys.node === null || epochKey === undefined) return false
  const wrap = await host.actor.wrap({ room: state.room, epoch, epochKey, to: person, kind: 'person' })
  // The card their instance answered with goes into the node, so every member reads the name at once.
  const card = people.cardFor(person)
  if (card !== null && !document.members().has(person)) node.writeCard(card)
  // The grant and the wrap are queued in one write: a stop between them would leave a member who can read nothing.
  say(node, makeMemberGrant(keys.node, { person, role, ...signedNext(node) }), wrap)
  return true
}

/** What `person` may do in the node, or null for someone who isn't in it, nor on their way in. */
const roleNow = (node: LiveNode, person: PublicKeyHex): MemberRole | null => membersNow(node).find((member) => member.person === person)?.role ?? null

export class Network {
  /** The calls that change something, one at a time: a node on its way out is never followed again meanwhile. */
  private line: Promise<unknown> = Promise.resolve()
  /** The rooms this person accepted whose node is on its way: a second yes waits for the first one's answer. */
  private readonly accepting = new Map<PublicKeyHex, Promise<NetworkAnswer>>()

  constructor(private readonly host: NetworkHost) {}

  /** The nodes shared with this person that wait for their word, with who shared each. */
  requests(): NetworkRequest[] {
    return this.host.inbox.requests()
  }

  /**
   * One thing a window asks. A look-up runs beside the others, since it changes nothing and waits for an instance.
   * So does a yes, which waits for a relay and for the node's rows: sharing another node meanwhile waits for neither.
   */
  act(action: NetworkAction): Promise<NetworkAnswer> {
    if (action.do === 'find') return this.host.people.find(action.typed)
    if (action.do === 'accept') return this.accept(action)
    if (action.do === 'look') return this.look()
    const run = this.line.then(() => this.change(action))
    this.line = run.catch(() => {
      // why: the caller hears the failure; the next call runs all the same.
    })
    return run
  }

  /** The inbox read for a window that shows Network, which answers with the instance whose inbox that read couldn't read, if any. */
  private async look(): Promise<NetworkAnswer> {
    await this.host.inbox.look()
    const away = this.host.inbox.away()
    return away === null ? DONE : { ok: true, inboxAway: away }
  }

  private change(action: Exclude<NetworkAction, { do: 'find' | 'look' }>): NetworkAnswer | Promise<NetworkAnswer> {
    if (action.do === 'share') return this.share(action)
    if (action.do === 'role') return this.setRole(action)
    if (isEnding(action)) return this.end(action)
    if (action.do === 'unblock') return this.unblock(action.person)
    return action.do === 'accept' ? this.accept(action) : this.refuse(action, action.do)
  }

  /** An ending, after which the invitation of someone taken out is taken back. */
  private async end(action: EndingAction): Promise<NetworkAnswer> {
    const answer = await this.host.end(action)
    const node = this.host.nodes().get(action.node)
    if (action.do === 'remove' && node !== undefined) this.host.invited(node)
    return answer
  }

  private async share({ node: id, person, role }: Extract<NetworkAction, { do: 'share' }>): Promise<NetworkAnswer> {
    const { nodes, people, you } = this.host
    if (person === you) return refused('yourself')
    const held = nodes().get(id)
    if (held?.state.stage === 'open' && held.keys.node === null) return refused('not-owner')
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
    // The invitation goes to the inbox on the instance their handle is on; someone with no handle has none.
    const { domain } = people.of(person)
    if (domain !== null) this.host.invite(node, person, domain)
    return { ok: true, node: id }
  }

  /** Changes what someone in the node may do. Said again as it stands, it says nothing. */
  private async setRole({ node: id, person, role }: Extract<NetworkAction, { do: 'role' }>): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null || person === node.state.owner) return refused('not-owner')
    const done = await node.run(() => {
      const seed = node.keys.node
      const { state, host } = node
      const stands = node.rosters.said(state.room, state.controls, state.pending, host.removals())?.members.find((member) => member.person === person)
      if (seed === null || stands === undefined) return Promise.resolve(false)
      // The grant names the one it changes, so a leave of that one gives this one up too (`rosterOf`).
      if (stands.role !== role) say(node, makeMemberGrant(seed, { person, role, changes: stands.seq, ...signedNext(node) }))
      return Promise.resolve(true)
    })
    return done === true ? { ok: true, node: id } : refused('not-found')
  }

  /** What they sent before the block and while it stood was held back, and shows again. */
  private unblock(person: PublicKeyHex): NetworkAnswer {
    this.host.people.note(person, { blocked: false })
    this.host.inbox.blocked()
    this.host.changed()
    return DONE
  }

  /** This person's yes to a node someone shared with them. They know its sender from then on (rule 22). */
  private accept({ room, from }: Word): Promise<NetworkAnswer> {
    const { inbox, people, take, changed } = this.host
    const running = this.accepting.get(room)
    if (running !== undefined) return running
    const invited = inbox.find(room, from)
    if (invited === null) return Promise.resolve(refused('not-found'))
    const run = take(invited)
      .then((answer) => {
        if (answer.ok) people.note(from, { known: true, blocked: false, name: people.of(from).name ?? invited.name })
        return answer
      })
      .finally(() => {
        this.accepting.delete(room)
        changed()
      })
    this.accepting.set(room, run)
    return run
  }

  /** This person's no: to one node, whose invitation is deleted, or to its sender, whose invitations are held back and deleted, and hidden while the block stands. */
  private refuse({ room, from }: Word, word: 'decline' | 'block'): NetworkAnswer {
    const { inbox, people, changed } = this.host
    const invited = inbox.find(room, from)
    if (invited === null) return refused('not-found')
    if (word === 'decline') inbox.decline(invited)
    else {
      people.note(from, { blocked: true, known: false, name: people.of(from).name ?? invited.name })
      inbox.blocked()
    }
    changed()
    return DONE
  }
}
