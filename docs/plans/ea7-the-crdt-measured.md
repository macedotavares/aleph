# EA7 — The CRDT, measured

The efficiency refactor's fifth stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA7). Your answer of
2026-10-22 to the refactor plan's question 2: a CRDT holds the truth between
your devices, the org files its projection, and Loro is the choice pending
this measure. Planned 2026-10-25, from Loro's documentation and its 1.17.1
release (2026-10-22), the index's schema, EA6's change sets and the probe's
grown workspaces.

It answers whether Loro holds a workspace of a million blocks on the Mac and
on the iPhone within the target, and in which shape. EA11, EA12, EA13 and M6
are planned on its numbers. If Loro misses, Automerge is measured beside it,
and question 2 comes back to you with both.

The stage builds nothing the app runs. Taken as Claude's call: its code
stays in the repo, a measure to run again, as the probe's does. Nothing the
user sees changes, so it names no states and no motion.

## Loro, as of 1.17.1

- **Containers**: a map (a key holds a value or a container, the later write
  winning), a list, a movable list (an item moved or set in place), a
  movable tree (a node has one parent, a move is one operation, siblings are
  ordered by a fractional index, and a move that would make a cycle is
  refused, or has no effect when it arrives in a merge), text (merged by
  character), and a counter.
- **Encodings**: a snapshot (the state and the history), a shallow snapshot
  (the state with the history trimmed at a version, as a shallow clone: a
  peer syncs with it only from that version on), and the updates since a
  version, which is what another peer lacks.
- **Lazy loading**: since 1.0 a snapshot keeps the state and the history in
  blocks of about 4 KB, each decoded when first read. Its documentation
  quotes a text document of millions of operations loading in 1 ms, and in
  0.37 ms from a shallow snapshot. A document of a million small containers
  is what this stage measures.
- **Mergeable children**: a map's child container can take its identity
  from its parent, its key and its type (`ensureMergeableMap(key)`), so two
  devices that create the same child end with one.
- **Bindings**: JS through WASM (`loro-crdt`) and Swift through UniFFI
  (`loro-swift`, which its README calls experimental), both at 1.17.1, on
  one Rust core and one encoding.
- **WASM is 32-bit**: a document in the Mac's main process has 4 GB at
  most, whatever the machine holds. The iPhone runs the native core, bounded
  by what iOS lets an app hold, which `os_proc_available_memory()` reports.

## What the document holds

What the org file and the trash file hold, so both can be its projection:

- **Each block's own row**: its text, kind, note, task state and closed
  time, planning, code header, other names, template tag and source, last
  repeat, created and updated times, and a clipping's place and document.
- **Its tags**, by the tag block's id. The index keeps them by name, so a
  rename rewrites every carrier. In a document two devices share, a tag
  renamed on the Mac while the phone tags a row with the old name would
  leave that row on a tag that no longer exists. By id, a rename is one
  write. The org file still writes names.
- **Its fields**: each field's values in order, each a text or a node.
- **The schema and the settings**: each definition's settings; each tag's
  colour, the tags it extends, its children's tag, its task setting, its
  trail and clippings marks, and its fields in order with their required
  marks; search queries and trails; views; hidden fields.
- **The trash**: each trashed block's time and the places it held.
- **The outline**: every place of every block, in order, a clone's places
  included.

Left out: what the index derives (links, counts, kinds, the full-text
tables), History, which stays git's, and graph positions and image widths,
which V2 keeps in `.aleph/`. Whether those two sync through the document is
EA13's to decide.

## The shapes

The refactor plan put the document's shape to this stage. Three choices,
each with a case.

**The outline.**

- **Lists**: a movable list for each parent, in a map keyed by the parent's
  id, each entry a place (its block, and whether it is a reference). A clone
  is its block in several lists, and a move to another parent is a delete
  from one list and an insert into another. You move a row under Sapiens on
  the Mac while the phone moves it under today: after the merge it is in
  both, a clone nobody made, until a repair after each merge removes one.
  You put A under B on the Mac while the phone puts B under A: after the
  merge each sits under the other and both are gone from the outline, until
  a repair puts one back. A list decodes when first read, one parent at a
  time.
- **Tree**: a movable tree of blocks. Each block is one node at its home
  place, where the file writes it in full, with its children under it; each
  of its other places is a leaf node naming it, where the file writes a link
  line. The row moved two ways lands in one place, by the later of the two
  moves, and the cycle is refused. When a clone's home place goes, its node
  moves to one of its other places, taking that leaf's position, and its
  children go with it. The tree is one container, so its first read decodes
  every node: at a million, that is the cost to measure.

**A block's fields.**

- **Maps**: a map for each block, so the Mac changing a row's text while
  the phone ticks it keeps both.
- **Values**: each block one value in a single map. It costs a container
  fewer per block, and the later of two edits to one block wins whole: in
  the case above, the tick would undo the text, or the text the tick.

**A block's text.**

- **A string** in its map: of two edits to one row's text on two devices,
  the later wins, and the app keeps the other beside it as a copy, as the
  live reload does today with a heading changed on both sides.
- **Loro's text**, merged by character, which shared editing in phase 4
  wants. It costs a container for each block, and a history for each
  character.

Four documents are measured, each a combination:

| Document | Outline | Fields | Text | What it shows |
|---|---|---|---|---|
| Lean | Lists | Values | A string | the floor: the least a block can cost |
| Lists | Lists | Maps | A string | what the maps cost, beside Lean |
| Tree | Tree | Maps | A string | what the tree costs, beside Lists |
| Rich | Tree | Maps | Loro's text | what merged text costs, beside Tree |

## What is measured

At 100,000 and 1,000,000 blocks, each document on the Mac, then each one
that meets the Mac's budgets on the iPhone. Each timed step runs five times,
and the median and the worst are kept; a million's build runs once.

1. **The build** from the index, as a first open of today's workspace would
   make the document once: its time.
2. **The size**: the snapshot and the shallow snapshot, each also
   compressed, which is what iCloud carries.
3. **The load** from its snapshot: the load itself, then the first write,
   which decodes what it touches, then a read of every block, which is what
   a rebuild of the index from the document reads.
4. **The memory**: the process's resident memory and the WASM memory after
   each step; on the iPhone, the app's footprint and what
   `os_proc_available_memory()` leaves.
5. **A write**: each writing gesture of the probe's catalogue (Enter, typing
   a word, Tab, Shift+Tab, a tick, tagging a row, a paste of three rows,
   dragging a row, deleting a row and restoring it, undo, redo, a phone
   capture filed), made through the main process's services on the grown
   workspace's index, its change set drained as EA6's are, and turned into
   the document's operations: the index's reads by id, the operations, the
   commit, and the update's bytes. Those bytes are what a device writes to
   the folder for the write.
6. **A day**: each gesture's bytes times a heavy day's writes, taken as
   5,000 (a write every six seconds for eight hours); and the time to import
   a day from another device into a document of a million, with the events
   the import sends, which EA13's projection would apply to the index and
   the files.
7. **Two devices**: a document forked, each copy taking half a day's writes,
   some of them crossing (the same row moved two ways, the same row's text
   edited on both, A put under B against B put under A), then merged: the
   merge's time, and for Lists the repairs it needs, counted.
8. **A save of the whole**: a snapshot exported at a million, which a device
   would write now and then to compact its updates.

The Mac's measure runs in Node with the desktop's own services and the WASM
build the main process would load. The load and the memory steps run again
in Electron's own Node (`ELECTRON_RUN_AS_NODE=1`), whose V8 the main process
runs, so the WASM ceiling and the heap are the app's.

## What counts as a hit

The target is a quarter second for every gesture at a million blocks. The
document's share, proposed (Question 1):

- **A write**: its operations and its commit in 10 ms or less of the main
  process's time. Keys pass through that thread on their way to the window,
  and your rule of 2026-10-24 has a row's gestures always feel
  instantaneous. A document that takes longer moves to a worker, which is
  then measured too.
- **The open**: the document loaded in 0.5 s on the Mac and in 1 s on the
  iPhone.
- **The memory**: 1 GB or less on the Mac, where WASM's ceiling is 4 GB; on
  the iPhone, about 650 MB or less, which leaves the store and the outline
  room on a phone with 4 GB (Question 2's answer; 1 GB was proposed, for
  phones with 6 GB).
- **Another device's day**: imported in 1 s.

Sizes have no budget. They are measured for EA12 and EA13.

## The data

- **100,000 blocks**: the probe's grown workspace (`pnpm grow-workspace`):
  39 MB of Org, and an index of 192 MB.
- **A million**: grown the same way from showoff, about 390 MB of Org,
  loaded once into an index of about 1.9 GB in the scratchpad. A load takes
  14 s at 100,000, so this one about two and a half minutes. The Mac has
  16 GB of memory, so each document is built and measured alone.
- The grown workspace repeats showoff's content, so its text lengths and
  fields per block are showoff's. What is measured is a cost per block and
  per operation, which is what the bounds need.

## The code

- `packages/desktop/audit/crdt/`: the four documents (a builder from the
  index and a translator from a change set for each), the measure, and
  `pnpm crdt-measure --workspace <folder> --document <name>`. `loro-crdt`
  1.17.1 joins the desktop's dev dependencies, so nothing ships with it.
- `packages/mobile/CRDTMeasure/`: a Swift package depending on `loro-swift`
  1.17.1, with one test that loads the Mac's documents and measures them,
  run on the phone by `xcodebuild test`. The documents ride in its test
  bundle, copied there by the Mac's measure into a git-ignored folder. The
  app's own project is untouched.
- The numbers: `packages/desktop/audit/results/crdt-*.json`, a section in
  the ledger, and EA13's plan, which starts from them.

## Your steps

Only the phone's run needs your hands: the iPhone on the cable, unlocked,
with Auto-Lock at Never, for about half an hour, during which the phone is
busy. Claude asks before it starts.

## Order

1. The four documents on the Mac at 100,000, Rich first: its memory at
   100,000, times ten, against WASM's 4 GB says early whether a million fits
   at all.
2. A million: grown, indexed, and each document built, measured and deleted
   before the next.
3. The writes: the probe's gestures through the services at 100,000, each
   change set turned into each document's operations; then the same at a
   million, on its index.
4. Two devices: a document forked, a day split, the copies merged.
5. The iPhone: each document that met the Mac's budgets, at both sizes.
6. The write-up: the numbers in the ledger, the document recommended with
   its reasons, EA13's plan begun, and question 2's answer standing or back
   with you.

## When a document misses

- **The Mac's memory**, past the budget or near 4 GB: the native core is
  measured beside the WASM build, as a Node addon of Loro's Rust crate (the
  Mac has Rust), before the miss is called Loro's.
- **The tree's first read at a million**: Lists decodes the outline one
  parent at a time. Tree's merges then weigh against its load, and that
  trade comes to you with both numbers.
- **Every document**: Automerge is measured beside Loro, and question 2
  comes back to you.

## Limits

- The Swift binding calls itself experimental. The measure says whether it
  holds a million, and EA13 and M6 inherit what it finds.
- One phone is measured, your iPhone 15 Pro, with 8 GB. A smaller phone is
  held to by the memory budget; its times are slower by its chip.
- The document keeps a history of every write. The shallow snapshot is how
  it would be trimmed, and its size is measured.

## Questions

1. **What counts as a hit.** The budgets above: a write in 10 ms of the main
   process's time, the open in 0.5 s on the Mac and 1 s on the iPhone, 1 GB
   of memory on each, another device's day imported in 1 s, all at a million
   blocks. A case: at a million, you open Aleph on the MacBook; the document
   loads beside the kept index, and holds 1 GB of the main process's memory
   from then on. Recommended: these budgets. Looser: 2 GB of memory on each,
   half of WASM's ceiling. Tighter: 512 MB on each, which leaves room for
   the rest of what Aleph holds at a million (the semantic vectors, 384 MB
   as int8, and the writer's model until EA12 splits the file).

   Your answer, 2026-10-25: the plan's budgets. The iPhone's memory budget
   follows Question 2's answer.

2. **Which phones the memory budget holds for.** A document takes the same
   memory on any phone; what iOS lets an app hold grows with the phone's
   memory. A case: after the first public release (phase 3), someone keeps
   a workspace of a million blocks on an iPhone 13, which has 4 GB.
   Recommended: phones with 6 GB or more, measured on your 15 Pro, with 1 GB
   as the budget. Narrower: your 15 Pro alone, whose allowance the measure
   reads. Wider: phones with 4 GB too, the budget scaled with the memory to
   about 650 MB.

   Your answer, 2026-10-25: phones with 4 GB too. The document holds about
   650 MB or less on the iPhone at a million blocks, measured on your 15 Pro;
   the Mac's budget stays 1 GB.
