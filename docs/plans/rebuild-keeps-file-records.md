# A rebuild behind the window leaves unchanged files alone (backlog #100)

## The bug

An index another version of the load built serves at the open while the jobs
process builds a fresh one from the files (EA11, `rebuild-behind.ts`). Once
built, the session catches the fresh index up by heading and swaps it in
(`session/swap.ts`, `swapBehind`). The new writer renders the whole folder at
its first save ("the index was built again"), and the save writes each file
whose rendered text differs from the blob the index records for it
(`session/save.ts`, `changesFrom`).

The fresh index recorded no org file. `carryLocalState` brought over graph
positions, image widths, the settings, the record of the `.aleph` copies
(`aleph_file_state`), the Library's view and the calendar's days, but not the
record of the org files (`org_files`), and a load records none. So the first
save after the swap found no blob for any file and wrote all of them, with the
same bytes, and iCloud uploaded the whole workspace again. It came back at
every `LOAD_VERSION` raise, which the efficiency work makes often.

The open that rebuilds at once (an index moved aside, or no worker) and the
reload's rebuild take a different path, `openWorkspaceIndex`, which compares
with the kept index's records and records what it writes. They wrote nothing
needless, and nothing changes there.

## The fix

`carryLocalState` carries `org_files` too: path, blob, size and time, as the
serving index holds them right after the swap's last save. The first save
writes the files whose render differs from those blobs, and removes, as a whole
render does, a recorded file it no longer writes.

What could go wrong: a write owed and skipped. The records describe the folder
as the serving index last read or wrote it, after the session's pending edits
were saved (`swapBehind` settles and saves before it opens the fresh index),
and after any edit made outside Aleph meanwhile, which the serving index took by
heading. So a file whose render the new load changes still differs from its
record, and is written. A file the catch-up changed is rendered with it.

## States and motion

None: nothing on the screen changes.

## Tests

`rebuild-behind.test.ts`, "leaves alone the files whose text the swap didn't
change, and records each": a workspace whose index another load built, every
file a day old; the session opens, the rebuild runs, the swap lands. No file's
time moves, and the swapped index records every file. It fails before the fix
(all four files written). The first case of the file holds that an edit made
while it built, and one pending at the swap, still reach the files.
