import type { BlockKind } from '@aleph/shared'
import { historyStore } from './history-store.js'

interface ActiveRun {
  blockId: string
  before: string
  after: string
  beforeKind: BlockKind | null
  afterKind: BlockKind | null
}

let active: ActiveRun | null = null
// The last committed `after` per block. When a fresh run opens via
// `updateTextEdit` (no focus event yet — typing snuck in during a structural
// async handler), this gives us a real `before` so the first keystroke isn't
// absorbed into the new run's baseline.
const lastCommittedAfter = new Map<string, string>()
// True while history replay is mutating DOM. The replay dispatches a
// synthetic `input` event to cancel each block's pending autosave timer;
// without this guard that synthetic event would feed back into
// `updateTextEdit` and create a phantom run that oscillates with each undo.
let suspended = false

export function suspendCoalescing(): void {
  suspended = true
}

export function resumeCoalescing(): void {
  suspended = false
}

// Blocks whose typing never becomes an undo step: the draft a cell of a
// fixed property types into (docs/plans/select-property-picker.md). The
// draft is thrown away when the edit ends; the pick that ends it is the step.
const untracked = new Set<string>()

/** Keep `blockId`'s typing out of history from now on. */
export function untrackTextEdits(blockId: string): void {
  untracked.add(blockId)
}

function commit() {
  if (!active) return
  if (untracked.has(active.blockId)) {
    active = null
    return
  }
  if (active.before !== active.after || active.beforeKind !== active.afterKind) {
    historyStore.run(
      {
        kind: 'updateBlock',
        blockId: active.blockId,
        before: active.before,
        after: active.after,
        beforeKind: active.beforeKind,
        afterKind: active.afterKind,
      },
      active.blockId,
    )
  }
  lastCommittedAfter.set(active.blockId, active.after)
  active = null
}

/**
 * Begin a typing run. The run stays open across the entire focus session and
 * is committed only on blur, on the next undo/redo, or when focus moves to a
 * different block. No idle timer — pausing while typing must NOT close the
 * run, otherwise post-pause keystrokes go unrecorded and the next Cmd+Z
 * deletes them along with the prior committed segment.
 */
export function beginTextEdit(
  blockId: string,
  before: string,
  beforeKind: BlockKind | null = null,
): void {
  if (suspended) return
  if (active && active.blockId !== blockId) commit()
  if (active && active.blockId === blockId) {
    // Already tracking this block — keep `before` as the original snapshot.
    return
  }
  // Fresh focus session — drop any stale "remembered" baseline.
  lastCommittedAfter.delete(blockId)
  active = {
    blockId,
    before,
    after: before,
    beforeKind,
    afterKind: beforeKind,
  }
}

/** Update the latest content for the active run. */
export function updateTextEdit(
  blockId: string,
  after: string,
  afterKind: BlockKind | null = null,
): void {
  if (suspended) return
  if (!active || active.blockId !== blockId) {
    // No active run for this block. Open a fresh one. If we recently committed
    // a run for this block (e.g. via snapshotActiveTextEdit at the start of a
    // structural action), use that `after` as the new run's `before` so the
    // first keystroke after the snapshot isn't lost into the baseline.
    const remembered = lastCommittedAfter.get(blockId)
    active = {
      blockId,
      before: remembered ?? after,
      after,
      beforeKind: afterKind,
      afterKind,
    }
    return
  }
  active.after = after
  active.afterKind = afterKind
}

/** Force-commit the active runs, text and note, if any. */
export function flushTextEdit(): void {
  commit()
  commitNote()
}

// --- the note run (O6) -------------------------------------------------------
//
// A note is edited in its own element, so it keeps its own run: opened when
// the note gains focus, committed as one `setBlockNote` step by the same
// flushes that close a text run (blur, the next undo/redo, a structural
// action). Only one editor holds focus, so the two runs never interleave.

interface NoteRun {
  blockId: string
  before: string
  after: string
}

let activeNote: NoteRun | null = null

function commitNote() {
  if (!activeNote) return
  if (activeNote.before !== activeNote.after) {
    historyStore.run(
      { kind: 'setBlockNote', blockId: activeNote.blockId, before: activeNote.before, after: activeNote.after },
      activeNote.blockId,
    )
  }
  activeNote = null
}

/** Begin a note run from the note as it stood when the editor took focus. */
export function beginNoteEdit(blockId: string, before: string): void {
  if (suspended) return
  if (activeNote && activeNote.blockId === blockId) return
  commit()
  commitNote()
  activeNote = { blockId, before, after: before }
}

/** The note as it stands now. Opens a run if the focus event was missed. */
export function updateNoteEdit(blockId: string, after: string): void {
  if (suspended) return
  if (!activeNote || activeNote.blockId !== blockId) {
    commitNote()
    activeNote = { blockId, before: after, after }
    return
  }
  activeNote.after = after
}

/**
 * Capture the active run's state and clear it WITHOUT pushing yet. The caller
 * is responsible for pushing the returned snapshot at the right moment in the
 * history (typically AFTER recording a structural command, so Cmd+Z reverts
 * the typing first and then the structural action). During-await typing will
 * spawn a new run via `updateTextEdit` whose `before` is this snapshot's
 * `after` (via the lastCommittedAfter map).
 */
export interface TextEditSnapshot {
  blockId: string
  before: string
  after: string
  beforeKind: BlockKind | null
  afterKind: BlockKind | null
}

export function snapshotActiveTextEdit(): TextEditSnapshot | null {
  if (!active) return null
  const snap: TextEditSnapshot = {
    blockId: active.blockId,
    before: active.before,
    after: active.after,
    beforeKind: active.beforeKind,
    afterKind: active.afterKind,
  }
  lastCommittedAfter.set(active.blockId, active.after)
  active = null
  return snap
}

/** Push a previously-snapshotted run as an updateBlock command. No-op if unchanged. */
export function pushSnapshot(snap: TextEditSnapshot): void {
  if (snap.before === snap.after && snap.beforeKind === snap.afterKind) return
  historyStore.run(
    {
      kind: 'updateBlock',
      blockId: snap.blockId,
      before: snap.before,
      after: snap.after,
      beforeKind: snap.beforeKind,
      afterKind: snap.afterKind,
    },
    snap.blockId,
  )
}

// Wire the store so undo/redo can flush before popping the stack and so
// replay can suspend the coalescer while it mutates the DOM.
historyStore.setFlushTextEdit(flushTextEdit)
historyStore.setCoalescerControls(suspendCoalescing, resumeCoalescing)
