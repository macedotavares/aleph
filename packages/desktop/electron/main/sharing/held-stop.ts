// The owner's stop of a shared node, held back from everyone else while the window shows its Undo notice
// (macedotavares/aleph-backlog#2361; docs/plans/kept-copy.md, question 2). A stop that reached the others becomes a
// copy of their own on each of their computers within a second, and an Undo can't take that back. So the others hear of
// the stop only once the notice has closed, and an Undo while it shows changes nothing for them.
//
// On the owner's computer the stop lands at once (`endings.ts`): the node is theirs in the outline, and a delete puts it
// in the Trash. What the room is owed, the removals among it, is kept in the outbox as held (`outbox.ts`), and the
// node's files in app data (its document, its keys and its state) stay beside it. The stop goes, and those files with
// it, at the first of these: the window says its notice closed (`release-stop`), `HELD_STOP_MS` pass, the workspace
// closes or Aleph quits (`releaseAll`), or the next start finds the entry (`Endings.finish`). A crash therefore loses
// no stop: a stop never sent would leave people in a node its owner left.
//
// An Undo inside the notice (`take-back-stop`) gives the node its home under the Shared node again, with the room its
// files name, takes away the mark that the owner's stay ended (docs/plans/accepted-stay.md), so their other computers
// share it again too, takes the entry out of the outbox before anything of it was sent, and makes the node live from its files:
// the same room, the same people and the same key. What the others wrote meanwhile comes from the relay, and what the
// owner wrote meanwhile reaches the node's document as the rows are checked against the index (`service.ts`, `watch`).
//
// The removals are signed when the stop is asked, and held signed. A stop that goes at a quit, or at a start after a
// crash, then needs no key, which a locked key store could refuse at that moment, and it names whoever was in the node
// when the owner chose to stop. Nobody is added to the node on this computer while it is held, since it isn't live
// here. A signed removal that an Undo takes back was never sent, and leaves no trace.

import { unendStay } from '../db/shared-rows.js'
import type { Ctx } from '../services/context.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { nodeDir, readNodeState } from './node-store.js'
import type { Outbox } from './outbox.js'
import type { Wait } from './relay-client.js'

/**
 * How long a held stop waits for its window at most. The notice holds 3 s and fades in under a second
 * (`TOAST_HOLD_MS` in the window); the rest covers a window that closed or stopped answering.
 */
export const HELD_STOP_MS = 10_000

export interface HeldHost {
  outbox: Outbox
  /** The open workspace's context, null when the held node's workspace is no longer the open one. */
  ctx: () => Ctx | null
  indexDir: () => string | null
  wait: () => Wait
  /** `change` as one write of the index, as no window and with the shared node's guard lifted, in its turn of the write line. */
  write: (ctx: Ctx, change: () => void) => Promise<void>
  /** What this computer kept of the node's sharing in `dir` removed, and the stop sent, or left for the next start to send. */
  finish: (id: string, dir: string, send: boolean) => void
  /** The node made live from the files kept for it. */
  reopen: (ctx: Ctx, id: string) => Promise<void>
  changed: () => void
  note: (what: string, code: string) => void
}

export class HeldStops {
  /** Each held stop's timer, by its node: it lets the stop go once its time has passed. */
  private readonly timers = new Map<string, () => void>()

  /** The nodes an Undo is taking back now: neither the notice nor the time lets their stop go meanwhile. */
  private readonly taking = new Set<string>()

  constructor(private readonly host: HeldHost) {}

  /** The stop of `id`, kept as held in the outbox a moment ago, goes `ms` from now at the latest. */
  hold(id: string, ms: number): void {
    this.cancel(id)
    const cancel = this.host.wait()(ms, () => {
      this.timers.delete(id)
      this.release(id)
    })
    this.timers.set(id, cancel)
  }

  /** Whether a stop of `id` is held now. */
  private holds(id: string): boolean {
    return this.host.outbox.held().some((held) => held.node === id)
  }

  private cancel(id: string): void {
    this.timers.get(id)?.()
    this.timers.delete(id)
  }

  /**
   * The held stop of `id` goes now, and the node's files with it. False where none is held, or an Undo is taking it
   * back. Without `send` it is held no more and is sent at the workspace's next open.
   */
  release(id: string, send = true): boolean {
    const dir = this.host.indexDir()
    if (dir === null || this.taking.has(id) || !this.holds(id)) return false
    this.cancel(id)
    this.host.finish(id, nodeDir(dir, id), send)
    return true
  }

  /**
   * Every held stop goes, as the workspace closes or Aleph quits: each is held no more, and its node's files go. Its
   * documents are sent at the workspace's next open, since a send begun as the line closes could reach the relay
   * with no answer heard, and go a second time.
   */
  releaseAll(): void {
    for (const { node } of this.host.outbox.held()) this.release(node, false)
  }

  /**
   * The held stop of `id` taken back, as an Undo inside its notice does: false, and nothing changed, where none is held
   * because it went. A node the index refuses to share again (one still in the Trash) lets its stop go, so the window's
   * Undo shares it anew, as it does once the notice has closed.
   */
  async takeBack(id: string): Promise<boolean> {
    const [ctx, dir] = [this.host.ctx(), this.host.indexDir()]
    if (ctx === null || dir === null || this.taking.has(id) || !this.holds(id)) return false
    const state = readNodeState(nodeDir(dir, id))
    if (state === null) {
      this.host.note('take-back', 'no-state')
      this.release(id)
      return false
    }
    this.cancel(id)
    this.taking.add(id)
    try {
      await this.host.write(ctx, () => {
        // The one place a mark is taken away: the stop's own, on the computer that made it, inside its notice.
        unendStay(ctx.db, id, state.room, 0)
        moveHomeToShared(ctx, id, { room: state.room, relay: state.relay, openedAt: state.opened_at, owner: state.owner, theirs: false, stay: 0 })
      })
    } catch (error) {
      // why: the write rolled back whole; the stop goes as it was asked, and the error's kind is noted alone.
      this.host.note('take-back', error instanceof Error ? error.name : 'failed')
      this.taking.delete(id)
      this.release(id)
      return false
    }
    // The index shares the node from here. A computer that stops before the next line sends the stop at its next start, and makes the node its owner's own again.
    this.host.outbox.takeBack(id)
    this.taking.delete(id)
    await this.host.reopen(ctx, id)
    this.host.changed()
    return true
  }
}
