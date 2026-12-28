// The calls the Share window and Network make (docs/plans/network.md): each
// `NetworkAction` carried out on the live nodes, and what they are shown of
// the people and of the nodes that wait in Requests. `network.ts` makes the
// documents; this file decides who may ask for them, and what a node that
// ends leaves behind.

import type { MemberRole, NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, NodeAudience, NodesApart, PublicKeyHex } from '@aleph/shared'
import { originOf, plainInline } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { forgetShared } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { compactUnwritten } from '../org-sync/compact.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import { blockLabel } from '../services/code-blocks.js'
import { createPlacement } from '../services/placement-edits.js'
import { pasteRows } from '../services/paste-rows.js'
import { positionAfterLast } from '../services/positions.js'
import { duplicateText } from '../services/rows-clipboard.js'
import { asSharing } from '../services/shared-guard.js'
import { labelsOf } from './projection.js'
import type { LiveNode } from './node.js'
import { linkOf, resetLink } from './node-duties.js'
import { publicNodesOf } from './following.js'
import { grant, leave, remove, setRole } from './network.js'
import type { People } from './people.js'
import { sayHere } from './accepted.js'

/** What the calls read of the service. */
export interface NetworkHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  ctx: () => Ctx
  people: People
  you: PublicKeyHex
  /** A node that waited was accepted: its rows are made in the index. */
  land: (node: LiveNode) => Promise<void>
  /** A node leaves this computer: it stops, and it is forgotten. */
  drop: (node: LiveNode) => Promise<void>
  asNoWindow: <T>(fn: () => T) => T
  /** Takes up what `person` shared while they were blocked. */
  unblocked: (person: PublicKeyHex) => void
  changed: () => void
}

const done: NetworkAnswer = { ok: true }
const failed = (reason: Extract<NetworkAnswer, { ok: false }>['reason']): NetworkAnswer => ({ ok: false, reason })

/** Whether the outline holds the shared node `id` anywhere but under the Shared node. */
export function isPlaced(db: Database, id: string): boolean {
  return statement(db, `SELECT 1 FROM placements WHERE block_id = ? AND parent_id IS NOT ? LIMIT 1`).get(id, SHARED_BLOCK_ID) !== undefined
}

/** The node's name as plain text, from its document. */
export function titleOf(db: Database, node: LiveNode): string {
  const line = (node.document.rowContent(node.id, labelsOf(db)) ?? '').split('\n')[0] ?? ''
  return plainInline(line).trim()
}

/** The rows of the shared node `id` out of the index, with every place of theirs. */
function dropRows(ctx: Ctx, id: string): void {
  const { db } = ctx
  asSharing(db, () => {
    const ids = statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id = ?', { pluck: true }).all(id) as string[]
    compactUnwritten(db, ids)
    fillSharedBlocks(db)
    statement(db, 'DELETE FROM shared_nodes WHERE node_id = ?').run(id)
    statement(db, 'DELETE FROM shared_rooms WHERE node_id = ?').run(id)
    forgetShared(db)
  })
  ctx.requestOrgSync()
}

/** Whether this person typed in the node on this computer. */
function wroteIn(node: LiveNode): boolean {
  const counters = node.document.counters()
  return Object.keys(node.state.own).some((peer) => (counters.get(peer) ?? 0) > 0)
}

type PersonAction = Extract<NetworkAction, { do: 'find' | 'public' | 'seen' | 'follow' | 'unblock' }>

/**
 * What is asked or noted of a person alone: who a handle names, whether they are followed, what they made public and what
 * of it was opened. It needs no key of this person's own (rule 26), so someone with nothing set up can follow and read.
 */
async function aboutPerson(people: People, you: PublicKeyHex | null, action: PersonAction): Promise<NetworkAnswer> {
  if (action.do === 'find') return people.find(action.typed, you)
  if (action.do === 'public') {
    const reading = people.reading(action.person)
    const nodes = reading === null ? null : await publicNodesOf(reading.client, action.person, reading.seen)
    return nodes === null ? failed('unreachable') : { ok: true, nodes }
  }
  if (action.do === 'unblock') people.note(action.person, { blocked: false })
  else if (action.do === 'follow') people.note(action.person, action.on ? { following: true, blocked: false } : { following: false })
  else people.note(action.person, { seen: { ...people.reading(action.person)?.seen, [action.node]: action.at } })
  return done
}

/** What works with no key open: what is asked of a person, and nothing of a shared node. */
export async function withoutKey(people: People | null, action: NetworkAction): Promise<NetworkAnswer> {
  const alone = action.do === 'find' || action.do === 'public' || action.do === 'seen' || action.do === 'follow' || action.do === 'unblock'
  return people !== null && alone ? aboutPerson(people, null, action) : failed('off')
}

export class Network {
  constructor(private readonly host: NetworkHost) {}

  /** The nodes that wait for this person's word, with who shared each. */
  requests(): NetworkRequest[] {
    return [...this.host.nodes().values()].flatMap((node) => {
      const { state } = node
      if (state.waiting !== true || state.ended !== undefined || !node.document.has(state.node)) return []
      const card = node.document.members().get(state.owner)
      const from: NetworkPerson = this.host.people.of(state.owner)
      return [
        {
          room: state.room,
          node: state.node,
          title: titleOf(this.host.ctx().db, node),
          role: state.role,
          from: { ...from, name: card?.profile.name ?? from.name },
        },
      ]
    })
  }

  async act(action: NetworkAction): Promise<NetworkAnswer> {
    if (action.do === 'accept' || action.do === 'decline' || action.do === 'block') return this.answer(action.do, action.room)
    if (!('node' in action) || action.do === 'seen') return this.person(action)
    const node = this.host.nodes().get(action.node)
    if (node === undefined) return failed('not-found')
    if (action.do === 'leave') return this.leave(node)
    if (action.do === 'forget') return this.forget(node)
    if (action.do === 'place') return this.place(node, action.under, action.position)
    if (action.do === 'copy') return this.copy(node, action.under)
    if (action.do === 'apart') return { ok: true, apart: this.apart(node) }
    if (node.keys.node === null) return failed('not-owner')
    if (action.do === 'link') return this.link(node)
    if (action.do === 'release') return this.release(node)
    if (action.do === 'audience') return this.audience(node, action.audience, action.keep)
    return (await node.run(() => this.members(node, action))) === true ? done : failed('failed')
  }

  private async person(action: PersonAction): Promise<NetworkAnswer> {
    const answer = await aboutPerson(this.host.people, this.host.you, action)
    if (action.do === 'unblock' || (action.do === 'follow' && action.on)) this.host.unblocked(action.person)
    return answer
  }

  /** The owner's word on who is in the node. */
  private async members(node: LiveNode, action: Extract<NetworkAction, { do: 'share' | 'role' | 'remove' | 'stop' }>): Promise<boolean> {
    if (action.do === 'stop') {
      const others = (node.roster()?.members ?? []).map((member) => member.person).filter((person) => person !== this.host.you)
      return others.length === 0 || remove(node, others)
    }
    if (action.do === 'share') return this.share(node, action.person, action.role)
    this.named(node, action.person)
    if (action.do === 'remove') node.state.accepted = node.state.accepted?.filter((held) => held !== action.person) ?? []
    if (action.do === 'role') return setRole(node, action.person, action.role)
    if (action.reset && !(await resetLink(node))) return false
    return remove(node, [action.person])
  }

  private async share(node: LiveNode, person: PublicKeyHex, role: MemberRole): Promise<boolean> {
    // The handle was looked up when it was typed: the card goes into the node, so every member sees the name at once.
    const card = this.host.people.cardFor(person)
    if (!(await grant(node, person, role, card))) return false
    this.named(node, person)
    this.host.people.note(person, { known: true, blocked: false })
    return true
  }

  /** The node's one link, which names its page under the owner's handle. */
  private async link(node: LiveNode): Promise<NetworkAnswer> {
    const own = await this.host.people.own(this.host.you)
    if (own === null) return failed('no-account')
    const link = await node.run(() => linkOf(node, `${originOf(own.domain)}/@${own.handle}/${node.id}`))
    return link === null ? failed('failed') : { ok: true, link }
  }

  /**
   * Who else can open the node. Everyone in it is told, since it is written in the node's own document. The people who came
   * by the link follow what it gives now, unless `keep` names them in the node as they are (rule 5).
   */
  private async audience(node: LiveNode, audience: NodeAudience, keep: boolean): Promise<NetworkAnswer> {
    const { document, state } = node
    const ran = await node.run(async () => {
      if (document.audience() === audience) return true
      const byLink = this.byLink(node)
      if (keep) state.byLink = []
      else if (audience === 'link-edit' || audience === 'link-view') {
        for (const { person } of byLink) setRole(node, person, audience === 'link-edit' ? 'edit' : 'view')
      } else if (byLink.length > 0) {
        const out = byLink.map((member) => member.person)
        if (!(await remove(node, out))) return false
      }
      this.tell(node, () => {
        if (keep) for (const { person } of byLink) document.name(person)
        document.setAudience(audience)
        // The first release is the node as it stands when the link starts to give it.
        if (audience === 'link-view') document.makeRelease(node.host.clock())
      })
      return true
    })
    this.host.changed()
    return ran ? done : failed('failed')
  }

  /** Something the owner says in the node's own document, to everyone in it. */
  private tell(node: LiveNode, say: () => void): void {
    const { document, state } = node
    const before = document.version()
    say()
    document.save()
    node.save()
    node.show(document.updatesSince(before), null)
    node.unsent.note([document.peer], document.counters(), state.own)
    node.host.pump(node)
  }

  /** What the node reads now is what whoever reads by the link has from now on. */
  private async release(node: LiveNode): Promise<NetworkAnswer> {
    const ran = await node.run(async () => {
      this.tell(node, () => {
        node.document.makeRelease(node.host.clock())
      })
      return Promise.resolve(true)
    })
    this.host.changed()
    return ran ? done : failed('failed')
  }

  /** The owner said something of `person` by name: how they came no longer decides what they may do. */
  private named(node: LiveNode, person: PublicKeyHex): void {
    if (node.state.byLink?.includes(person) !== true) return
    node.state.byLink = node.state.byLink.filter((held) => held !== person)
    this.tell(node, () => {
      node.document.name(person)
    })
  }

  /** The members who came by the node's link and were never named. */
  private byLink(node: LiveNode): Array<{ person: PublicKeyHex; role: MemberRole }> {
    return (node.roster()?.members ?? []).filter((member) => node.state.byLink?.includes(member.person) === true)
  }

  /** The person's word on a node that waits in Requests. */
  private async answer(word: 'accept' | 'decline' | 'block', room: PublicKeyHex): Promise<NetworkAnswer> {
    const node = [...this.host.nodes().values()].find((held) => held.state.room === room)
    if (node === undefined) return failed('not-found')
    const { owner } = node.state
    if (word === 'accept') {
      delete node.state.waiting
      node.save()
      this.host.people.note(owner, { known: true, blocked: false })
      await node.run(() => this.host.land(node))
      sayHere(node)
      this.host.changed()
      return { ok: true, node: node.id }
    }
    if (word === 'block')
      this.host.people.note(owner, {
        blocked: true,
        known: false,
        following: false,
        name: node.document.members().get(owner)?.profile.name ?? this.host.people.of(owner).name,
      })
    // The owner is told of neither: to them it hasn't been accepted yet (rule 22).
    this.host.people.refuse({ type: 'granted', room, node: node.id, owner }, word)
    await this.host.drop(node)
    this.host.changed()
    return done
  }

  /** The person leaves a node of someone else's. What they placed or wrote in stays with them, as it is now. */
  private async leave(node: LiveNode): Promise<NetworkAnswer> {
    if (node.state.owner === this.host.you) return failed('failed')
    const left = await node.run(() => leave(node))
    if (left !== true) return failed('failed')
    node.end()
    return done
  }

  /** A node that ended taken off this computer. */
  private async forget(node: LiveNode): Promise<NetworkAnswer> {
    if (node.state.ended === undefined) return failed('failed')
    await this.letGo(node)
    return done
  }

  private async letGo(node: LiveNode): Promise<void> {
    const ctx = this.host.ctx()
    this.host.asNoWindow(() => {
      dropRows(ctx, node.id)
    })
    await this.host.drop(node)
    this.host.changed()
  }

  /** A node the owner stopped sharing with this person, or that they left: kept where they placed it or wrote in it, and gone otherwise (rule 20). */
  async ended(node: LiveNode): Promise<void> {
    if (node.state.stage === 'open' && (isPlaced(this.host.ctx().db, node.id) || wroteIn(node))) return
    await this.letGo(node)
  }

  /** The node given a place in the outline: a link line under `under`, or on today's page for ''. A page that holds it already is left as it is. */
  private place(node: LiveNode, under: string, position?: string): NetworkAnswer {
    const ctx = this.host.ctx()
    const parent = under === '' ? getOrCreateToday(ctx).dayId : under
    if (statement(ctx.db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(node.id, parent) === undefined) {
      this.host.asNoWindow(() => {
        createPlacement(ctx, node.id, parent, position ?? positionAfterLast(ctx.db, parent))
      })
    }
    this.host.changed()
    return { ok: true, node: node.id }
  }

  /**
   * The rows the node's document lists and doesn't hold: a row that lives elsewhere, a node shared by itself, a row with a
   * tag, whose home is the Library. For its owner, all of them, by name. For anyone else, the ones they don't have.
   */
  private apart({ document, id, state }: LiveNode): NodesApart {
    const { db } = this.host.ctx()
    const name = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
    const names = new Map<string, string | undefined>()
    const walk = new Set([id])
    for (const parent of walk) {
      for (const { b } of document.children(parent)) {
        if (!document.has(b)) names.set(b, name.get(b) as string | undefined)
        else walk.add(b)
      }
    }
    const theirs = state.owner !== this.host.you
    const out = [...names.values()].filter((content) => !theirs || content === undefined)
    const labels = out.flatMap((content) => (content === undefined ? [] : [blockLabel(content, null)]))
    return { count: out.length, labels: labels.slice(0, 3) }
  }

  /** A copy of the node's rows under `under`, or on today's page for '': the person's own from then on, and never updated (rule 16). */
  private copy(node: LiveNode, under: string): NetworkAnswer {
    const ctx = this.host.ctx()
    const placementId = statement(ctx.db, 'SELECT id FROM placements WHERE block_id = ? LIMIT 1', { pluck: true }).get(node.id) as string | undefined
    if (placementId === undefined) return failed('not-found')
    const payload = duplicateText(ctx, [{ placementId, blockId: node.id }])
    const parentId = under === '' ? getOrCreateToday(ctx).dayId : under
    this.host.asNoWindow(() => pasteRows(ctx, { target: { kind: 'end', parentId }, payload: JSON.stringify(payload), text: '' }))
    this.host.changed()
    return done
  }
}
