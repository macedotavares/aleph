# What the open drops reaches the shared record (backlog #114)

## The bug

The document your devices keep in step hears the index's writes through
temporary triggers of its own (`document/triggers.ts`), installed on the
session's connection when the document opens. The open of the workspace
(`openWorkspaceIndex`) writes the kept index before that, on the same
connection, with no trigger to hear it:

- it drops the blocks the files leave out (`settleInPlace`,
  `compactUnwritten`): a trashed row the Trash never showed, an empty row
  trashed before 2026-12-01, a field's own value, with their trash rows;
- it reads again by heading the files changed while Aleph was closed
  (`reloadByHeading` at the open), which removes the headings taken out in
  another editor.

The document then reads the whole index again when the files changed
(`readWhole`), which names every block, list and settings row the index
holds. A list loses the entry of a block gone, but the block's record, and
its trash row, are named by nothing and stay. Every computer's document keeps
them, and a computer that joins the document later writes them back into its
index. That is the five records in the item: blocks with records and trash
rows, placed in no list.

## The fix

The open installs the document's triggers on the kept index before its first
write. They are the same triggers the session uses, recording into the same
temporary table, so what the open drops or reads again is named exactly as a
session's write names it: a block's record, its lists, its settings rows. The
document's open finds them installed (`CREATE TEMP TRIGGER IF NOT EXISTS`)
and the names waiting, and the session asks it to read them at once
(`installDocument`, `changed()`). The translator reads each name against the
index and writes what differs: a record or a row gone goes from the
document, and reaches the other computers by the log.

A rebuild closes the kept connection, and the triggers with it. A document
that fails to open takes them down, so they record nothing for no one.

## Decisions (the plan's calls, yours to overturn)

- **The triggers, not a list of ids.** A list of what the compaction dropped,
  carried to the document, would name the blocks and miss the rest: the
  lists, the trash rows, what the stubs and the Library's filing changed,
  and the reload at the open. The triggers name all of it, and stay right as
  the passes change.
- **A rebuild at the open stays as it is.** A fresh index has no history of
  writes to hear. A block the old index held and the files lack is gone from
  the fresh one, and its record stays. A fix there compares the old index
  with the new before the old closes; it is a separate item if it matters.
- **An open in the jobs process** (a rebuild, or a join waiting) closes its
  connection: the names of a kept open there reach the document only when the
  job opens the document itself (a join), whose close reads them.

## Cost

The open's passes now fire the document's triggers: one insert into a
temporary table per row a write touches, the work the session's writes do
every time. The names reach the translator, which reads them in its ticks;
when the files changed the open already reads the whole index, a larger set.
No timing was taken here; the Mac's open timings hold it.

## States and motion

None: nothing on the screen changes.

## Tests

`electron/main/open-drops.test.ts`, with a session and its document:

1. A row trashed and then emptied, which the Trash never shows: after the
   next open drops it from the index, the record holds neither its block nor
   its trash row, and no list names it.
2. A row taken out of its file in another editor while Aleph was closed:
   after the open reads the file again, the record holds no block of it, and
   no list names it.

Both fail before the fix.
