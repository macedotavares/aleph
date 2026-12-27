import type { Command } from './types.js'

// Typing in a row of a node shared with other people
// (docs/plans/shared-node.md, D17): the step is the window's copy's own.
// Each copy keeps a Loro undo manager, which takes back this window's own
// operations and leaves the other members' words where they stand. The
// app's one history records a step that names the row and its node, in the
// place the typing coalescer would record the row's text, so Cmd+Z keeps its
// order across shared and private steps; undoing it asks the copy to undo.
//
// The window's copies register here when the first one opens
// (`shared-replica.ts`), so a window that shows no shared node never does,
// and every question below answers "not shared" at once.

/** What the window's copies of shared nodes answer the history. */
export interface SharedTextSteps {
  /** The shared node whose copy an editor of the row `blockId` is bound to, or null for a row no bound editor shows. */
  nodeOf(blockId: string): string | null
  /** Ends the step open in the copy that holds `blockId`, with what the row's editors hold and haven't written yet: true when it holds a change, which the copy can undo. */
  end(blockId: string): boolean
  /** Undoes or redoes the copy's last step of node `node`: the row it changed, as its text read before and after; null when nothing changed. */
  apply(node: string, dir: 'undo' | 'redo'): { blockId: string; from: string; to: string } | null
}

type SharedTextCommand = Extract<Command, { kind: 'sharedText' }>

let steps: SharedTextSteps | null = null

/** The window's copies, from the first one's open on. */
export function setSharedTextSteps(next: SharedTextSteps | null): void {
  steps = next
}

/** The shared node whose copy the row's editor is bound to, or null: a private row, an editor not bound yet, or a window that shows no shared node. */
export function sharedTextNode(blockId: string): string | null {
  return steps === null ? null : steps.nodeOf(blockId)
}

/** Ends the open step of a shared row: the command that undoes it, or null when it changed nothing. */
export function endSharedTextStep(blockId: string, node: string): SharedTextCommand | null {
  return steps?.end(blockId) === true ? { kind: 'sharedText', blockId, node } : null
}

/**
 * Undoes or redoes a shared row's step through its copy. What the row read
 * before and after is kept on the command, so the caret lands where the
 * text changed, as it does after an undo of private typing.
 */
export function applySharedText(cmd: SharedTextCommand, dir: 'undo' | 'redo'): void {
  const changed = steps?.apply(cmd.node, dir) ?? null
  if (changed?.blockId !== cmd.blockId) {
    delete cmd.shown
    return
  }
  cmd.shown = { from: changed.from, to: changed.to }
}
