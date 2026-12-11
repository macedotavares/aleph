# A cancelled undo or redo puts back all of its step or none (backlog #1243)

Filed 2026-12-02 from EA15d part 4 (`docs/plans/ea15d-waiting-screens.md`, the
caveat in its review). Planned and built in a cloud session, 2026-12-11.

## The gap

An undo or a redo replays its step's commands, one data service call each (or
one call for a run: rows trashed together, a tag taken off a run of rows).
A large write can be cancelled from its first slice to its last, and a
cancelled call rolls back whole and is refused with `LONG_WRITE_CANCELLED`.
The replay then stops (`replay-skip.ts`) and the step stays on its stack.
The calls before the cancelled one stay committed, though. Undoing a tag's
delete brings the tag block back and then puts the tag on its rows; cancel
the second call and the tag block is back while its rows are still untagged.
The window says nothing changed, and that isn't quite true.

## The call (the plan's call, yours to overturn)

**The replay puts back what it applied.** When a cancel stops a replay, the
units of the step it already applied are replayed the other way, last first,
and then the cancel goes on to the caller as today. The step stays on its
stack, and the workspace is as it was before the press.

The item suggested one transaction for the whole step's replay. That is not
taken, for these reasons:

- A step's calls are separate IPC calls, each awaited by the renderer. One
  transaction across them means holding the write line from the step's first
  call to its last (as `reserve` does for a reload's tries), with every call
  of the step carrying the hold's id so it isn't queued behind a read made
  meanwhile. That holds every window's reads for the length of every undo,
  small ones included, and adds an id to every call the replay makes.
- The save, the document and the take are parked only while a large write
  runs (`writing`). A step-wide transaction would park them for small steps
  too, or leave a half-made step for them to read.
- The undo and redo of every command are already each other's inverses: an
  undo followed by a redo is how a step travels between the stacks today. A
  putting-back is the same pair, cut at the unit where the cancel landed.

What the putting-back keeps:

- **Only what applied.** A unit skipped on the way (a stale target: a row
  trashed for good, a placement gone) is not put back. Its inverse could apply
  where it did not (a move skipped because the row moved since, whose redo
  would move it), and that would change what the step never touched.
- **A cancel while putting back doesn't take.** A unit of the putting-back
  that is cancelled (it was a large write, and Cancel was pressed again) runs
  again, until it lands. A second press can't leave half a step either. The
  window shows the putting-back's own large writes as any large write, Cancel
  included; hiding that Cancel while a step is put back is a change to the
  waiting screen and its words, left to the Mac's copy pass (below).
- **A refusal of another kind while putting back** is skipped, as the replay
  skips one, and the putting-back goes on.
- **The text editors.** The replay holds its text writes until the step lands
  (`replayHoldingText`); a cancelled replay never lands, so the held writes,
  the forward ones and the putting-back's, are dropped together and the
  editors keep the text they had. The typing coalescer's base follows each
  replayed text, forward and back, so it ends where it began.

Where it lives: `history-store.ts`, `replay` only. The loop is cut into units
(a run of trashed rows, a run of rows untagged, or one command), each applied
by `replayUnit`, which reports whether it applied. The main process and the
write line are unchanged.

## States and motion

No new UI. A cancelled undo or redo shows what it shows today: the waiting
screen's line until the cancelled write's end. A putting-back with a large
write of its own shows that write's line after it, as any large write shows
(300 ms run with as long to go). Motion: none new.

## Tests

`src/services/history/history-cancel.test.ts`:

- An undo cancelled at its second unit puts the first back (its redo), and the
  step stays to undo: the next undo replays it whole.
- A redo cancelled at its second unit puts the first back (its undo), and the
  step stays to redo.
- A cancel during the putting-back runs that unit again; the step stays.
- A unit skipped on the way is not put back.
- The existing cases (a cancel at the first unit puts nothing back; a refusal
  of another kind skips) hold as they are.

## Left for the Mac

- Whether the waiting screen should hide its Cancel while a step is put back,
  and what its line says then: words and a screen change, for the copy pass.
- An e2e of a large step cancelled mid-way (a tag's delete undone, Cancel
  after its first call) on the packaged app, with `ALEPH_SLICE_PAUSE_MS`.
