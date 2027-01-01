import type { MoveOp, OutlineEditAnswer, OutlineOp, TakenOut } from '@aleph/shared'
import type { Command } from './types.js'
import { takenBackLanded, takenOutLanded } from '../taken-out-rows.js'
import { cssEscape } from './dom-writes.js'

// The undo and redo of a step whose write took a row out of a shared node (docs/plans/moved-out-row.md, section 6.8).
// The step records the move, or the Restore, under the ids the row had, and keeps the take-out the main process
// answered. Its undo sends the write under the new ids with the take-out, which the main process takes back first.
// Its redo sends the write as it was made, and the main process gives the row the same new ids again, which the step
// keeps for its next undo. The window shows the rows under whichever ids they have after each (`taken-out-rows.ts`).
// The history store calls these, so it stays within its size.

type Dir = 'undo' | 'redo'

type MoveCommand = Extract<Command, { kind: 'movePlacement' }>
type DeleteCommand = Extract<Command, { kind: 'trashBlock' }>

/** The move an undo sends for a move that took its row out: the row under its new ids, taken back first. Null for any other move. */
export function undoMoveOp(c: MoveCommand): MoveOp | null {
  const t = c.takenOut
  if (t === undefined) return null
  return {
    kind: 'move',
    placementId: t.place[1],
    blockId: t.root[1],
    from: { parentId: c.newParentId, position: c.newPos },
    to: { parentId: c.oldParentId, position: c.oldPos },
    ...(c.fill !== undefined ? { unfill: c.fill } : {}),
    takeBack: t,
  }
}

/**
 * A write that may have taken rows out was undone or redone, the main process's way or at the key: after an undo the
 * rows have their old ids again; after a redo the command keeps what the main process answered, `taken` (null when
 * the write took nothing out this time), and the rows have their new ids.
 */
export function afterReplay(c: { takenOut?: TakenOut }, dir: Dir, taken: TakenOut | null | undefined): void {
  if (dir === 'undo') {
    if (c.takenOut !== undefined) takenBackLanded(c.takenOut)
    return
  }
  if (taken === null || taken === undefined) {
    delete c.takenOut
    return
  }
  c.takenOut = taken
  takenOutLanded(taken)
}

/**
 * What an undo or redo replayed at the key learned of its take-outs from the answer: the move ops come in the order
 * the step's moves replay (backwards for an undo), one for each, and each move's receipt is a take-out where it took
 * one. A delete's undo restores its row, whose receipt is a take-out where its place in its shared node went
 * meanwhile: the delete keeps it, as `afterDelete` keeps one.
 */
export function takeOutsAnswered(commands: readonly Command[], ops: readonly OutlineOp[], dir: Dir, answer: OutlineEditAnswer): void {
  const moves = (dir === 'undo' ? [...commands].reverse() : commands).filter((c) => c.kind === 'movePlacement')
  let next = 0
  ops.forEach((op, i) => {
    const taken = takenOutIn(answer, i)
    if (op.kind === 'restore' && dir === 'undo' && taken !== null) {
      const c = commands.find((d): d is DeleteCommand => d.kind === 'trashBlock' && d.blockId === op.blockId)
      if (c !== undefined) afterDelete(c, dir, taken)
    }
    if (op.kind !== 'move') return
    const c = moves[next++]
    if (c !== undefined) afterReplay(c, dir, taken)
  })
}

/** The take-out an op's receipt names, or null. */
function takenOutIn(answer: OutlineEditAnswer, i: number): TakenOut | null {
  const receipt = answer.receipts[i]
  return receipt !== null && receipt !== undefined && 'blocks' in receipt ? receipt : null
}

/**
 * Whether an edit's restore brought its row back somewhere other than the window landed it, outside its shared node
 * under ids of its own: the lists the window landed it in are read again, as a refused edit's are, though the edit
 * stands.
 */
export function restoredElsewhere(ops: readonly OutlineOp[], answer: OutlineEditAnswer): boolean {
  return ops.some((op, i) => op.kind === 'restore' && takenOutIn(answer, i) !== null)
}

/**
 * A delete was undone or redone the main process's way. Its undo restores the row, and when the row's place in its
 * shared node went meanwhile, the restore brings it back outside the node under ids of its own, `taken`: the step
 * keeps it. Its redo sent the delete under the new id with that take-out, which the main process took back first, so
 * the row went to the Trash under its old id as the delete put it there, and the next undo takes it out again.
 */
export function afterDelete(c: DeleteCommand, dir: Dir, taken: TakenOut | null | undefined): void {
  if (dir === 'redo') {
    if (c.takenOut !== undefined) takenBackLanded(c.takenOut)
    delete c.takenOut
    return
  }
  if (taken === null || taken === undefined) return
  c.takenOut = taken
  takenOutLanded(taken)
}

/** The local data service's calls a run of deletes replays with, named here so this file stands apart from it. */
interface RunCalls {
  restoreBlocks(blockIds: string[]): Promise<readonly TakenOut[]>
  trashBlocks(blockIds: string[], takeBack?: TakenOut[]): Promise<void>
}

/**
 * A run of rows deleted together (a selection's Delete) undone or redone in one call. Its undo restores them, and
 * answers a take-out for each row whose place in its shared node went meanwhile, which that row's command keeps as
 * `afterDelete` keeps one. Its redo sends the run with those take-outs, which the main process takes back first.
 */
export async function replayDeleteRun(svc: RunCalls, run: readonly DeleteCommand[], dir: Dir): Promise<void> {
  const ids = run.map((c) => c.blockId)
  if (dir === 'undo') {
    const taken = new Map((maybe(await svc.restoreBlocks(ids)) ?? []).map((t) => [t.root[0], t]))
    for (const c of run) afterDelete(c, dir, taken.get(c.blockId))
    return
  }
  const back = run.flatMap((c) => (c.takenOut === undefined ? [] : [c.takenOut]))
  await (back.length === 0 ? svc.trashBlocks(ids) : svc.trashBlocks(ids, back))
  for (const c of run) afterDelete(c, dir, null)
}

/**
 * The id a step's row stands under as its undo or redo starts, which a refusal rings the bell on: the id it was
 * recorded under, or the new id a take-out gave it. A move's, a Restore's or a cut's paste's take-out stands until its
 * undo takes it back, and a delete's stands from its undo until its redo.
 */
export function rowNow(commands: readonly Command[], primary: string | null, dir: Dir): string | null {
  return primary === null ? null : idNow(commands, primary, dir, 'blocks')
}

/** `rowNow` for a block's id or a place's, `id` as the step recorded it. */
export function idNow(commands: readonly Command[], id: string, dir: Dir, of: 'blocks' | 'places'): string {
  for (const c of commands) {
    if ((c.kind === 'trashBlock') !== (dir === 'redo')) continue
    for (const t of takenOutsOf(c)) {
      const pair = t[of].find(([from]) => from === id)
      if (pair !== undefined) return pair[1]
    }
  }
  return id
}

/**
 * How an undo or redo finds its row's editor on the frame after it lands, to put the caret back: under the id the
 * step recorded, or under the id a take-out pairs with it. An undo at the key lands a row it takes back under its new
 * id, and the main process's answer swaps the old one in; a redo lands it under the old id, and the answer swaps the
 * new one in. The frame can come before the answer or after it, and the caret, once in the row, follows the swap
 * (`taken-out-rows.ts`). The ids are read as the replay starts, before the answer changes what the step keeps.
 */
export function rowShown(commands: readonly Command[], primary: string): () => HTMLElement | null {
  const paired = commands.flatMap((c) => takenOutsOf(c).flatMap((t) => t.blocks.flatMap(([from, to]) => (from === primary ? [to] : []))))
  const ids = [primary, ...paired]
  return () => {
    for (const id of ids) {
      const el = document.querySelector<HTMLElement>(`[data-block-id="${cssEscape(id)}"]`)
      if (el !== null) return el
    }
    return null
  }
}

/** An answer as a stand-in for the main process may give it: none, where the types promise one. */
function maybe<T>(value: T): T | undefined {
  return value
}

/** The take-outs a command keeps, of the kinds that keep one: a cut's paste keeps one for each row it took out. */
function takenOutsOf(c: Command): readonly TakenOut[] {
  if (c.kind === 'pasteRows') return c.receipt.restored.flatMap((row) => (row.takenOut === undefined ? [] : [row.takenOut]))
  const t = c.kind === 'movePlacement' || c.kind === 'restoreFromTrash' || c.kind === 'trashBlock' ? c.takenOut : undefined
  return t === undefined ? [] : [t]
}
