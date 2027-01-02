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

import { makeMemberGrant } from '@aleph/identity'
import { type MemberRole, type NetworkAction, type NetworkAnswer, type NetworkFailure, type NetworkRequest, type PublicKeyHex } from '@aleph/shared'
import type { InboxReader, Invited } from './inbox-reader.js'
import { linkOf, resetLink, type LinkChoice } from './link-open.js'
import type { LiveNode } from './node.js'
import { membersNow, namedRole, say, signedNext } from './owner-word.js'
import type { People } from './people.js'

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
  /** Why a link can't open now: this person's instance can't serve it, or `node`'s relay is away. Null where it can. Asked before a node is shared for its link. */
  cantLink: (node: LiveNode | undefined) => Promise<NetworkFailure | null>
  /** Opens, closes or resets a node's link (`link-open.ts`). */
  link: (node: LiveNode, choice: LinkChoice) => Promise<NetworkAnswer>
  /** Resolves once both servers have what the owner last said of the link. */
  linkSettled: (node: LiveNode) => Promise<void>
  /** Releases a node's changes to whoever reads it by its link (`link-open.ts`). */
  release: (node: LiveNode) => Promise<NetworkAnswer>
  /** Opens the node a private link is for, or with `here` only one that is here (`link-arrive.ts`). */
  openLink: (link: string, here: boolean) => Promise<NetworkAnswer>
  changed: () => void
}

const DONE: NetworkAnswer = { ok: true }
const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

/** `person` named in the node with `role`, and its content key wrapped for them. False when this computer can't act for the owner now. */
async function grant(node: LiveNode, person: PublicKeyHex, role: MemberRole, people: People): Promise<boolean> {
  const { keys, state, host, document } = node
  // The key is the one of the epoch this computer last started, which may still wait for the relay with the removal
  // that started it: a wrap of the epoch before would give the person a key no record is sealed under from then on.
  // A node shared a moment ago has its open waiting too, and its first key is the one in use.
  const epoch = node.said()?.epoch ?? 0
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
   * So do a yes and a link, which wait for a relay and for the node's rows: sharing another node meanwhile waits for neither.
   */
  act(action: NetworkAction): Promise<NetworkAnswer> {
    if (action.do === 'find') return this.host.people.find(action.typed)
    if (action.do === 'accept') return this.accept(action)
    if (action.do === 'look') return this.look()
    if (action.do === 'open-link') return this.openLink(action.link, action.here === true)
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

  /** A link opened, and the windows told of what it changed: who its owner is, and a node that waits for its relay. */
  private openLink(link: string, here: boolean): Promise<NetworkAnswer> {
    return this.host.openLink(link, here).finally(() => {
      if (!here) this.host.changed()
    })
  }

  private change(action: Exclude<NetworkAction, { do: 'find' | 'look' | 'open-link' }>): NetworkAnswer | Promise<NetworkAnswer> {
    if (action.do === 'share') return this.share(action)
    if (action.do === 'role') return this.setRole(action)
    if (action.do === 'link') return this.setLink(action)
    if (action.do === 'release') return this.release(action.node)
    if (action.do === 'copy-link') return this.copyLink(action.node)
    if (action.do === 'remove' && action.reset === true) return this.removeAndReset(action)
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

  /**
   * The link is reset first, in the same turn as the removal, so that no key of the node's is sealed for the link
   * that the person may have kept. Someone who came by that link is out with it.
   */
  private async removeAndReset(action: Extract<NetworkAction, { do: 'remove' }>): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(action.node)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null || action.person === node.state.owner) return refused('not-owner')
    if ((await resetLink(node, action.person)) === null) return refused('failed')
    const answer = roleNow(node, action.person) === null ? { ok: true as const, node: node.id } : await this.end(action)
    await this.host.linkSettled(node)
    return answer
  }

  /** The owner's choice of who the node's link lets in. A node that isn't shared yet is shared first, since the link is a shared node's. */
  private async setLink({ node: id, to, keep, reset }: Extract<NetworkAction, { do: 'link' }>): Promise<NetworkAnswer> {
    const why = to === 'people' ? null : await this.host.cantLink(this.host.nodes().get(id))
    if (why !== null) return refused(why)
    if (this.host.nodes().get(id)?.state.stage !== 'open') {
      if (to === 'people') return refused('not-shared')
      const shared = await this.host.share(id)
      if (!shared.ok) return shared
    }
    const node = this.host.nodes().get(id)
    return node === undefined ? refused('failed') : this.host.link(node, { to, keep, reset: reset === true })
  }

  /** The owner gives whoever reads by the link the node as it is now, which both servers are needed for. */
  private async release(id: string): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-shared')
    const why = await this.host.cantLink(node)
    return why === null ? this.host.release(node) : refused(why)
  }

  private async copyLink(id: string): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null) return refused('not-owner')
    const self = await this.host.people.self()
    const link = self === null ? null : linkOf(node, self)
    return link === null ? refused(self === null ? 'own-instance-away' : 'not-owner') : { ok: true, node: id, link }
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
      const stands = node.said()?.members.find((member) => member.person === person)
      if (seed === null || stands === undefined) return Promise.resolve(false)
      // The grant names the one it changes, so a leave of that one gives this one up too (`rosterOf`).
      if (namedRole(stands) !== role) say(node, makeMemberGrant(seed, { person, role, changes: stands.seq, ...signedNext(node) }))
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
