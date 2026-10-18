# LR1 — Live reload

An edit made to the org file outside Aleph, while Aleph runs, reaches the
open window within a second or two: Emacs, `git pull`, a sync service, or
Claude filing the backlog. Edits on both sides land together; the only case
that asks is one heading changed on both sides in the moment Aleph holds an
edit it hasn't saved.

Your answers, 2026-10-19: the backlog moves into the workspace, under
🔘 Aleph › ✅ Tasks ([`backlog-in-aleph.md`](./backlog-in-aleph.md)), and
Claude reads and writes it there. Live reload comes first, ahead of VZ3,
and until it ships Claude writes the file only with Aleph quit. The
`TASKS.md` item "Live reload" (Org file & data integrity, waiting for
phase 2) comes forward into phase 1 as this stage; phase 2's capture filing
(M2) builds on its watcher.

## What happens today

- Aleph reads the file at launch, and notices a change made outside it at
  three moments only: the next save, quit, and the next launch
  (`outside-edit.ts`, `workspace-session.ts`). Nothing watches the file.
- At a save, the alert offers Load the File or Keep Aleph's Version, and
  the version not kept goes to a recovery file in the index folder. The
  save is caused by an edit, so the edit that caused it is always in
  Aleph's version: Load the File sends it to the recovery file.
- Load the File reopens the session with a rebuild and reloads every
  window (`index.ts`, `reopenWorkspace`), which loses the caret, the scroll
  and the undo history.
- CLAUDE.md's rule, "a file changed outside Aleph is never loaded or
  written over without asking", is what the alert enforces.

## Measured (2026-10-19, a copy of `showoff.org`, the packaged build)

| What | Measured |
| --- | --- |
| The file | 755 KB, 3,944 headings |
| A rebuild from the file | 218 ms |
| An open of the kept index | 9 ms |
| A full render, the first save of a session | 52 ms |

P1 measured 11.5 s for a rebuild at 100,000 blocks, so a rebuild per
reload serves workspaces far past this one. The catch-up per heading the
`TASKS.md` item sketched (apply only the headings that changed, through the
load's rules) waits for a workspace whose rebuild is felt: the loader's
repair passes (Library filing, tag templates, clone repairs) reach across
the whole file, which makes a per-heading load a stage of its own.

## Design

### Noticing

A watcher on the workspace folder (`fs.watch`), since a sync service or an
editor often replaces the file by a rename, which a watch on the file
itself loses. Events for other names are ignored. After 300 ms with no
further event, `changedOutside` decides, as at a save: the size and time
first, then the hash Aleph recorded at its last write, so Aleph's own
writes, and a sync service that only touches the file, reload nothing.

A write in progress is read whole or not at all: a file that doesn't parse,
or ends mid-heading, waits for the next event.

### Nothing pending: reload in place

When Aleph holds no unsaved edit (no save waiting, and the index clean):

1. History records the file's version, writer `outside`.
2. The session reopens from the file, the path Load the File takes, with
   no question and no window reload.
3. Every window hears `workspace:reloaded`, with the IDs whose headings
   changed, and refetches what it shows: the page in view, the sidebar,
   References, search nodes, the graph. Tabs, the caret, the scroll and
   the selection stay. A page whose node went is left for its nearest
   ancestor still there, as a delete in Aleph leaves it.
4. The semantic index embeds what changed, as after a save.

### Aleph holds an unsaved edit: merge by heading

Aleph holds an edit for at most a second before its save. A change from
outside that lands in that second is merged, three ways:

- **base**: the text Aleph last wrote (the session keeps it with the hash);
- **ours**: a full render of the index (52 ms);
- **theirs**: the file.

Each text splits into blocks by `:ID:`. A block is its own text (the
heading line, the drawer, the note) and its list of children (their IDs,
and the bare placement lines, which carry no ID and belong to their
parent's list). Per block:

- Its own text changed on one side: that side's text.
- Changed on both sides to the same text: that text.
- Changed on both sides differently: a conflict (below).
- Deleted on one side and unchanged on the other: deleted.
- Deleted on one side and changed on the other: a conflict.
- New on either side: kept.

Each list of children merges as a sequence, three ways: an insertion on
either side is kept, and two insertions at the same place keep both,
Aleph's first. A block moved on one side moves.

The merged text is written to the file, recorded as Aleph's, and the index
reopens from it as above. History records the file's version (`outside`)
and the merged one (`aleph`).

### A conflict

The one heading changed on both sides: Aleph's text stays on it, and the
file's version goes beside it as a copy with a fresh ID, its first child
row saying "Changed outside Aleph at <time>; Aleph's edit kept above". The
toast says so. Nothing waits for an answer.

### What the rule becomes

CLAUDE.md's "never loaded or written over without asking" becomes: never
written over; loaded without asking when nothing of Aleph's is lost, merged
when Aleph holds unsaved edits, and a conflict settled as question 3 says.
A file changed while Aleph was closed meets an index with no unsaved
edit, so a launch loads it without asking, as the alert's default did,
and History records it. Quit writes what is pending through the same
merge. The alert and its recovery files go.

## States and motion

The window's content changes under the user. Rows whose text changes
take no motion, as a save takes none; a row added or removed outside
appears or goes as a row moved by another tab does (design-system
Motion); the page never flashes or reloads.

The toast, a new primitive with a design-system entry:

- **Hidden**: nothing on screen.
- **Shown**: at the bottom centre of the window, "Updated from the file:
  3 headings", or "… 1 kept beside yours" after a conflict. It rises 8 px
  and fades in over `fast`.
- **Leaving**: after 3 s it fades out over `slow`; a second reload while
  it shows replaces its text in place and restarts the 3 s.
- **Reduce Motion**: it fades, with no rise.

## Tests

- The merge, as a pure function over three texts: each case above, with
  placement lines and value headings (`:KIND: value`, written under their
  first holder) among the children.
- The session: an outside write with nothing pending reloads and keeps the
  window; with an edit pending, both edits are in the file and the index;
  Aleph's own saves reload nothing; a half-written file waits.
- The kept-index invariant: after a reload, the index equals a rebuild of
  the file (`kept-index.test.ts`).
- e2e: a row typed in Aleph and a heading appended to the file in the same
  second both survive, the caret where it was.

## Decide first, answered 2026-10-19

1. **Undo across a reload**: the undo history stays, and an entry whose
   blocks changed outside is dropped when reached, with the bell, so an
   undo never reverts an edit made outside.
2. **The notice**: a quiet toast, "Updated from the file: 3 headings",
   for 3 s. The toast is a new primitive, built here first with a
   design-system entry for your judgement; the expansion guard
   (Outliner, `TASKS.md`) takes it after.
3. **A heading changed on both sides**: Aleph's text stays, and the file's
   version of that heading goes beside it as a copy, its first child row
   saying where it came from, so nothing is lost and nothing waits; the
   toast says so.
4. **A file changed while Aleph was closed**: the launch loads it without
   asking, and History records it as an edit made outside. The alert goes.
