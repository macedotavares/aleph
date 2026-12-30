// How a shared node's sharing ends, in part or whole (docs/plans/shared-node.md, SN4 step 3; docs/plans/network.md,
// rules 18 to 20): what the Share window asks of the service to take someone out of a node, and what this computer
// does when a node is no longer shared with its person.
//
// Only the computer that holds the node's key takes someone out, or stops sharing the node, since its key signs the
// removals (D23). Stopping removes everyone else, with no new key: nothing is written in the room after. The node is
// the owner's own again at once, where it stood in their outline (`../services/shared-home.ts`), and with `trash` it
// goes to the Trash in the same write, which is the owner's delete of a node they share (rule 20). A member leaves
// with a leave their own computer signs, and keeps a copy as someone taken out does.
//
// A leave and a stop take effect on this computer at once, whatever the relay does. What the relay is owed is kept
// in the outbox first (`outbox.ts`), so a line that is down, or a stop of Aleph in between, loses none of it.
//
// Someone taken out keeps the node where they opened it, as a copy that stays as it is (rule 19): its rows stay in
// the index and in its file, the index marks the node `ended`, every change to it is refused
// (`../services/shared-guard.ts`), and its document and keys leave this computer. A node whose rows were still on
// their way was never in their workspace, and goes whole. The room stays in the index, so each start asks the
// relay once, and a node shared with them again goes live as one found in the files does (`manifest.ts`).

import { checkSignedProfile, makeMemberRemoval } from '@aleph/identity'
import type { NetworkAnswer, NetworkFailure, PublicKeyHex, SharedEnding } from '@aleph/shared'
import { getOrCreateToday } from '../services/calendar-dates.js'
import type { Ctx } from '../services/context.js'
import { createPlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { moveHomeFromShared } from '../services/shared-home.js'
import { unplacedNodes } from '../services/shared-placed.js'
import { trashBlock } from '../services/trash.js'
import { asSharing } from '../services/shared-guard.js'
import { endedNames, keepEndedName } from './ended-names.js'
import { endedNodes, markEnded, removeManifest } from './manifest.js'
import { membersNow, signedNext, type EndingAction } from './network.js'
import { nodeDir, removeNodeFiles } from './node-store.js'
import type { LiveNode } from './node.js'
import { Outbox } from './outbox.js'
import type { People } from './people.js'
import type { RelayClient } from './relay-client.js'
import type { SharingDeps } from './service-deps.js'
import { removeMembers } from './removal.js'
import { unsharedElsewhere } from './unshared.js'

/** The owner's name on the card they signed in the node's document, null where it holds none that checks. */
function ownerNameOf(node: LiveNode): string | null {
  const card = node.document.members().get(node.state.owner)
  if (card === undefined) return null
  const check = checkSignedProfile(card, { removals: [] })
  return check.ok && check.author === node.state.owner ? (card.profile.name ?? null) : null
}

/** What the endings need of the service that holds the nodes. */
export interface EndingsHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  /** The open workspace's context, null when the node's workspace is no longer the open one. */
  ctx: () => Ctx | null
  /** Takes `node` out of the nodes the service holds, so nothing more reaches it. False when it was gone already. */
  release: (node: LiveNode) => boolean
  /** The line to `relay` is stopped when nothing else uses it. */
  unused: (relay: string) => void
  /** Tells the windows the index changed, and that what the service shows did. */
  changed: () => void
  note: (what: string, code: string) => void
  /** What the service was given of the app: the write as no window, the folder and whether this computer writes its files. */
  deps: () => Pick<SharingDeps, 'asNoWindow' | 'folder' | 'writesFiles'>
  /** The open workspace's folder in app data, and the line to a relay, for what the relay is still owed (`outbox.ts`). */
  indexDir: () => string | null
  client: (relay: string) => RelayClient
  /** The people this person met, where a workspace is open: a stop keeps the cards its node held (`People.keepCard`). */
  people: () => People | null
}

const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

const inNode = (node: LiveNode, person: PublicKeyHex): boolean => membersNow(node).some((member) => member.person === person)

/**
 * The node `id` marked as a copy that stays (`markEnded`), in the caller's write. One this person gave no place is in
 * no file (`../services/shared-placed.ts`), and its document goes with its sharing, so nothing would hold the copy:
 * it is put last on today's page, where a node joined by a link lands (D34), and its file is written from there.
 */
function keepInFiles(ctx: Ctx, id: string): void {
  markEnded(ctx.db, id)
  if (!unplacedNodes(ctx.db).has(id)) return
  const { dayId } = getOrCreateToday(ctx)
  createPlacement(ctx, id, dayId, positionAfterLast(ctx.db, dayId))
}

export class Endings {
  /** The nodes being taken off this computer now, so one that ended is handled once. */
  private readonly ending = new Set<string>()

  /**
   * The copies being kept now: no longer among the live nodes, and not yet marked in the index. The windows read each
   * as the copy it becomes (`list`), so no state they are sent leaves it out of both lists, which would make a window
   * miss that the sharing ended and take the node's rows for its own until the index catches up.
   */
  private readonly keeping = new Set<string>()

  private readonly outbox: Outbox

  constructor(private readonly host: EndingsHost) {
    this.outbox = new Outbox(host)
  }

  /**
   * `node` is no longer shared with this person (`standing.ts`). Called on the node's own line, which the node's
   * stop waits for, so the work starts after this turn of it.
   */
  ended(node: LiveNode): void {
    if (this.ending.has(node.id)) return
    this.ending.add(node.id)
    void Promise.resolve()
      .then(() => this.keepCopy(node))
      .catch((error: unknown) => {
        this.host.note('ended', error instanceof Error ? error.name : 'failed')
      })
      .finally(() => this.ending.delete(node.id))
  }

  /**
   * `node`'s log keeps this person in it by a grant stored before a leave of theirs (`standing.ts`): the leave is
   * signed again for that grant and kept for the relay, and the node goes from this computer as at the first leave.
   * A copy that was being made live again is not: its rows stay as they were.
   */
  left(node: LiveNode, grant: number): void {
    if (this.ending.has(node.id)) return
    this.ending.add(node.id)
    // The records that follow on the line make no rows: this person left.
    node.landRefused = true
    void node.host.actor
      .leave({ room: node.room, grant, at: node.host.clock() })
      .then((leave) => {
        this.outbox.add({ relay: node.state.relay, room: node.room, controls: [leave] })
        return this.keepCopy(node)
      })
      .catch((error: unknown) => {
        this.host.note('ended', error instanceof Error ? error.name : 'failed')
      })
      .finally(() => this.ending.delete(node.id))
  }

  /**
   * A node the folder's files hold, of which this computer keeps no document, is no longer shared with this person
   * (`join.ts`): another of their computers kept the copy, or the index was built again. Its rows are the copy.
   */
  found(id: string): void {
    const ctx = this.host.ctx()
    if (ctx === null) return
    markEnded(ctx.db, id)
    this.host.changed()
  }

  /**
   * The node taken off this computer, and its rows kept as a copy where this person had opened it: the last of what
   * they typed is written into the index first, then the index marks it, and the document and the keys go.
   */
  private async keepCopy(node: LiveNode): Promise<void> {
    const { host } = this
    if (!host.release(node)) return
    const kept = node.state.stage === 'open'
    const ctx = host.ctx()
    const dir = host.indexDir()
    if (kept && dir !== null) keepEndedName(dir, node.id, ownerNameOf(node))
    if (kept) this.keeping.add(node.id)
    try {
      await node.stop(kept && ctx !== null)
      if (kept && ctx !== null)
        await this.write(ctx, () => {
          keepInFiles(ctx, node.id)
        })
    } finally {
      this.keeping.delete(node.id)
    }
    removeNodeFiles(node.dir)
    host.unused(node.state.relay)
    host.changed()
  }

  /** One thing a window asks, run after the network's other changes (`Network.act`). */
  act(action: EndingAction): Promise<NetworkAnswer> {
    if (action.do === 'remove') return this.remove(action)
    return action.do === 'leave' ? this.leave(action.node) : this.stop(action.node, action.trash === true)
  }

  /** This person leaves the node: the leave is signed and kept for the relay, and their copy stays as it is. */
  private async leave(id: string): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node?.state.stage !== 'open') return refused('not-found')
    const { actor } = node.host
    if (node.keys.node !== null || node.state.owner === actor.person) return refused('is-owner')
    // The leave gives up the membership the grant that stands gave, by its number. Someone the log already took out has none to give up.
    const mine = node.roster()?.members.find((member) => member.person === actor.person)
    if (mine !== undefined) {
      const leave = await actor.leave({ room: node.room, grant: mine.seq, at: node.host.clock() })
      this.outbox.add({ relay: node.state.relay, room: node.room, controls: [leave] })
    }
    await this.keepCopy(node)
    return { ok: true, node: id }
  }

  /**
   * The owner stops sharing the node: a removal for everyone else is signed and kept for the relay, behind whatever
   * the node still had to send, and the node is the owner's own again. With `trash` it goes to the Trash in that write.
   */
  private async stop(id: string, trash: boolean): Promise<NetworkAnswer> {
    const { host } = this
    const node = host.nodes().get(id)
    if (node === undefined) return trash ? this.discard(id) : refused('not-found')
    const seed = node.keys.node
    const ctx = host.ctx()
    if (seed === null || node.state.owner !== node.host.actor.person) return refused('not-owner')
    if (ctx === null || node.state.stage !== 'open') return refused('failed')
    const owed = await node.run(() => {
      // Each removal takes a number above every statement this computer knows, so it holds over each grant of its person.
      const { seq, at } = signedNext(node)
      const removals = membersNow(node)
        .filter(({ person }) => person !== node.state.owner)
        .map(({ person }, nth) => makeMemberRemoval(seed, { person, seq: seq + nth, at }))
      // A room the relay never took has nobody in it: there is nothing to tell.
      return Promise.resolve(node.state.opened ? [...node.state.pending, ...removals] : [])
    })
    // Nothing is kept for the relay of a node that went from this computer meanwhile.
    if (owed === null || !host.release(node)) return refused('failed')
    for (const [person, card] of node.document.members()) host.people()?.keepCard(person, card)
    // Kept with the removals: a computer that stops before the lines below ran finishes them at its next start (`finish`).
    this.outbox.add({ relay: node.state.relay, room: node.room, controls: owed, stop: { node: id, trash } })
    // What the windows typed last reaches the index before the rows are the owner's own.
    await node.stop(true)
    await this.makeOwn(ctx, id, trash, node.dir)
    host.unused(node.state.relay)
    host.changed()
    return { ok: true, node: id }
  }

  /** The node `id` made its owner's own on this computer, in one write of the index, and what the computer kept of its sharing removed. */
  private async makeOwn(ctx: Ctx, id: string, trash: boolean, dir: string): Promise<void> {
    await this.write(ctx, () => {
      // Done already where a stop was cut after this write: the node is no shared node, and stays where it is.
      if (moveHomeFromShared(ctx, id) !== false && trash) trashBlock(ctx, id)
    })
    removeNodeFiles(dir)
    // Its manifest leaves the folder, where this computer writes the folder's files.
    const folder = this.host.deps().folder()
    if (folder !== null) removeManifest(folder, id, this.host.deps().writesFiles())
    this.outbox.finished(id)
  }

  /**
   * The nodes another of this person's computers made the workspace's own again, let go on this one (`unshared.ts`):
   * their documents stop, with what a window typed last written into their rows, and their files in app data go.
   * Nothing is said in their rooms: the computer that ended the sharing said it.
   */
  async letGo(ctx: Ctx): Promise<void> {
    const { host } = this
    const ended = [...host.nodes().values()].filter((node) => unsharedElsewhere(ctx.db, node.state, node.host.actor.person))
    for (const node of ended) {
      if (!host.release(node)) continue
      await node.stop(true)
      removeNodeFiles(node.dir)
      host.unused(node.state.relay)
      host.changed()
    }
  }

  /**
   * The stops a stop of this computer cut short, finished: at a start, before the nodes it keeps files for are
   * opened, so one whose sharing was being stopped is never made live again.
   */
  async finish(ctx: Ctx, indexDir: string): Promise<void> {
    for (const { node, trash } of this.outbox.stops()) await this.makeOwn(ctx, node, trash, nodeDir(indexDir, node))
  }

  /**
   * A copy this person kept of a node no longer shared with them goes to the Trash: it is theirs, and shared with
   * nobody. Its rows are their own from here, so out of the Trash it is a node of theirs.
   */
  private async discard(id: string): Promise<NetworkAnswer> {
    const { host } = this
    const ctx = host.ctx()
    if (ctx === null || !endedNodes(ctx.db).some(({ node }) => node === id)) return refused('not-found')
    await this.write(ctx, () => {
      moveHomeFromShared(ctx, id)
      trashBlock(ctx, id)
    })
    const [folder, dir] = [host.deps().folder(), host.indexDir()]
    if (folder !== null) removeManifest(folder, id, host.deps().writesFiles())
    if (dir !== null) keepEndedName(dir, id, null)
    host.changed()
    return { ok: true, node: id }
  }

  /** The copies this person keeps of nodes no longer shared with them, each with its author's name where one was kept. */
  list(ctx: Ctx): SharedEnding[] {
    const ended = endedNodes(ctx.db, [...this.keeping])
    const dir = this.host.indexDir()
    if (ended.length === 0 || dir === null) return ended
    const names = endedNames(dir)
    return ended.map((one) => {
      const ownerName = names[one.node]
      return ownerName === undefined ? one : { ...one, ownerName }
    })
  }

  /** `change` as one write of the index, as no window and with the shared node's guard lifted, in its turn of the workspace's write line. */
  private async write(ctx: Ctx, change: () => void): Promise<void> {
    const go = (): void => {
      this.host.deps().asNoWindow(() => {
        asSharing(ctx.db, () => {
          ctx.db.transaction(change)()
        })
      })
    }
    if (ctx.line === undefined) go()
    else await ctx.line.turn(go)
  }

  /** How many documents this computer signed still wait for a relay. */
  owed(): number {
    return this.outbox.count()
  }

  /** Sends what a stop of Aleph left waiting, once a workspace is open. */
  start(): void {
    this.outbox.start()
  }

  /** Whether something waits for `relay`. */
  uses(relay: string): boolean {
    return this.outbox.uses(relay)
  }

  /** Whether something waits to be sent to `room`: a leave the relay doesn't hold yet. */
  owes(room: string): boolean {
    return this.outbox.owes(room)
  }

  /** Takes `person` out of the node: they keep what they hold, and nothing written after reaches them. */
  private async remove({ node: id, person }: Extract<EndingAction, { do: 'remove' }>): Promise<NetworkAnswer> {
    const node = this.host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    if (node.keys.node === null || person === node.state.owner) return refused('not-owner')
    const done = await node.run(() => (inNode(node, person) ? removeMembers(node, [person]) : Promise.resolve(null)))
    if (done === null) return refused('not-found')
    return done ? { ok: true, node: id } : refused('failed')
  }
}
