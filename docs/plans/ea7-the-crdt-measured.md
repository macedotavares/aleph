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
- **A million**: grown the same way from evalspace, about 390 MB of Org,
  loaded once into an index of about 1.9 GB in the scratchpad. A load takes
  14 s at 100,000, so this one about two and a half minutes. The Mac has
  16 GB of memory, so each document is built and measured alone.
- The grown workspace repeats evalspace's content, so its text lengths and
  fields per block are evalspace's. What is measured is a cost per block and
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

## Measured, 2026-10-25

`pnpm crdt-measure` (`packages/desktop/audit/crdt/`), its results in
`audit/results/crdt-<size>-<document>.json`, which git ignores as the
probe's. 100,000 is the probe's grown workspace (106,311 blocks, 123,398
places). A million is that index copied ten times (`Growth`, 1,061,589
blocks): an index of a million would need a load of several GB beside your
session, and the Mac often has 3.5 GB free. Each load runs in a process of
its own; the times are medians of five, the memory each step's reading. The
native core is loro-swift's, run on the Mac (`packages/mobile/CRDTMeasure`),
the same core the iPhone runs.

### Loro at 100,000

| Document | Snapshot (zstd) | Load | First write | Read every block | WASM, loaded / every block read | Native, loaded / every block read |
|---|---|---|---|---|---|---|
| Lean | 48 MB (36) | 33 ms | 416 ms | 0.55 s | 98 / 216 MB | 147 / 244 MB |
| Lists | 58 MB (39) | 39 ms | 133 ms | 1.5 s | 120 / 135 MB | 178 / 120 MB |
| Tree | 48 MB (32) | 32 ms | 312 ms | 1.3 s | 99 / 187 MB | 147 / 143 MB |
| Rich | 55 MB (24) | 38 ms | 307 ms | 1.9 s | 112 / 194 MB | 167 / 177 MB |

- A load is lazy: 35 ms. The first write after it decodes the whole
  container it touches: the tree (310 ms), or the map holding every block
  (130 ms when each block is a map, 420 ms when each is a value).
- A loaded document holds about twice its snapshot in WASM, and three times
  on the native core: 1 to 2.4 KB a block, whatever the shape. The shapes
  move it by a third; the budgets need it cut to a half on the Mac and a
  third on the iPhone.
- A shallow snapshot loads eagerly, in 90 to 300 ms and with more memory
  (150 to 230 MB of WASM), so it saves nothing at an open.
- Electron's own Node holds the same memory as Node, its times within a
  fifth.

### Loro at a million

- **The WASM build can't make one.** Built in one process, Lean and Lists
  ran out of WASM memory, at single allocations of 320 and 416 MB past
  4 GB. So each copy was built onto the 100,000 document in a process of its
  own (33 MB of updates a copy, 8 s each), and the native core merged them:
  18 s, with a footprint of 8.4 GB, most of it compressed by macOS. Its
  snapshot's export took 55 s.
- **Tree**, 1,061,589 blocks in 1.27 million nodes:

  | | Native core | WASM | Electron's Node |
  |---|---|---|---|
  | Load | 0.70 s | 0.26 s | 0.40 s |
  | First write | 2.3 s | 9.1 s | 7.6 s |
  | Read every block | 21 s | 15 s | 17 s |
  | Memory loaded | 1.49 GB | 1.0 GB | 1.0 GB |
  | After the first write | 1.40 GB | 2.0 GB | 2.0 GB |
  | After every block read | 1.62 GB | 2.0 GB | 2.0 GB |

  Its snapshot is 491 MB (295 MB with zstd); its shallow snapshot 484 MB,
  which loads in 3.2 s into 1.9 GB of WASM.
- Tree at a million is ten times Tree at 100,000 within 2%, as Lean and Tree
  at two copies were twice. Lean, Lists and Rich are taken at ten times
  their 100,000 numbers: a merge of Lean's grows faster than Tree's 8.4 GB,
  and would swap your Mac for minutes while you work. Measured on request.

### Loro against the budgets

- **Memory**: every document misses on both devices. At a million Loro
  holds 1 to 2.4 GB where the Mac's budget is 1 GB and the iPhone's about
  650 MB. The iPhone runs the same native core, so its footprint is the
  Mac's native one; the phone's run would add only its allowance, and waits
  until a design fits.
- **The open**: 0.26 s in WASM, which can't build a million; 0.7 s on the
  native core, past the Mac's 0.5 s and within the iPhone's 1 s.
- **The first write after an open**: 2.3 s on the native core and 9 s in
  WASM, ten to forty times the quarter second, because it decodes a
  container that holds the whole workspace.
- **A write's operations, a day's import, two devices**: not measured. Each
  needs a document that fits, so they wait for your answer below.

### Automerge 3 at 100,000

`@automerge/automerge` 3.5.0, the same workspace with a list per parent (it
has no move and no tree), loaded into its handle with nothing materialised.
Its own `load` also builds the whole document as JS objects: 2.1 s and
490 MB for am-lists.

| Document | Saved (zstd) | Load | First write | Read every block | Resident, loaded / every block read |
|---|---|---|---|---|---|
| am-lists | 13.7 MB (13.4) | 0.85 s | 8 ms | 2.9 s | +250 / +283 MB |
| am-rich | 15.8 MB (15.5) | 6.2 s | 8 ms | 3.4 s | +2.2 / +2.2 GB |

Automerge saves a quarter of Loro's bytes and holds twice Loro's memory, and
its text per block holds ten times that. At a million, am-lists would hold
about 2.5 GB and load in 8.5 s, past WASM's 4 GB with its build. Its native
core (automerge-swift) is not measured: nothing at 100,000 suggests it holds
a quarter of that.

### What it says

No CRDT document holding the whole workspace fits the budgets at a million
blocks. The cost is the libraries' own, about 1 to 2.5 KB for each block in
memory, so no shape of one document brings it under 1 GB on the Mac or
650 MB on the iPhone; and a write after an open decodes a container as large
as the workspace, in 2 to 9 s. What does fit is a document a block's memory
times the blocks it holds: a document of 1,000 blocks loads in about a
millisecond, holds 1 to 2 MB, and decodes in its first write in about as
long, by the rates above. So question 2 comes back to you.

## The question back to you

**How the truth is held between your devices, now that one document can't
hold a million blocks.** It reopens the refactor plan's question 2 (your
answer of 2026-10-22: a CRDT, now, Loro pending this measure). A case:
someone with a million blocks ticks a task on their iPhone 13, which has
4 GB, then types a line on their MacBook.

- **Loro, in buckets** (recommended): the workspace as a fixed set of Loro
  documents, about a thousand, each holding the blocks whose ids fall in it
  and the child lists of those blocks; a device loads a bucket when it
  writes into it or another device's update reaches it. The tick loads the
  task's bucket, about 1,000 blocks and 1.5 MB, and writes one update; the
  line on the Mac loads its row's bucket and its parent's. A block's record
  never changes bucket, so an edit made during a move on another device
  survives it. A move is a remove from one parent's list and an insert into
  another's, as in the Lists document, so a row moved two ways on two
  devices can end in both places, until a repair after the merge removes
  one; the tree's single move is given up. A list that grows without bound
  (the Library, which files itself) is split or derived, which EA13's plan
  decides. Keeps your answers to questions 2 to 4: a CRDT, Loro, the phone a
  full peer.
- **The files stay the truth**: no CRDT. Each device writes Aleph's own
  operations to its log in the folder and applies the others' through its
  services; a heading changed on two devices keeps both, as live reload
  does. The phone's tick reaches the files when a Mac applies it, which
  reverses your answer to question 4 (the phone a full peer) for the
  intents a Mac applies; a second Mac converges by rules Aleph defines.
- **Loro, one document, the budgets raised**: one document holding
  everything, as planned. At a million it holds about 1.5 GB on each device,
  so phones with 4 GB are left out (reversing today's answer); the Mac runs
  Loro's native core as a Node addon, since WASM can't hold it; and each
  open decodes the whole document for 2 s in the background before its
  first write. The simplest sync, and the tree's single move kept.

Your answer, 2026-10-25: Loro, in buckets. EA7 goes on to measure them: a
bucket's size, a write's operations, a day's updates, two devices merged
with their repairs counted, and the iPhone building its store from every
bucket.

## The buckets

Planned 2026-10-25, after your answer. It measures the design that answer
names before EA13 is planned on it.

### What a bucket holds

- **Its blocks.** A block's bucket is a hash of its id (FNV-1a, 32 bits)
  modulo the bucket count, and never changes. A hash, because new rows' ids
  will be UUIDv7 (the refactor plan's question 7), whose first characters
  are their creation time: a day's rows would share them, and a bucket.
- **Each block's record**, as the Lists document keeps it: a map holding
  its text as a string, its kind, note, task, times and the rest of its own
  row, its tags by id, its fields and its hidden fields.
- **The settings that belong to a block**, in that block's bucket: a
  definition's, a tag's colour, lineage, task setting, children's tag and
  fields in order, a search node's query, a trail's question, a view, and a
  trashed block's time and places.
- **The child list of each of its blocks**: a movable list in the parent's
  bucket, each entry the block placed and a mark for a reference.
- **The Library's entries, in no list.** Each block's record says whether it
  has an entry, and the Library's order stays its view's, by creation, as
  today. At a million blocks the Library holds about 280,000 entries, the
  list without bound your answer names. Two devices filing the same row
  write the same mark, so filing needs no repair. Taken as Claude's call
  for the measure; EA13 settles it.

### Moves, and the repairs after a merge

As answered: a move removes the row's entry from one list and inserts one
into another, and the new entry names the parent it came from. Two repairs
follow a merge, each decided alike by every device from the merged state
and written by the device whose write lost (revised by the measure:
deleting an entry twice deletes it once, but two devices putting a row back
would put it back twice):

- **A row moved two ways**: two entries naming the same place they came
  from. The later stays, by Loro's order of operations, and the other goes.
  A clone made on purpose names no place it came from, so it is never taken
  for one.
- **A row put under its own descendant** on another device (A under B on
  the Mac, B under A on the phone): both are then out of reach of the
  roots. The later move goes back to the parent it came from, at the end of
  its list.

Weighed for the outline, and set aside as Claude's call: each place a
record in its block's bucket, ordered by the index's own position keys. A
move would be one value in one bucket, and a row moved two ways would land
in one place with no repair. But two devices appending to the same day
compute the same position keys from the same neighbours, so a merge would
interleave their rows one by one. A list keeps each device's run of rows
together, which matters whenever the phone captures into today while the
Mac types there.

### How many buckets

About a thousand, as answered, swept at a million blocks: 256, 1,024 and
4,096. Larger buckets cost each gesture more to load and decode; smaller
ones mean a day touches more of them, and the folder holds more files. The
count is picked from the numbers; how buckets map to files is EA13's.

### What the buckets' measure takes

A million is the probe's 100,000-block workspace grown ten times (`Growth`,
as for the single documents), built a bucket at a time, each saved and let
go before the next. For each bucket count:

1. **A bucket's size**: its snapshot, the median and the largest, all of
   them together, compressed with zstd, and the shallow snapshots.
2. **A bucket's load**: the load, the first write and a read of every
   block, the median and the worst over a sample of buckets; the memory a
   loaded bucket holds; and WASM's high-water mark after every bucket is
   loaded and let go in turn, since WASM's memory never shrinks.
3. **A write**: each gesture of the probe's catalogue (Enter, a typed word,
   Tab, Shift+Tab, a tick, a tag, a paste of three rows, a drag to another
   page, a delete and a restore, undo, redo, a capture filed) made through
   the main process's services on the 100,000 index, the rows it changed
   named by EA6's triggers, and turned into operations in the million's
   buckets, which hold that index's blocks as their first copy. Measured:
   the buckets touched, each one's load, cold and from a cache, the reads
   by id, the operations, the commit, and the update's bytes, which is what
   a device appends to its log for the write.
4. **A day**: 5,000 writes in a heavy day's mix (about 600 rows made, 3,000
   typed words, 300 indents and outdents, 200 ticks, 200 tags, 100 drags,
   100 deletes and restores, 100 captures, and the rest undo and redo) by
   the same path; then a second device, holding the million's buckets from
   before the day, takes it: the buckets touched, the bytes, the time, the
   events its import sends (what EA13's projection applies to the index and
   the files), and the memory.
5. **Two devices**: each with its own copy of the index and of the buckets,
   half a day's writes on each, among them the crossings (the same row
   moved two ways, the same row's text edited on both, A under B against B
   under A, the same row tagged on both); then each takes the other's
   updates: the merge's time, and the repairs counted and timed.
6. **A new device**: every bucket loaded once, every block read, the
   bucket let go: the time and the peak memory, in WASM, on the Mac's
   native core and on the iPhone. That is how the phone builds its store
   (M6), and a second Mac its index.

### A hit, for buckets

The budgets you answered, read for buckets:

- **A write**: the loads of the buckets it touches, its operations and its
  commit, in 10 ms of the main process's time.
- **The memory**: the buckets a device keeps loaded, as a cache, under 1 GB
  on the Mac and about 650 MB on the iPhone. The cache's size is picked
  from step 2.
- **The open**: an open loads no bucket. A device back after a day away
  takes the other devices' day, which is the 1 s budget, step 4.

A new device's build (6) has no budget; it is measured for M6 and EA13.

### The buckets' code

- `audit/crdt/buckets.ts`: an id's bucket, a bucket's builder from the
  index (grown), the translator from the rows a write changed to a bucket's
  operations, and the repairs.
- `audit/crdt/writes.ts`: the gestures through the services, a day's mix,
  and two devices.
- `pnpm crdt-measure buckets …`, its results in
  `audit/results/crdt-buckets-<label>.json`.
- `packages/mobile/CRDTMeasure`: a `buckets` command on the Mac and a test
  on the iPhone, each reading a folder of buckets as a new device would.
  As built: the test runs on the simulator only, since a package's tests
  need a host app on a device, so the iPhone runs `Host/`, a small app of
  the measure's own that reads the folder its launch names and writes the
  result to its Documents.

### Your steps, for buckets

The iPhone's run, as before: the phone on the cable, unlocked, with
Auto-Lock at Never, for about half an hour. Claude asks before it starts.

### The buckets' order

1. The builder at 100,000 with 1,024 buckets, about a hundred blocks each:
   the sizes and loads, which check the code.
2. A million at 256, 1,024 and 4,096 buckets: the sizes and loads.
3. The translator and the writes, then a day, then two devices.
4. A new device on the Mac, in WASM and on the native core.
5. The iPhone.
6. The write-up: the numbers in the ledger, the bucket count and the
   cache's size recommended, and EA13's plan begun.

### When the buckets miss

- **A day's import past 1 s**: a row made on a page takes its bucket from
  the page, its id carrying the bucket's number in its random part, so a
  day's rows share a few buckets. Measured next, with what a page that
  grows without bound does to its bucket.
- **A write past 10 ms**: the buckets move to a worker, which is then
  measured.
- **Memory past the budget**: the cache shrinks, and each eviction's cost
  is measured on the next write.

### The buckets' limits

- The grown workspace's ten copies share the anchors, so the roots' list
  and the Calendar's hold ten times one person's.
- A bucket's history grows with every write to its blocks. A year's growth
  is taken as a day's bytes times 365, and the shallow snapshot is how it
  would be trimmed.

## The buckets, measured (2026-10-25)

`pnpm crdt-measure buckets` (`audit/crdt/buckets.ts` and `writes.ts`), its
results in `audit/results/crdt-buckets-*.json`, which `buckets report`
prints as these tables. A million is the probe's 100,000-block workspace
grown ten times (1,061,589 blocks), built a bucket at a time in 49 to 52 s.
The writes are made through the services on the 100,000 index, and go into
the million's buckets, which hold that index's blocks as their first copy.
Times are on the Mac, in Node unless named, medians of five.

### A bucket, at a million

| | 256 buckets | 1,024 buckets | 4,096 buckets |
|---|---|---|---|
| Blocks a bucket, median (largest) | 4,148 (4,312) | 1,037 (1,149) | 259 (316) |
| Snapshots, all (zstd) | 591 MB (421) | 594 MB (413) | 602 MB (402) |
| A bucket's load, median (p95) | 1.65 ms (3.5) | 0.73 ms (1.2) | 0.41 ms (0.67) |
| Its first write, median (p95) | 3.4 ms (4.0) | 0.81 ms (1.3) | 0.24 ms (0.39) |
| Memory a bucket holds, loaded and read (WASM) | 6.6 MB | 1.9 MB | 0.6 MB |
| A new device reads every bucket | 9.4 s, 8.6 s in Electron's Node | 9.6 s, 8.9 s | 10.8 s, 9.9 s |
| Its peak WASM | 12 MB | 4 MB | 3 MB |
| The same on the native core, and its peak footprint | 15.6 s, 48 MB | 15.4 s, 10 MB | 16.5 s, 7 MB |

One document of the million (Tree, above): a load of 0.26 s, a first write
of 2.3 to 9 s, 1 to 2 GB held, every block read in 15 to 21 s.

### Below a million

Your question of the same day: whether buckets cost a smaller workspace
anything. A gesture loads only the buckets it touches, and they shrink with
the workspace, so its work and its memory shrink too. What stays is the
bucket count: the documents, their overhead of about 0.8 KB each, and a new
device's first read of all of them.

| | One document (Lists) | 1,024 buckets | 4,096 buckets |
|---|---|---|---|
| evalspace, 6,225 blocks: all (zstd) | 3.2 MB (2.2) | 4.0 MB (2.3) | 5.0 MB (3.0) |
| evalspace: a first write after an open | 11 ms | 0.08 ms, the bucket's load with it | 0.06 ms |
| evalspace: memory held | 16 MB | 1.5 MB at most | 1.4 MB at most |
| evalspace: a new device reads everything | 0.07 s | 0.2 s | 0.4 s |
| 100,000 blocks: all (zstd) | 58 MB (39) | 61 MB (44) | 65 MB (40) |
| 100,000: a first write after an open | 133 ms | 0.5 ms | 0.2 ms |
| 100,000: a new device reads everything | 1.6 s | 1.5 s | 1.5 s |

### A write, at a million

Each gesture of the probe's catalogue, its CRDT work: the reads by id, the
buckets' loads, the operations and the commit. Cold is with no bucket
loaded, warm the same change made again from the cache.

| Gesture | 256 buckets, cold; warm | 1,024 | 4,096 | Buckets it changes | Bytes |
|---|---|---|---|---|---|
| Enter | 20 ms; 0.12 | 5.9 ms; 0.09 | 2.2 ms; 0.10 | 2 | 353 |
| A typed word | 16.5 ms; 0.12 | 4.2 ms; 0.09 | 1.2 ms; 0.10 | 1 | 108 |
| Tab | 36 ms; 0.12 | 9.7 ms; 0.09 | 3.3 ms; 0.10 | 2 | 436 |
| Shift+Tab | 47 ms; 0.12 | 12.8 ms; 0.09 | 4.1 ms; 0.10 | 2 | 377 |
| A tick | 7.3 ms; 0.12 | 2.1 ms; 0.09 | 1.2 ms; 0.10 | 1 | 251 |
| A tag | 9.4 ms; 0.12 | 3.3 ms; 0.09 | 1.6 ms; 0.10 | 1 | 190 |
| A drag to another page | 23 ms; 0.12 | 6.9 ms; 0.09 | 2.7 ms; 0.10 | 2 | 389 |
| A delete | 5.6 ms; 0.12 | 4.2 ms; 0.09 | 1.3 ms; 0.10 | 1 | 144 |
| A paste of three rows | 33 ms; 20 | 9.4 ms; 5.8 | 3.9 ms; 2.8 | 4 | 814 |
| A capture filed | 20 ms; 7 | 5.5 ms; 2.3 | 2.3 ms; 1.1 | 2 | 372 |
| Undo, redo | 0.1 to 0.2 ms | 0.1 ms | 0.1 ms | 1 | 170 |

A cold bucket at 1,024 costs its file (0.34 ms), its snapshot (0.6 ms), the
updates the device holds beyond it (0.24 ms each, folded into a snapshot of
the device's own past eight), and the first touch of its map of blocks
(about 1 ms), so the work follows the bucket's size.

### A day, and another device taking it

A heavy day's 5,000 writes (the mix above) through the same path, with a
cache of 64 buckets; then a second device, holding the million's buckets
from before the day, takes its updates.

| | 256 buckets | 1,024 buckets | 4,096 buckets |
|---|---|---|---|
| A write, median / p99 / the worst | 0.14 / 27 / 71 ms | 0.19 / 9.0 / 63 ms | 0.22 / 3.7 / 18.5 ms |
| The day's CRDT work, all | 24 s | 8.3 s | 3.7 s |
| Buckets it changed | 256 | 852 | 1,455 |
| Its updates | 6,278, 1.0 MB | 6,280, 1.0 MB | 6,281, 1.0 MB |
| Peak WASM of the device writing | 831 MB | 198 MB | 49 MB |
| Another device takes it | 6.0 s | 4.1 s | 1.8 s |
| Folded by its writer first, one update a bucket | 0.44 MB, 5.4 s to fold | 0.50 MB, 3.8 s | 0.56 MB, 1.7 s |
| Another device takes it folded | 1.9 s | 1.7 s | 1.06 s (loads 0.43, imports 0.36) |

A cache of 256 buckets at 4,096 changed nothing in the day (p99 4.0 ms)
and held 159 MB: a day's new rows land in buckets nobody touched before.

### Two devices

Each with its own copy of the index and of the buckets, and today made
before they part; half a day's writes on each, and the crossings: a row
moved two ways, a row's text edited on both, two rows each put under the
other, a row tagged on both. Then each takes the other's updates, writes
the repairs its losing writes leave, and takes the other's repairs.

| | 256 buckets | 1,024 buckets | 4,096 buckets |
|---|---|---|---|
| Each takes the other's | 8.5 and 7.7 s | 3.1 and 3.2 s | 1.0 and 1.0 s |
| Repairs found | a row moved two ways, a cycle, two texts | the same | the same |
| Repairs written, each once | 4, in 144 ms | 4, in 42 ms | 4, in 10 ms |
| Buckets that differ after, of those changed | 0 of 254 | 0 of 833 | 0 of 1,423 |

The row tagged on both needs no repair: both wrote the same mark. The
second text is a row both devices typed into by chance.

### The iPhone

Your 15 Pro (iOS 27, 8 GB), on the native core through `loro-swift`, in a
release build of `Host/`, the measure's own app: a package's tests can't
run on a device, which needs a host app, and Aleph's app stays untouched.
A new device's read of the million, three runs a count, each its own
process:

| | 4,096 buckets | 1,024 buckets |
|---|---|---|
| Every bucket read | 16.5, 16.7 and 17.2 s | 16.3, 16.7 and 17.0 s |
| Of which the loads | 1.5 to 1.7 s | 1.2 to 1.7 s |
| Peak footprint | 12.5 MB | 15 MB |
| What iOS lets the app hold | 3.53 GB | 3.53 GB |

The phone reads as fast as the Mac's native core (15.4 to 16.5 s), and
holds 2% of its budget of about 650 MB: a phone with 4 GB, whose allowance
is about half the 15 Pro's, holds it as easily.

### Found on the way

- **A handle keeps its document alive.** Each container's handle, and a
  detached map's once it's attached, holds its whole document in WASM until
  the handle goes; a finalizer lets it go only once the event loop turns,
  and WASM's memory never shrinks. The first build of a million ran out of
  WASM's 4 GB this way. EA13's code lets every handle go as soon as it is
  used.
- **The change sets are the windows'.** A word typed into a node that 585
  rows hold as a field value named all 585 holders, since the index keeps
  each value's text beside its node, and the translator loaded 405 buckets
  to find nothing to write (1.5 s). A bucket keeps such a value by the
  node's id, so the measure reads field values from a trigger of its own.
  EA13 records what the document needs by its own triggers.
- **Repairs are written by the device whose write lost.** Two devices
  putting a row back would put it back twice (above).
- **A root a device only read** is there, empty, in its document alone: the
  same state, which a comparison of the two must leave out.
- **Not measured, and EA13's**: a day made on two devices before they meet
  is two days with one date unless a calendar block's id comes from its
  date; and a node's rename rewrites the label in every row that links it,
  each in its own bucket, since a row's text carries its links' labels as
  the file writes them.

### Against the budgets

- **A write**: met at 4,096, cold, by every gesture (1.2 to 4.1 ms), and
  over a day (p99 3.7 ms); warm, 0.1 ms. At 1,024 Tab and Shift+Tab take 10
  to 13 ms cold, and at 256 everything misses.
- **The memory**: met everywhere but at 256. At 4,096 a loaded bucket holds
  0.6 MB, the device writing a day 49 MB at its peak, and a new device
  3 MB in WASM and 7 MB on the native core.
- **The open**: an open loads no bucket.
- **Another device's day**: 1.06 s at 4,096 with the day folded by its
  writer; 1.7 s at 1,024 and 1.9 s at 256 the same way. Not measured: the
  day taken in two or more workers, which halves the 0.8 s of loads and
  imports when they split.
- **The iPhone**: met. A new device's read of the million holds 12.5 MB at
  its peak, where the budget is about 650 MB; it takes 16.7 s, which has no
  budget and is M6's to place.

### Recommended

- **4,096 buckets.** The only count whose cold writes meet 10 ms, and the
  quickest to take a day. A smaller workspace pays for it in documents:
  evalspace becomes 4,096 buckets of one or two blocks, 5.0 MB (3.0 with
  zstd) where one document is 3.2 MB, and a new device's first read takes
  0.4 s where it would take 0.07.
- **A cache of 64 buckets**, about 40 MB at a million.
- **A day folded by its writer**, one update a bucket, before others take
  it, and each bucket's updates folded into its snapshot past eight.
- **The CRDT work after the gesture's answer**: a row's write answers the
  window from the index first, so a cold bucket never holds a key back.
- **History**: a heavy day adds 0.56 to 1.0 MB of updates, a year 200 to
  370 MB, which shallow snapshots would trim.

### Where it ends

EA7 is done, 2026-10-25. Its numbers are in the ledger
([`efficiency-audit.md`](../efficiency-audit.md), The CRDT, measured), and
EA13's plan is begun in
[`ea13-devices-in-sync.md`](./ea13-devices-in-sync.md) from them, with the
bucket count among its Decide first questions.
