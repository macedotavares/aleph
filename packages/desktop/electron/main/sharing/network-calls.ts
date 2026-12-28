// The calls the Share window and Network make (docs/plans/network.md): each
// `NetworkAction` carried out on the live nodes, and what they are shown of
// the people and of the nodes that wait in Requests. `network.ts` makes the
// documents; this file decides who may ask for them, and what a node that
// ends leaves behind.

import type { MemberRole, NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, NodeAudience, PublicKeyHex } from '@aleph/shared'
import { originOf, plainInline } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { compactUnwritten } from '../org-sync/compact.js'
import { fillSharedBlocks } from '../org-sync/shared-blocks.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { labelsOf } from './projection.js'
import type { LiveNode } from './node.js'
import { linkOf } from './node-duties.js'
import { publicNodesOf } from './following.js'
import { grant, leave, remove, setRole } from './network.js'
import type { People } from './people.js'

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
  })
  ctx.requestOrgSync()
}

/** Whether this person typed in the node on this computer. */
function wroteIn(node: LiveNode): boolean {
  const counters = node.document.counters()
  return Object.keys(node.state.own).some((peer) => (counters.get(peer) ?? 0) > 0)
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
    if (action.do === 'find') {
      const found = await this.host.people.find(action.typed, this.host.you)
      return found.ok ? { ok: true, person: found.person } : found
    }
    if (action.do === 'public') return this.publicNodes(action.person)
    if (action.do === 'seen') {
      const { seen } = this.host.people.reading(action.person) ?? { seen: {} }
      this.host.people.note(action.person, { seen: { ...seen, [action.node]: action.at } })
      return done
    }
    if (action.do === 'follow') {
      this.host.people.note(action.person, { following: action.on })
      return done
    }
    if ('room' in action) return this.answer(action.do, action.room)
    const node = this.host.nodes().get(action.node)
    if (node === undefined) return failed('not-found')
    if (action.do === 'leave') return this.leave(node)
    if (action.do === 'forget') return this.forget(node)
    if (action.do === 'place') return this.place(node, action.under)
    if (node.keys.node === null) return failed('not-owner')
    if (action.do === 'link') return this.link(node)
    if (action.do === 'audience') return this.audience(node, action.audience)
    const ran = await node.run(async () => {
      if (action.do === 'share') return this.share(node, action.person, action.role)
      if (action.do === 'role') return setRole(node, action.person, action.role)
      if (action.do === 'remove') return remove(node, [action.person])
      const others = (node.roster()?.members ?? []).map((member) => member.person).filter((person) => person !== this.host.you)
      return others.length === 0 || remove(node, others)
    })
    return ran === true ? done : failed('failed')
  }

  /** What someone made public, the latest first. */
  private async publicNodes(person: PublicKeyHex): Promise<NetworkAnswer> {
    const reading = this.host.people.reading(person)
    const nodes = reading === null ? null : await publicNodesOf(reading.client, person, reading.seen)
    return nodes === null ? failed('unreachable') : { ok: true, nodes }
  }

  private async share(node: LiveNode, person: PublicKeyHex, role: MemberRole): Promise<boolean> {
    // The handle was looked up when it was typed: the card goes into the node, so every member sees the name at once.
    const card = this.host.people.cardFor(person)
    if (!(await grant(node, person, role, card))) return false
    this.host.people.note(person, { known: true })
    return true
  }

  /** The node's one link, which names its page under the owner's handle. */
  private async link(node: LiveNode): Promise<NetworkAnswer> {
    const own = await this.host.people.own(this.host.you)
    if (own === null) return failed('no-account')
    const link = await node.run(() => linkOf(node, `${originOf(own.domain)}/@${own.handle}/${node.id}`))
    return link === null ? failed('failed') : { ok: true, link }
  }

  /** Who else can open the node. Everyone in it is told, since it is written in the node's own document. Who came by the link stays, named, until they are removed. */
  private async audience(node: LiveNode, audience: NodeAudience): Promise<NetworkAnswer> {
    const { document } = node
    await node.run(async () => {
      if (document.audience() === audience) return
      const before = document.version()
      document.setAudience(audience)
      document.save()
      node.show(document.updatesSince(before), null)
      node.unsent.note([document.peer], document.counters(), node.state.own)
      node.host.pump(node)
      await Promise.resolve()
    })
    this.host.changed()
    return done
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
      this.host.changed()
      return { ok: true, node: node.id }
    }
    if (word === 'block') this.host.people.note(owner, { blocked: true, known: false, following: false })
    await node.run(() => leave(node))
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

  /** The node given a place in the outline: a link line under `under`, or on today's page for ''. */
  private place(node: LiveNode, under: string): NetworkAnswer {
    const ctx = this.host.ctx()
    const parent = under === '' ? getOrCreateToday(ctx).dayId : under
    this.host.asNoWindow(() => {
      createPlacement(ctx, node.id, parent, positionAfterLast(ctx.db, parent))
    })
    this.host.changed()
    return { ok: true, node: node.id }
  }
}
