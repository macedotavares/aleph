# A list entry waiting for its block

Backlog #111: a list whose entry names a block no import has brought yet is
written into the index without it and kept waiting; an edit to that list
meanwhile made the translator set the document's list to the index's,
taking the waiting entry out on every computer. Planned and built in a cloud
session on 2026-12-10 and 11, at the user's word to plan and build without
stopping. The calls below are the plan's, the user's to overturn. Area:
devices in step (`docs/engine.md`).

## How it happens

A block's record and its parent's list live in two buckets (`bucketOf`). A
log can hold the list's update before the block's: the translator reads 10
ids a tick and the log is written between ticks, a sync tool can deliver a
log in two parts, and an import keeps an update whose operations wait for
others (`pending`). The taker's applier then writes the parent's list
without the entry (`writeList`: an entry whose block the index doesn't hold
waits), names the parent in `Applied.waiting`, and the document reads it
again at each take until the block comes.

Meanwhile the taker's own edit to that list (a row added, moved or taken
out) names the parent to the translator, which wrote the index's list into
the document (`writeLists`, `setList`): every entry the index's list lacks
is deleted, the waiting one among them. That delete is an operation like any
other, so every computer took the entry out. When the block's record came,
it had no place in any list.

A second gap, found on the way: `waiting` lived only in memory. After a
restart the taker forgot the parent, so a take bringing the block wrote its
record and no placement, and the index lacked a place the document held,
for the next edit of the list to take out.

Reproduced first, by `devices-waiting.test.ts`: device A makes a row under
Home in a bucket of its own; its log is written again without the row's
record (`holdBack`); B takes Home's list, then adds a row of its own under
Home. Before the fix, B's document lost A's row at that edit.

## The calls

- **The applier names what each waiting list waits for**:
  `Applied.awaited`, the blocks of the entries it left out (every entry of a
  list whose parent the index lacks). Only the applier knows an entry
  waits: the translator alone can't tell a block that hasn't come from one
  this computer deleted for good in an earlier tick, whose record is gone
  too.
- **The translator keeps those entries**: writing a list, it adds the
  document's entries whose block is awaited and still not in the index,
  each after the entry it follows in the document's list (`withWaiting`).
  A parent gone from the index keeps none: its list goes with it.
- **The waiting lists and their blocks outlive a restart**: kept in
  `document.db`'s meta under `waiting` (`document/waiting.ts`), written at
  each take and landing, read when the document opens, and by the
  translator when it writes a list (one keyed read a pass). The open's read
  into the index names the waiting lists, as a take does, since what it
  leaves waiting replaces what was. The store's meta is app data, not the
  index: no migration.
- **The related finding** (#111's second paragraph: a row kept by one
  device's edit while the other deleted it for good, seed 4 of the walk) is
  looked at, not changed: `devices.test.ts`'s two walks pass at six seeds,
  seed 4 among them (`docs/cloud-runs.md`, 2026-12-10 and 11).

## Tests

- `devices-waiting.test.ts`: the waiting entry stays in the document
  through an edit to its list, and its row lands under Home on both
  computers once its record comes; the same across a restart of the taker;
  `withWaiting`'s placing of entries. The first case fails without the
  translator's change, the second without the meta.
- The document folder's tests, 17 files, and `devices.test.ts`'s walks with
  `DEVICES_SEEDS=6`.
