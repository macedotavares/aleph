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
 * What an undo or redo replayed at the key learned of its moves from the answer: the move ops come in the order the
 * step's moves replay (backwards for an undo), one for each, and each move's receipt is a take-out where it took one.
 */
export function movesAnswered(commands: readonly Command[], ops: readonly OutlineOp[], dir: Dir, answer: OutlineEditAnswer): void {
  const moves = (dir === 'undo' ? [...commands].reverse() : commands).filter((c) => c.kind === 'movePlacement')
  let next = 0
  ops.forEach((op, i) => {
    if (op.kind !== 'move') return
    const c = moves[next++]
    if (c === undefined) return
    const receipt = answer.receipts[i]
    afterReplay(c, dir, receipt !== null && receipt !== undefined && 'blocks' in receipt ? receipt : null)
  })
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

/**
 * The id a step's row stands under as its undo or redo starts, which a refusal rings the bell on: the id it was
 * recorded under, or the new id a take-out gave it. A move's or a Restore's take-out stands until its undo takes it
 * back, and a delete's stands from its undo until its redo.
 */
export function rowNow(commands: readonly Command[], primary: string | null, dir: Dir): string | null {
  if (primary === null) return null
  for (const c of commands) {
    const t = takenOutOf(c)
    if (t === undefined || (c.kind === 'trashBlock') !== (dir === 'redo')) continue
    const pair = t.blocks.find(([from]) => from === primary)
    if (pair !== undefined) return pair[1]
  }
  return primary
}

/**
 * How an undo or redo finds its row's editor on the frame after it lands, to put the caret back: under the id the
 * step recorded, or under the id a take-out pairs with it. An undo at the key lands a row it takes back under its new
 * id, and the main process's answer swaps the old one in; a redo lands it under the old id, and the answer swaps the
 * new one in. The frame can come before the answer or after it, and the caret, once in the row, follows the swap
 * (`taken-out-rows.ts`). The ids are read as the replay starts, before the answer changes what the step keeps.
 */
export function rowShown(commands: readonly Command[], primary: string): () => HTMLElement | null {
  const paired = commands.flatMap((c) => (takenOutOf(c)?.blocks ?? []).flatMap(([from, to]) => (from === primary ? [to] : [])))
  const ids = [primary, ...paired]
  return () => {
    for (const id of ids) {
      const el = document.querySelector<HTMLElement>(`[data-block-id="${cssEscape(id)}"]`)
      if (el !== null) return el
    }
    return null
  }
}

/** The take-out a command keeps, of the kinds that keep one. */
const takenOutOf = (c: Command): TakenOut | undefined =>
  c.kind === 'movePlacement' || c.kind === 'restoreFromTrash' || c.kind === 'trashBlock' ? c.takenOut : undefined
