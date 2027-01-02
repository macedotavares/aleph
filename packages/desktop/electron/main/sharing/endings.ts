// How a shared node's sharing ends, in part or whole (docs/plans/shared-node.md, SN4 step 3; docs/plans/network.md,
// rules 18 to 20; docs/plans/kept-copy.md): what the Share window asks of the service to take someone out of a node,
// and what this computer does when a node is no longer shared with its person.
//
// Only the computer that holds the node's key takes someone out, or stops sharing the node, since its key signs the
// removals (D23). Stopping removes everyone else, with no new key: nothing is written in the room after. The node is
// the owner's own again at once, where it stood in their outline (`../services/shared-home.ts`), and with `trash` it
// goes to the Trash in the same write, which is the owner's delete of a node they share (rule 20). A member leaves
// with a leave their own computer signs.
//
// A leave and a stop take effect on this computer at once, whatever the relay does. What the relay is owed is kept
// in the outbox first (`outbox.ts`), so a line that is down, or a stop of Aleph in between, loses none of it. A stop
// the window shows its Undo notice for is held there until the notice closes, and an Undo meanwhile takes it back
// (`held-stop.ts`).
//
// Every ending of someone else's node goes one way here (`endHere`): whoever placed the node, pinned it, wrote in it
// or links to it from their own notes keeps a copy that is an ordinary node of their own, editable at once, under
// ids derived from the room and the stay that ended (`kept-copy-id.ts`), which is the stay the room's row holds, so
// each of their computers makes the same copy; anyone else keeps nothing. The index marks the node `ended` first, with
// the mark that the stay ended, which the workspace's document carries to the person's other computers
// (`shared_stays_ended`, docs/plans/accepted-stay.md, R3). The guard refuses a change to the node while the copy is
// made, and a start finds the mark and finishes it (`finishEnded`). A computer whose copy's rows came by
// the person's own log makes no rows, and points what it alone holds at them. A node whose rows were still on their
// way goes whole. The node's document and keys leave the computer, and a notice tells the person once on each
// computer, held until they answer it (`ended-notices.ts`). A leave they chose is told on none of them. A notice
// names the copy once the index holds it, so a copy their other computer makes reaches a notice already kept.

import { checkSignedProfile, makeMemberRemoval } from '@aleph/identity'
import { plainInline, type NetworkAnswer, type NetworkFailure, type PublicKeyHex, type RoomControl, type SharedEnding } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { endStay, heldStay, holdStay, roomFromStays, sharedRoomOf, stayEnding, takenOutTrash, type SharedRoom } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { existingBlocks } from '../services/block-reads.js'
import type { Ctx } from '../services/context.js'
import { dropSharedNode, keepCopySteps, keptByIndex } from '../services/kept-copy.js'
import { moveHomeFromShared } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { deleteForGood } from '../services/trash-view.js'
import { asSharing } from '../services/shared-guard.js'
import { addNotice, dropNotice, readNotices } from './ended-notices.js'
import { controlOf } from './envelope.js'
import { HELD_STOP_MS, HeldStops } from './held-stop.js'
import type { InboxSender } from './inbox-sender.js'
import { choseToLeave, copyIdOf, stayOf } from './kept-copy-id.js'
import { endedIds, isEnded, markEnded, removeManifest, roomsTaken } from './manifest.js'
import type { EndingAction } from './network.js'
import { membersNow, signedNext } from './owner-word.js'
import { knownControls } from './mend.js'
import { BIG_NODE_ROWS, documentPath, keptNodes, nodeDir, readNodeState, removeNodeFiles, type HeardControl } from './node-store.js'
import type { LiveNode } from './node.js'
import { endsTime, Outbox } from './outbox.js'
import type { People } from './people.js'
import { timer, type RelayClient } from './relay-client.js'
import type { SharingDeps } from './service-deps.js'
import { putTrashBack, trashBackOwed } from './trash-waiting.js'
import { closeThere } from './link-instance.js'
import { closing } from './link-open.js'
import { removeMembers } from './removal.js'
import { holdsBlock } from './rows.js'
import { openSharedDocument, type SharedDocument } from './shared-document.js'
import { unsharedElsewhere } from './unshared.js'
import { wroteIn } from './versions.js'

export { readNotices } from './ended-notices.js'

/** The owner's name on the card they signed in the node's document, null where it holds none that checks. */
function ownerNameIn(document: SharedDocument, owner: PublicKeyHex): string | null {
  const card = document.members().get(owner)
  if (card === undefined) return null
  const check = checkSignedProfile(card, { removals: [] })
  return check.ok && check.author === owner ? (card.profile.name ?? null) : null
}

/** The node's name as plain text, as the index holds it now: '' for one it holds no row of. */
function titleIn(db: Database, id: string): string {
  const content = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string | undefined
  return plainInline((content ?? '').split('\n')[0] ?? '').trim()
}

/** How many rows of the shared node `id` the index holds. */
const rowsOf = (db: Database, id: string): number => statement(db, 'SELECT count(*) FROM shared_blocks WHERE node_id = ?', { pluck: true }).get(id) as number

/** What the endings need of the service that holds the nodes. */
export interface EndingsHost {
  nodes: () => ReadonlyMap<string, LiveNode>
  /** The open workspace's context, null when the node's workspace is no longer the open one. */
  ctx: () => Ctx | null
  /**
   * Takes `node` out of the nodes the service holds, so nothing more reaches it, and takes back the invitations it
   * left: `held` keeps them for an Undo, and `elsewhere`, a node another computer made the person's own, is followed
   * again should its room come back. False when it was gone already.
   */
  release: (node: LiveNode, how?: 'held' | 'elsewhere') => boolean
  /** The node `id`, whose files this computer keeps, made live from them again (an Undo of a held stop). */
  reopen: (ctx: Ctx, id: string) => Promise<void>
  /** What leaves this person's invitations in other people's inboxes and takes them back, where a workspace is open. */
  sender: () => InboxSender | null
  /** The line to `relay` is stopped when nothing else uses it. */
  unused: (relay: string) => void
  /** Tells the windows the index changed, and that what the service shows did. */
  changed: () => void
  note: (what: string, code: string) => void
  /** What the service was given of the app: the write as no window, the folder, whether this computer writes its files, who it acts for, from how many rows a write is a long one, and each change of the index. */
  deps: () => Pick<SharingDeps, 'asNoWindow' | 'folder' | 'writesFiles' | 'actor' | 'bigFrom' | 'onChange' | 'clock' | 'wait' | 'people'>
  /** The open workspace's folder in app data, and the line to a relay, for what the relay is still owed (`outbox.ts`). */
  indexDir: () => string | null
  client: (relay: string) => RelayClient
  /** The people this person met, where a workspace is open: a stop keeps the cards its node held (`People.keepCard`). */
  people: () => People | null
}

/** What `endHere` reads of a node that ended for this person, from its live document, its files in app data, or its relay. */
interface Ending {
  room: PublicKeyHex
  /** The stay that ended: the one the room's row holds, which names the copy's ids (docs/plans/accepted-stay.md, decision 10). */
  stay: number
  /** The room's control documents heard: the grants that began this person's stays, and the endings. */
  controls: readonly HeardControl[]
  /** Whether a control document passes its check: one that doesn't counts for nothing (`stayOf`). */
  holds: (control: RoomControl) => boolean
  /** Whether this person wrote in a row of it, asked only when nothing of theirs in the index needs it; null where nothing can tell. */
  wrote: (() => boolean) | null
  owner: PublicKeyHex | null
  ownerName: string | null
  /** Whether the person is told: not of a leave they chose on this computer, whose controls don't hold it yet. */
  tell: boolean
}

/** What a notice keeps of an ending: the room and the stay that ended, null where nothing names it, and whose the node was. */
type Told = Pick<Ending, 'room' | 'owner' | 'ownerName'> & { stay: number | null }

/** The id the copy of the node `id` takes, of the stay `stay` of `room`; null where no stay is named. */
const copyFor = (room: PublicKeyHex, stay: number | null, id: string): string | null => (stay === null ? null : copyIdOf(room, stay, id))

const refused = (reason: NetworkFailure): NetworkAnswer => ({ ok: false, reason })

const inNode = (node: LiveNode, person: PublicKeyHex): boolean => membersNow(node).some((member) => member.person === person)

export class Endings {
  /** The nodes being taken off this computer now, so one that ended is handled once. */
  private readonly ending = new Set<string>()

  private readonly outbox: Outbox

  /** The owner's stops held while the window shows their Undo notice. */
  private readonly held: HeldStops

  /** Stops hearing the index's changes; null while no notice waits for its copy. */
  private unheard: (() => void) | null = null

  constructor(private readonly host: EndingsHost) {
    this.outbox = new Outbox({
      ...host,
      closeLink: (link) => closeThere(host.deps().people, link),
      wait: (ms, then) => (host.deps().wait ?? timer)(ms, then),
    })
    this.held = new HeldStops({
      outbox: this.outbox,
      ctx: host.ctx,
      indexDir: host.indexDir,
      wait: () => host.deps().wait ?? timer,
      write: (ctx, change) => this.write(ctx, change),
      finish: (id, dir, send) => {
        this.finishStop(id, dir, send)
      },
      reopen: host.reopen,
      changed: host.changed,
      note: host.note,
    })
  }

  /**
   * Whether an ending of the node `id` runs now. Its node is let go before the index marks it, and until the mark is
   * written the room's row reads like one the person accepted on another computer (`againstHeld`, backlog #2411).
   */
  runs(id: string): boolean {
    return this.ending.has(id)
  }

  /** `run` for the node `id`, once at a time: false, and nothing run, while an ending of it runs already. */
  private async once(id: string, run: () => Promise<boolean>): Promise<boolean> {
    if (this.ending.has(id)) return false
    this.ending.add(id)
    try {
      return await run()
    } catch (error) {
      // why: the mark stays in the index, and the next settle finishes the copy (`finishEnded`).
      this.host.note('ended', error instanceof Error ? error.name : 'failed')
      return false
    } finally {
      this.ending.delete(id)
    }
  }

  /**
   * `node` is no longer shared with this person (`standing.ts`). Called on the node's own line, which the node's
   * stop waits for, so the work starts after this turn of it.
   */
  ended(node: LiveNode): void {
    void Promise.resolve().then(() => this.once(node.id, () => this.endLive(node, true)))
  }

  /**
   * `node`'s person accepted its later stay `stay` on another computer of theirs (`standing.ts`, docs/plans/accepted-stay.md,
   * decision 9): in one write, the stay the room's row holds is marked ended, not by their choice, and `stay` is held in
   * its place. The node carries on in the same document, so nothing is copied and nothing is told. Nothing is written
   * where the index holds another room for the node, or the same stay or a later one.
   */
  async moved(node: LiveNode, stay: number): Promise<void> {
    const ctx = this.host.ctx()
    const row = ctx === null ? null : sharedRoomOf(ctx.db, node.id)
    if (ctx === null || row?.room !== node.room || row.stay >= stay) return
    await this.write(ctx, () => {
      endStay(ctx.db, node.id, row.room, row.stay, false)
      holdStay(ctx.db, node.id, { ...row, stay })
    })
    this.host.changed()
  }

  /**
   * A node the folder's files hold, of which this computer keeps no document, is no longer shared with this person
   * (`join.ts`): its relay refused the room and handed over `controls`, the grants that named them and what ended
   * their stay. The copy takes the ids of the stay the room's row holds. Whether its copy is finished: false leaves the
   * mark, for the next settle to finish it (`finishEnded`).
   */
  found(id: string, room: PublicKeyHex, controls: readonly HeardControl[]): Promise<boolean> {
    const ctx = this.host.ctx()
    if (ctx === null) return Promise.resolve(false)
    const owner = sharedRoomOf(ctx.db, id)?.owner ?? null
    const holds = (control: RoomControl): boolean => controlOf(control, room, []).ok
    return this.once(id, async () => {
      const actor = await this.host.deps().actor()
      // The stay the room's row holds; a row of another room leaves the stay the log names.
      const stay = heldStay(ctx.db, id, room) ?? (actor === null ? null : stayOf(controls, actor.person, holds))
      if (stay === null) return false
      const done = await this.endHere(ctx, id, { room, stay, controls, holds, wrote: null, owner, ownerName: null, tell: true })
      this.host.changed()
      return done
    })
  }

  /**
   * `node`, which a relay's message is for, or null where the index marks it `ended`: such a node hears nothing more of
   * its room, and its ending runs now, so a grant that shares it with the person again in the same room never reaches
   * the controls its copy's ids are read from (backlog #2390). That share waits for their word as a first one does.
   */
  live(node: LiveNode | null): LiveNode | null {
    const ctx = this.host.ctx()
    if (node === null || ctx === null || !isEnded(ctx.db, node.id)) return node
    this.ended(node)
    return null
  }

  /**
   * What a settle does of the endings: the Trash's entries a rebuild carried put back where their node's rows are in
   * the index (`trash-waiting.ts`), the rows the person moved out of a node on another computer taken out of the
   * Trash (`dropTakenOut`), the copies a mark waits on finished (`finishEnded`), then the nodes another computer made
   * its owner's own let go (`letGo`).
   */
  async settle(ctx: Ctx): Promise<void> {
    for (const node of trashBackOwed(ctx.db)) {
      await this.write(ctx, () => {
        putTrashBack(ctx, node)
      })
    }
    await this.dropTakenOut(ctx)
    await this.finishEnded(ctx)
    await this.letGo(ctx)
  }

  /**
   * The rows a mark in `shared_taken_out` names that this index holds in the Trash at their root, deleted for good
   * with the rows held under them (docs/plans/moved-out-row.md, 6.6): the node's document dropped such a row before
   * the workspace's document brought the mark, and the node's applier sent it to the Trash, here or on another of the
   * person's computers, whose log brought the Trash entry. A workspace with none reads one statement.
   */
  private async dropTakenOut(ctx: Ctx): Promise<void> {
    if (takenOutTrash(ctx.db).length === 0) return
    await this.write(ctx, () => {
      deleteForGood(ctx, takenOutTrash(ctx.db))
    })
  }

  /**
   * The copies of the nodes the index marks `ended` finished: one this computer runs, whose ending another computer
   * of the person's told it by their log (`../document/adopt-shared.ts`), one whose document is kept in app data
   * while it doesn't run, which a stop of Aleph or a write that failed left, and one it holds no document of, which it
   * ends with the room and the stay its row holds, asking the relay nothing (docs/plans/accepted-stay.md, R5).
   */
  async finishEnded(ctx: Ctx): Promise<void> {
    const ids = endedIds(ctx.db)
    const indexDir = this.host.indexDir()
    if (ids.length === 0 || indexDir === null) return
    const kept = new Set(keptNodes(indexDir))
    for (const id of ids) {
      const node = this.host.nodes().get(id)
      const row = sharedRoomOf(ctx.db, id)
      if (node !== undefined) await this.once(id, () => this.endLive(node, true))
      else if (kept.has(id)) await this.once(id, () => this.endKept(ctx, id, nodeDir(indexDir, id)))
      else if (row !== null) await this.once(id, () => this.endMarked(ctx, id, row))
    }
  }

  /**
   * A node the index marks `ended` of which this computer holds no document, ended with the room and the stay its row
   * holds: no control document is needed for the copy's ids, and the person is told unless the mark says they chose it.
   */
  private async endMarked(ctx: Ctx, id: string, row: SharedRoom): Promise<boolean> {
    const { room } = row
    const tell = stayEnding(ctx.db, id, room, row.stay)?.byChoice !== true
    const done = await this.endHere(ctx, id, {
      room,
      stay: row.stay,
      controls: [],
      holds: () => false,
      wrote: null,
      owner: row.owner,
      ownerName: null,
      tell,
    })
    this.host.changed()
    return done
  }

  /**
   * The live node `node` taken off this computer, and its copy made where this person keeps one: the index marks it,
   * the last of what they typed is written into its rows, and the copy is made from them (`endHere`). Its document
   * and keys go once the copy is made; a copy that isn't leaves them, for the next settle to finish it.
   */
  private async endLive(node: LiveNode, tell: boolean): Promise<boolean> {
    const { host } = this
    if (!host.release(node)) return false
    const ctx = host.ctx()
    const { state } = node
    // A node that never reached `open` whose room the index holds is a found one: it ends the stay its row holds.
    const held = ctx === null || state.stage === 'open' ? null : heldStay(ctx.db, node.id, state.room)
    if (ctx !== null && held !== null) return this.endFound(ctx, node, held, tell)
    if (state.stage !== 'open' || ctx === null) {
      // A node whose rows were on their way was never in the workspace, and goes whole. One of a workspace closed meanwhile is ended at its next open.
      const title = state.stage === 'open' || ctx === null ? '' : titleIn(ctx.db, node.id)
      await node.stop(false)
      if (state.stage !== 'open') this.goneWhole(node, tell, title)
      host.unused(state.relay)
      host.changed()
      return false
    }
    const holds = (control: RoomControl): boolean => controlOf(control, state.room, node.host.removals()).ok
    // Read before anything deletes the room's row.
    const ending = { room: state.room, stay: heldStay(ctx.db, node.id, state.room) ?? node.stay(), controls: node.log, holds, tell }
    await this.markStay(ctx, node.id, ending, node.host.actor.person)
    // Asked before the document closes, of what the windows sent before the node was let go.
    let wrote = false
    await node.enqueue(() => {
      wrote = !keptByIndex(ctx.db, node.id) && wroteIn({ state, document: node.document, actor: node.host.actor })
    })
    const ownerName = ownerNameIn(node.document, state.owner)
    await node.stop(true)
    const done = await this.endHere(ctx, node.id, { ...ending, wrote: () => wrote, owner: state.owner, ownerName })
    if (done) removeNodeFiles(node.dir)
    host.unused(state.relay)
    host.changed()
    return done
  }

  /**
   * A found node, still joining, ended in the stay `stay` its room's row holds: its files go first, since its rows came
   * from the folder's files and the index, and then the copy is made from the index as for a node found and refused.
   */
  private async endFound(ctx: Ctx, node: LiveNode, stay: number, tell: boolean): Promise<boolean> {
    const { state } = node
    const holds = (control: RoomControl): boolean => controlOf(control, state.room, node.host.removals()).ok
    const ownerName = ownerNameIn(node.document, state.owner)
    await node.stop(false)
    removeNodeFiles(node.dir)
    const done = await this.endHere(ctx, node.id, { room: state.room, stay, controls: node.log, holds, wrote: null, owner: state.owner, ownerName, tell })
    this.host.unused(state.relay)
    this.host.changed()
    return done
  }

  /** A node whose rows were still on their way removed whole: this computer keeps no copy of it, and the person is told. */
  private goneWhole(node: LiveNode, tell: boolean, title: string): void {
    removeNodeFiles(node.dir)
    if (!tell) return
    const { room, owner } = node.state
    const controls = node.log
    const holds = (control: RoomControl): boolean => controlOf(control, room, node.host.removals()).ok
    const me = node.host.actor.person
    // A node that never landed has no room's row: the stay is read from its log.
    if (!choseToLeave(controls, me, holds)) this.keepNotice({ room, stay: stayOf(controls, me, holds), owner, ownerName: null }, node.id, title)
  }

  /**
   * The notice that the node `id` ended kept. It holds the id the copy takes wherever the stay is named, whether this
   * computer keeps one or not: a copy the person's other computer makes arrives under it (`list`).
   */
  private keepNotice({ room, stay, owner, ownerName }: Told, id: string, title: string): void {
    const dir = this.host.indexDir()
    if (dir === null) return
    addNotice(dir, { node: id, title, owner, copy: copyFor(room, stay, id), ...(ownerName === null ? {} : { ownerName }) })
  }

  /**
   * The write that marks the node `id` ended, with the mark that its stay ended for `me` (docs/plans/accepted-stay.md,
   * R3), before the copy is made. The person chose it when they aren't told (a leave on this computer), when the log
   * holds a leave of theirs, or when a mark already says so. Whether they chose it.
   */
  private async markStay(ctx: Ctx, id: string, ending: Pick<Ending, 'room' | 'stay' | 'controls' | 'holds' | 'tell'>, me: PublicKeyHex): Promise<boolean> {
    const { room, stay } = ending
    const byChoice = !ending.tell || choseToLeave(ending.controls, me, ending.holds) || stayEnding(ctx.db, id, room, stay)?.byChoice === true
    await this.write(ctx, () => {
      markEnded(ctx.db, id)
      endStay(ctx.db, id, room, stay, byChoice)
    })
    return byChoice
  }

  /** The copy of a node marked `ended` whose document is kept in `dir` while it doesn't run, made from its state and its document. */
  private async endKept(ctx: Ctx, id: string, dir: string): Promise<boolean> {
    const [state, actor] = [readNodeState(dir), await this.host.deps().actor()]
    if (state === null || actor === null) {
      this.host.note('keep', state === null ? 'no-state' : 'no-identity')
      return false
    }
    const document = openSharedDocument(documentPath(dir))
    let done: boolean
    try {
      const holds = (control: RoomControl): boolean => controlOf(control, state.room, []).ok
      const ownerName = ownerNameIn(document, state.owner)
      done = await this.endHere(ctx, id, {
        room: state.room,
        // Read before anything deletes the room's row; a row gone already leaves the stay the log names.
        stay: heldStay(ctx.db, id, state.room) ?? stayOf(knownControls(state), actor.person, holds) ?? 0,
        controls: knownControls(state),
        holds,
        wrote: () => wroteIn({ state, document, actor }),
        owner: state.owner,
        ownerName,
        tell: true,
      })
    } finally {
      document.close()
    }
    if (done) removeNodeFiles(dir)
    this.host.changed()
    return done
  }

  /**
   * The node `id`, marked `ended` with the mark of its stay, made this person's copy in one write of the index, or
   * taken out with nothing kept (docs/plans/kept-copy.md, decisions 6, 9 and 11). Its copy's ids come from the stay
   * that ended, the one the room's row held (docs/plans/accepted-stay.md, decision 10). Rows of the copy that came
   * already by the person's log are not made again: what this computer alone holds of the node is pointed at them. A
   * stay the person accepted on another computer since, in another room, is followed once the copy is made. False, the
   * mark left, when the write failed.
   */
  private async endHere(ctx: Ctx, id: string, ending: Ending): Promise<boolean> {
    const actor = await this.host.deps().actor()
    if (actor === null) return false
    const byChoice = await this.markStay(ctx, id, ending, actor.person)
    const { stay } = ending
    const idOf = (old: string): string => copyIdOf(ending.room, stay, old)
    const copy = idOf(id)
    const title = titleIn(ctx.db, id)
    const rows = holdsBlock(ctx.db, copy) ? false : keptByIndex(ctx.db, id) || ending.wrote?.() === true ? true : null
    try {
      await this.keep(ctx, id, idOf, rows)
    } catch {
      // why: the write rolled back whole; the mark stays, and the next settle tries again.
      this.host.note('keep', 'rows')
      return false
    }
    if (!byChoice) this.keepNotice(ending, id, title)
    await this.followLater(ctx, id)
    return true
  }

  /** The room's row of the node `id` written from a stay the person holds that no mark ends, after its copy took the old row away, and that room followed. */
  private async followLater(ctx: Ctx, id: string): Promise<void> {
    const followed = { wrote: false }
    await this.write(ctx, () => {
      followed.wrote = roomFromStays(ctx.db, id)
    })
    const folder = this.host.deps().folder()
    if (followed.wrote && folder !== null) roomsTaken(folder)
  }

  /**
   * The index write of `endHere`: the copy made (`rows` true), made of rows that are there already (`rows` false), or
   * the node taken out with nothing kept (`rows` null). One turn of the write line below the size of a long write,
   * and from there a long write in slices, which rolls back whole and takes no Cancel.
   */
  private async keep(ctx: Ctx, id: string, idOf: (old: string) => string, rows: boolean | null): Promise<void> {
    if (rows === null) {
      await this.write(ctx, () => {
        dropSharedNode(ctx, id)
      })
      return
    }
    const total = rowsOf(ctx.db, id)
    const { line } = ctx
    if (line === undefined || total < (this.host.deps().bigFrom ?? BIG_NODE_ROWS)) {
      await this.write(ctx, () => {
        for (const _ of keepCopySteps(ctx, id, idOf, rows));
      })
      return
    }
    const wrap = <T>(fn: () => T): T => this.host.deps().asNoWindow(() => asSharing(ctx.db, fn))
    await line.long(ctx.db, { kind: 'keep', total, steps: keepCopySteps(ctx, id, idOf, rows) }, wrap)
  }

  /** One thing a window asks, run after the network's other changes (`Network.act`). */
  act(action: EndingAction): Promise<NetworkAnswer> {
    if (action.do === 'remove') return this.remove(action)
    if (action.do === 'told') return Promise.resolve(this.told(action.node))
    if (action.do === 'release-stop') return Promise.resolve(this.held.release(action.node) ? { ok: true, node: action.node } : refused('not-found'))
    if (action.do === 'take-back-stop') return this.takeBack(action.node)
    return action.do === 'leave' ? this.leave(action.node) : this.stop(action.node, action.trash === true, action.hold === true)
  }

  /** The held stop of `id` taken back: the node is shared again in its own room. Refused where its stop went already. */
  private async takeBack(id: string): Promise<NetworkAnswer> {
    return (await this.held.takeBack(id)) ? { ok: true, node: id } : refused('not-found')
  }

  /** The notice of `id` answered in a window: it is told no more, in any window. */
  private told(id: string): NetworkAnswer {
    const dir = this.host.indexDir()
    if (dir === null) return refused('not-found')
    dropNotice(dir, id)
    this.host.changed()
    return { ok: true, node: id }
  }

  /**
   * This person leaves the node: the leave is signed and kept for the relay, and they keep a copy as any ending gives
   * one, untold. The answer names that copy, for the window that asked to go to.
   */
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
    const ctx = this.host.ctx()
    // The stay the room's row holds, read before the ending takes the row away.
    const stay = (ctx === null ? null : heldStay(ctx.db, id, node.room)) ?? node.stay()
    await this.once(id, () => this.endLive(node, false))
    return { ok: true, node: id, copy: this.keptCopy(node, stay) }
  }

  /** The id of the copy this person keeps of the stay `stay` of `node` after its ending ran, or null where the index holds none. */
  private keptCopy(node: LiveNode, stay: number): string | null {
    const ctx = this.host.ctx()
    const copy = copyIdOf(node.state.room, stay, node.id)
    return ctx !== null && holdsBlock(ctx.db, copy) ? copy : null
  }

  /**
   * The owner stops sharing the node: a removal for everyone else is signed and kept for the relay, behind whatever
   * the node still had to send, and the node is the owner's own again. With `trash` it goes to the Trash in that write.
   * With `hold`, what the relay is owed waits for the window's Undo notice, and the node's files wait with it (`held-stop.ts`).
   */
  private async stop(id: string, trash: boolean, hold: boolean): Promise<NetworkAnswer> {
    const { host } = this
    const node = host.nodes().get(id)
    if (node === undefined) return refused('not-found')
    const seed = node.keys.node
    const ctx = host.ctx()
    if (seed === null || node.state.owner !== node.host.actor.person) return refused('not-owner')
    if (ctx === null || node.state.stage !== 'open') return refused('failed')
    const owed = await node.run(async () => {
      const next = signedNext(node)
      // The link first: the relay takes it while the owner's word still has somebody to hear it.
      const link = await closing(node, host.deps(), next)
      // Each removal takes a number above every statement this computer knows, so it holds over each grant of its person.
      const [seq, at] = [next.seq + link.controls.length, next.at]
      const removals = membersNow(node)
        .filter(({ person }) => person !== node.state.owner)
        .map(({ person }, nth) => makeMemberRemoval(seed, { person, seq: seq + nth, at }))
      // A room the relay never took has nobody in it: there is nothing to tell.
      return { ...link, controls: node.state.opened ? [...node.state.pending, ...link.controls, ...removals] : [] }
    })
    // Nothing is kept for the relay of a node that went from this computer meanwhile.
    if (owed === null || !host.release(node, hold ? 'held' : undefined)) return refused('failed')
    for (const [person, card] of node.document.members()) host.people()?.keepCard(person, card)
    // Kept with the removals: a computer that stops before the lines below ran finishes them at its next start (`finish`).
    const held = hold ? { held: (host.deps().clock ?? Date.now)() + HELD_STOP_MS } : {}
    // The endings the room's log holds are kept with them: no computer of the owner's holds that log any more.
    const said = node.log.flatMap(({ control }) => (endsTime(control) ? [{ control, mark: null }] : []))
    this.outbox.add({ relay: node.state.relay, room: node.room, ...owed, said, stop: { node: id, trash }, ...held })
    // What the windows typed last reaches the index before the rows are the owner's own.
    await node.stop(true)
    await this.makeOwn(ctx, id, trash, node.dir, hold)
    if (hold) this.held.hold(id, HELD_STOP_MS)
    host.unused(node.state.relay)
    host.changed()
    return { ok: true, node: id }
  }

  /**
   * The node `id` made its owner's own on this computer, in one write of the index, and what the computer kept of its
   * sharing removed. A held stop keeps the node's files in `dir` until it goes, for an Undo to make the node live again.
   */
  private async makeOwn(ctx: Ctx, id: string, trash: boolean, dir: string, held = false): Promise<void> {
    await this.write(ctx, () => {
      // The owner's stay, 0, marked ended by their own choice: their other computers take the node home from it.
      const room = sharedRoomOf(ctx.db, id)
      if (room !== null) endStay(ctx.db, id, room.room, 0, true)
      // Done already where a stop was cut after this write: the node is no shared node, and stays where it is.
      if (moveHomeFromShared(ctx, id) !== false && trash) trashBlock(ctx, id)
    })
    // Its manifest leaves the folder, where this computer writes the folder's files.
    const folder = this.host.deps().folder()
    if (folder !== null) removeManifest(folder, id, this.host.deps().writesFiles())
    if (!held) this.finishStop(id, dir)
  }

  /**
   * The last of a stop on this computer: the invitations the node's state still lists are taken back (those of a held
   * stop, kept for an Undo), its files in `dir` go, and the outbox sends what the room is owed, unless `send` leaves
   * that to the workspace's next open.
   */
  private finishStop(id: string, dir: string, send = true): void {
    const state = readNodeState(dir)
    if (state !== null) this.host.sender()?.letGoKept(state.room, state.inbox ?? [])
    removeNodeFiles(dir)
    this.outbox.finished(id)
    if (send) this.outbox.start()
  }

  /** Every held stop goes now, with its node's files: the workspace closes, or Aleph quits. */
  letHeldGo(): void {
    this.held.releaseAll()
  }

  /**
   * The nodes another of this person's computers made the workspace's own again, let go on this one (`unshared.ts`):
   * their documents stop, with what a window typed last written into their rows, and their files in app data go.
   * Nothing is said in their rooms: the computer that ended the sharing said it.
   */
  async letGo(ctx: Ctx): Promise<void> {
    const { host } = this
    const ended = [...host.nodes().values()].filter((node) => unsharedElsewhere(ctx.db, node.state, node.host.actor.person))
    for (const node of ended) await this.takeOff(node, true, 'elsewhere')
  }

  /**
   * `node` off this computer, its document and keys with it, and its room left unsaid. With `index`, what waits is
   * written into its rows first; without, for a node whose rows couldn't be made (`arrival.ts`), the index is untouched.
   */
  async takeOff(node: LiveNode, index: boolean, how?: 'elsewhere'): Promise<void> {
    if (!this.host.release(node, how)) return
    await node.stop(index)
    removeNodeFiles(node.dir)
    this.host.unused(node.state.relay)
    this.host.changed()
  }

  /**
   * The stops a stop of this computer cut short, finished: at a start, before the nodes it keeps files for are
   * opened, so one whose sharing was being stopped is never made live again. A stop still held, which a crash left
   * while its notice showed, goes now with the rest.
   */
  async finish(ctx: Ctx, indexDir: string): Promise<void> {
    for (const { node, trash } of this.outbox.stops()) await this.makeOwn(ctx, node, trash, nodeDir(indexDir, node))
  }

  /**
   * The notices of nodes no longer shared with this person, each held until they answer it. Each names its copy only
   * while the index holds it, read in one go for them all. One whose copy isn't there is read again as the index changes.
   */
  list(): SharedEnding[] {
    const dir = this.host.indexDir()
    if (dir === null) return []
    const notices = readNotices(dir)
    const named = notices.flatMap(({ copy }) => copy ?? [])
    const ctx = this.host.ctx()
    const held = new Set(ctx === null ? [] : existingBlocks(ctx, named))
    this.awaitCopies(named.filter((copy) => !held.has(copy)))
    return notices.map((notice) => (notice.copy === null || held.has(notice.copy) ? notice : { ...notice, copy: null }))
  }

  /** Has the windows told once the index holds one of `copies`, which a notice waits for: another computer's write brings it. */
  private awaitCopies(copies: readonly string[]): void {
    this.unheard?.()
    this.unheard = null
    if (copies.length === 0) return
    const heard = (): void => {
      const ctx = this.host.ctx()
      if (ctx === null || existingBlocks(ctx, copies).length === 0) return
      this.unheard?.()
      this.unheard = null
      this.host.changed()
    }
    this.unheard = this.host.deps().onChange?.(heard) ?? null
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
    this.outbox.listen()
  }

  /**
   * `relay` names this person in `room`. Whether that is news to follow up (`Inbox.granted`): a relay put back to an
   * older copy of its database says it too of a room they left or stopped sharing since, and is told so again
   * (docs/plans/relay-went-back.md). A node that is live here asks for its room again, where the relay had refused it.
   */
  async named({ room, owner }: { room: PublicKeyHex; owner: PublicKeyHex }, relay: string, me: PublicKeyHex): Promise<boolean> {
    const live = [...this.host.nodes().values()].find((node) => node.room === room)
    live?.named()
    const lost = live === undefined && (await this.outbox.sayAgain(relay, room))
    return !lost && owner !== me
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
