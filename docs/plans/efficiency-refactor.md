# The efficiency refactor: a million blocks, every gesture a quarter second

The fixes for what the efficiency audit found, EA3 onward
([`efficiency-audit.md`](./efficiency-audit.md), Stages). Planned on
2026-10-22 from the ledger ([`docs/efficiency-audit.md`](../efficiency-audit.md),
EA2, 2026-10-21), the notes of that night (`efficiency-audit.md`, Notes for
the refactor plan), the roadmap read end to end, and the code.

Your answers of 2026-10-21, the evening, set what it has to reach:
**1,000,000 blocks, every gesture a quarter of a second or less**, paged and
stored per node; a folder of `.org` files, a save writing only the files
that changed; the phone always current; live search re-testing only what a
write touched; and the folder, the snapshot and the reload designed for two
writers. Your words: "i don't want aleph failing on people months or years
after they've decided to commit to it."

Thirteen stages, EA3 to EA15, each its own PR with a test that counts
(calls, statements, bytes, renders), in the ledger's order where the code
allows ([Order, and why](#order-and-why)). Eight decisions came first,
answered on 2026-10-22, each naming the recorded answer it reverses; more
are put in their stages, with the measurements they need. The budgets come
last. Two stages for the phone follow in phase 2, M6 and M7, from your
answers.

## The target, made concrete

At a million blocks (about 390 MB of Org today; a decade of daily notes, or
a large import, with years of History):

- **Nothing a gesture does reads the whole workspace.** No statement on its
  path scans `blocks`, `placements`, `block_properties` or
  `block_property_values` whole; no list is read whole, in the main process
  or across IPC; no walk, model or rebuild of the whole workspace.
- **The work a write leaves behind is the size of the write.** A save writes
  the files it changed, History hashes those, the other devices receive what
  changed, the semantic index embeds the documents that changed, and the
  search nodes re-test the blocks that changed.
- **Memory holds what is in use.** Three things hold the whole workspace
  today: the writer's serializer model with every placement's rendered lines
  (`org-sync/org-writer.ts`), the snapshot's read of every text
  (`TextReads`, `org-sync/snapshot.ts`), and the semantic worker's vectors,
  32-bit floats at 1.5 KB a block, 1.5 GB at a million
  (`semantic/vector-store.ts`). A fourth comes with the CRDT, its document
  on every device, the phone included: the spike (EA7) measures what it
  holds before anything stands on it. The first two left the main process
  in EA12b (2026-10-29): the writer keeps the last few files it wrote, and
  the snapshot is built on a thread of its own and keeps no texts.
- **A quarter second is the felt time**: from the input to the last frame
  the gesture changes. The ledger's `busy` runs on to the last work a
  gesture causes, its save a second later included; it stays the measure of
  the work left behind, held to the rule above. The probe measures the felt
  time from EA3.

## Found while planning

Reading the code for the stages turned up what the ledger lacks. The first
two join it today as E13 and E14, with the probe's numbers from EA2's runs.

- **E13: the semantic pass after every save reads every document.**
  `semantic/indexer.ts:25` (`runPass`) builds and hashes every block's
  document to find the few that changed. The worker's CPU after a one-word
  save is 0.14 / 0.81 / 1.43 / 3.07 s at the four sizes (`type a word,
  after`), about 30 s a save at a million. Nothing waits on it; a core and
  the battery do.
- **E14: a new build rebuilds the whole index.** The kept index opens only
  for the build that loaded it (P1, `open-workspace.ts:77`), so every update
  of the app rebuilds it from the file: 3.6 / 4.6 / 7.7 / 17.4 s at the four
  sizes, where the kept index opens in 2.2 / 2.8 / 3.2 / 5.5 s. Minutes at a
  million.
- **The phone reads the snapshot whole.** It decodes all of it at every
  change (78 ms for 2.8 MB, M1), and iCloud uploads all of it at every
  settle: 53 MB at 100k, about 530 MB at a million.
- **The link tints are a stylesheet of every tagged node**
  (`hooks/useLinkTintCss.ts`), read again after each run of writes: a rule
  per tagged node, hundreds of thousands at a million.
- **What the probe doesn't count**: memory, above; and the window's own CPU
  at rest, 1.3 s in the window and 2.6 s in the GPU process over a minute
  idle, at every size.
- **Gestures past the quarter second at evalspace's size already**, by
  `busy`: Cmd+F 0.4 to 0.6 s at every size, a tag's page 0.6 s, Undo 1.4 s.
  The felt time will say how much of each is the save that follows.

## Decide first

Asked and answered 2026-10-22, in two rounds. Each question names the
recorded answer it would reverse and a case in Aleph's own model; the
recommendation came first.

### 1. Where the Trash's rows live (EA4)

Recorded: TV1 (2026-10-09) reads a trashed block back from History, since
the next open drops its rows (`compactUnwritten`); V2 (2026-10-20) keeps the
trash list, ids and times, in `.aleph/trash.json`. The notes asked whether
the files should hold the Trash.

A case: on Monday you delete a meeting's notes, forty rows. On Friday,
after an update of the app, you open the Trash. It loads past versions of
the whole file into scratch indexes to find those rows: 14.6 s and 1.9
million statements at evalspace's size, growing with History's length times
the workspace's. Kept as Org beside the index, they load with it and list at
once, on any Mac the folder reaches.

- **`.aleph/trash.org`** (recommended): each trashed subtree as Org, with
  when it went and the places it held, beside the other copies V2 keeps.
  Hidden as Obsidian's `.trash` is: Emacs's id search and a ripgrep over the
  notes leave the deleted rows out, and Emacs opens the file on purpose.
  History doesn't track it; it holds each row's versions from before.
- **A visible `trash.org` among the org files**: History keeps it with the
  notes; org-id and ripgrep find the deleted rows beside the live ones.
- **Their rows as JSON in `trash.json`**, the ledger's first direction: a
  second format for rows the loader reads as Org.

**Your answer, 2026-10-22: `.aleph/trash.org`.**

### 2. Two writers: what holds the truth (EA7, EA11, EA12, EA13)

Recorded: CLAUDE.md's first rule (the org file is the source of truth, the
index derived from it); phase 4's Decide first (a CRDT holding a shared
subtree is a second source of truth; whether the same machinery syncs your
own devices; Yjs or Automerge); "Sync between your own devices" waits for
phase 4 (2026-10-08). Your answer of 2026-10-21: the folder, the snapshot
and the reload are designed for two writers.

A case: the MacBook in a café and the iMac at home both have the workspace
open the same evening, and the phone captures a task. iCloud keeps one
version of a file: two Macs writing one file within its delay leave one
write as a conflict version Aleph can't see. The known answer (tonsky, outl)
is a log per device, so no file has two writers.

- **The files stay the truth** (recommended). The phone's records (captures
  today, edits later) are a log the desktop applies and then deletes; the
  desktop's records for the phone are a log the phone applies. A second Mac
  waits for phase 4, as decided. The first rule holds.
- **A CRDT holds the truth between devices, now**: Loro (a movable tree and
  text, with Swift and JS bindings) on every device, the org files its
  projection, written alike by each Mac. Phase 4's question answered ahead
  of it, and the first rule amended.
- **Two Macs write the files, merged by heading**, as live reload does
  today: the least to build, with a write inside iCloud's delay at risk of
  ending as a conflict version.

**Your answer, 2026-10-22: a CRDT, now.** It reverses the first rule's
"source of truth" for the org file, which becomes the document's complete
projection, still read and edited in Emacs; it answers phase 4's "Yjs or
Automerge" with Loro, pending the spike (EA7), and brings "Sync between your
own devices" forward from phase 4. Every device holds the whole document,
so the spike measures Loro at a million blocks on the Mac and the iPhone
first; if it misses the target, this question comes back with the numbers.

**Your answer, 2026-10-25, after EA7's measure: Loro, in buckets.** One
document of a million blocks held 1 to 2.4 GB in every shape (Automerge 3
twice that), past the budgets of 1 GB on the Mac and about 650 MB on the
iPhone. The workspace becomes about a thousand Loro documents, each holding
the blocks whose ids fall in it and their child lists; a device loads the
buckets it writes or receives. A move between parents is a remove and an
insert, repaired after a merge, and a list that grows without bound is
split or derived (EA13). The phone stays a full peer
([`ea7-the-crdt-measured.md`](./ea7-the-crdt-measured.md), The question
back to you).

### 3. How the phone's edits reach the files (EA7, EA13, M7)

Recorded: the phone never writes the org file (phase 2, 2026-09-29), and is
read-only apart from capture, editing returning with phase 4's sync
(question 7, 2026-10-14). Your reminder of 2026-10-21: the phone will edit.

A case: on the train you fix a typo under Sapiens and tick a task on
today's page. Through a log, the phone writes two records into its own file
in the folder; the Mac applies them through its services when it runs, as
it files a capture, and History keeps the version, writer `phone`.

- **Its own log, built with phase 4 as decided** (recommended).
- **Its own log, built in phase 2 after the refactor**: reverses question 7
  for phase 2. The SwiftUI outline becomes an editor, which widens its
  exception to rule §10.
- **The phone writes the org files itself**: reverses "the phone never
  writes the org file"; a second writer of the files, and Org read and
  written on iOS.

**Your answer, 2026-10-22: its own log, in phase 2, right after the
refactor.** Question 7 is reversed for phase 2; "the phone never writes the
org file" holds, since its log is its CRDT updates (question 4). The
SwiftUI outline becomes an editor, and its checklist (M3) grows with it.

### 4. The phone under the CRDT (EA7, M6)

Asked after question 2's answer. A case: on the train you fix a typo under
Sapiens and tick a task, with no Mac running.

- **Intents, a Mac applies them** (recommended): the phone writes Aleph's
  own operations to its log, and a Mac applies them into the CRDT; the
  phone's store stays fed by the Mac's snapshot, search results included.
  No million-block document on the phone; its edits reach other devices
  once a Mac runs.
- **A full peer**: the phone holds the whole CRDT document (Loro's Swift
  binding) and merges with any device without a Mac. Its memory and load
  time at a million blocks are the spike's to measure; its search nodes need
  a query engine of their own, or show the Mac's last results.

**Your answer, 2026-10-22: a full peer.** The phone holds the document,
writes its updates to its own file in the folder, and builds its store from
the document. The snapshot retires when it does (M6). Search nodes on the
phone keep your answer of 2026-10-21 (always current) by running there:
M6's plan puts how (the desktop's query compiler shared through
JavaScriptCore is one way, with clauses by meaning waiting on vectors the
phone doesn't have).

### 5. The semantic index at a million blocks (EA9)

Recorded: S2 keeps every vector as 32-bit floats, since int8 cost 0.013 MRR
in S1's harness (`semantic/vector-store.ts`); the roadmap's S plans brute
force to 10,000 nodes, then sqlite-vec or an index, and a first build in the
background with partial results usable.

A case: you import ten years of Workflowy, a million blocks. Search by
meaning and Related work on what is embedded so far. The first build takes
about 20 hours of one core (the probe's 2 hours at 100k); the vectors take
1.5 GB of the worker's memory, and each query reads all of them.

- **Every block, quantized, a GPU path measured** (recommended): the first
  build at low priority, resumed across launches, its progress in Settings;
  the vectors as int8, a quarter of the memory, with an approximate index if
  a query passes 50 ms; the stage measures the model on the Mac's GPU (Core
  ML through onnxruntime, or WebGPU in a hidden window) before the first
  build's time is set. Reverses S2's 32-bit vectors.
- **Every block, as today**: 32-bit vectors read whole per query, the first
  build on one core.
- **On demand**: what you open, edit or find by keyword is embedded, with no
  first build; by meaning misses what it hasn't met.

**Your answer, 2026-10-22: every block, quantized, a GPU path measured.**

### 6. The format (EA12)

Recorded: Org since the spec's first draft. Your words of 2026-10-21: plain
text is the principle, and Org stays while no other plain text compromises
less.

A case: your row for Sapiens, tagged `#livro`, its `autor` a link to Yuval
Noah Harari, with a note. In Org it is a heading carrying the tag, a drawer
with its id, times and fields, and the note under it, which Emacs, pandoc,
Beorg and Plain Org read alike. In Logseq's Markdown it is a list item with
`id::`, `autor::` and `created::` lines, which Logseq and outl read, and
every other Markdown reader shows as text.

- **Keep Org** (recommended): identity, typed fields, timestamps, task
  states with their closing time, and notes apart from children, in one
  documented standard with independent readers. Its cost is the drawer's two
  wrapper lines, which Emacs folds and other readers show.
- **Markdown in Logseq's dialect**: one line for an id, and the most widely
  read plain text; each of those parts a convention of one dialect, matched
  back by heuristics after an edit made elsewhere.

**Your answer, 2026-10-22: keep Org.**

### 7. The drawer (EA12)

Recorded: CLAUDE.md's serialization rule 1 and the row ids and times
decision (2026-09-29): every heading carries `:ID:`, `:CREATED:` and
`:UPDATED:`.

A case: a row you type at 10:14 today and never edit writes five drawer
lines: `:PROPERTIES:`, its `:ID:`, `:CREATED: [2026-10-22 Thu 10:14]`,
`:UPDATED: [2026-10-22 Thu 10:14]`, `:END:`. In the 25,000-block copy,
drawers are 72% of the file's lines, 98% of them holding those three keys
alone, and 77% of blocks have `:UPDATED:` equal to `:CREATED:` to the minute,
Org's precision.

- **`:UPDATED:` only when its minute differs** (recommended): four lines for
  most rows, nothing lost, and Emacs still shows each row's creation stamp.
- **That, and `:CREATED:` carried by a time-ordered id** (UUIDv7) for new
  rows, written only when it differs from the id's time (an import, a copy
  keeping its date): three lines; Emacs alone shows no creation stamp, the
  companion can.
- **The drawer as it is.**

**Your answer, 2026-10-22: both trims.** New rows take a UUIDv7 id, and
their `:CREATED:` is written only when it differs from the id's time;
`:UPDATED:` only when its minute differs from the creation's. A row made
before keeps its `:CREATED:`, since its id holds no time. Serialization rule
1 and the decision of 2026-09-29 are amended in EA12's commit, and the Emacs
companion shows a row's creation time read from its id.

### 8. The Graph at a million blocks (EA14)

Recorded: the Graph draws every tagged or linked block (spec §12.7); the
local graph and its filters were parked 2026-10-08, "Brings it back: your
call, or a graph too dense to find a node's neighbours in."

A case: at a million blocks you open the Graph from your Sapiens page. Today
it reads every block (`services/graph.ts:440`), lays out every tagged or
linked one on the window's main thread (23 s of long tasks at 100k, then
minutes after you leave it), and draws them all.

- **A neighbourhood** (recommended): it opens on Sapiens and what links to
  it or from it, to a depth you pick, two to start, with its tags, laid out
  in a worker; the whole graph stays on offer up to a size the stage
  measures. Brings the local graph back, by its own condition.
- **The whole graph at any size**: laid out once in a worker and kept, a new
  node placed beside its links, drawn with tags as clusters until you zoom
  in.
- **The tags' graph**: each tag a node sized by its blocks, joined by the
  blocks they share; a tag opens into its blocks.

**Your answer, 2026-10-22: a neighbourhood.** The local graph comes out of
Parked with it; its filters by tag and date stay parked.

**Your answer, 2026-11-08, revising it: the whole graph at any size.** Shown
EA14's plan, which opened the Graph on a neighbourhood past a measured
size: "I want local graph to be *an option*, not the default past a certain
graph size. I don't care how much optimization, caching, lazy loading,
whatever is needed to ensure this. graph view MUST work regardless of size,
with any acceptable progression animation or designed wait states, but
never blocking." The Graph opens whole at every size; the local graph is a
view you choose, for its own sake. EA14 is planned again from this answer
([`ea14-the-graph-at-a-million.md`](./ea14-the-graph-at-a-million.md)).

### What the answers bring

- **Two stages join**: EA7, the CRDT measured, right after the change sets
  it prices; and EA13, devices in sync through it, after the folder it
  projects to.
- **Phase 2 gains two stages after the refactor**: M6, the phone a peer
  (the document on the phone, its store, its search), and M7, editing on
  the phone. M5 folds into M6, Claude's call: its keyword index lives in
  the store M6 builds. The snapshot retires with M6, so EA8 keeps its
  queries current and writes it whole until then.
- **Rules amended in the stages that build them**: CLAUDE.md's first rule
  (EA13), serialization rule 1 (EA12), phase 2's question 7 (M7), and rule
  §10's exception for the SwiftUI outline (M7). Phase 4 keeps sharing with
  other people, on this document.

### Decide first, in their stages

Put with the measurements they need when their stage is planned:

- **The document's shape** (EA7). Aleph's outline is a graph of placements
  (a clone has several parents), and Loro's movable tree gives a node one:
  each child list as a movable list of placements, or a tree of placements.
  A block's text as one value, a later write winning and the other kept as a
  copy (live reload's rule), or as Loro's text, merged by character, which
  shared editing in phase 4 wants.
- **When a new build rebuilds the index** (EA11). Reverses P1's rule
  (2026-09-30: a new build rebuilds). The options: rebuild when the load's
  rules change, a version the load declares and a build bumps; or rebuild in
  the background, the kept index serving until the new one has caught up.
- **What one file holds** (EA12). A tagged row's home is the Library today:
  a block with places in the Library and elsewhere is written in full in the
  Library (`org-sync/serialize-data.ts:782`, D1 of
  [`library-home-clones.md`](./library-home-clones.md), kept by the Emacs
  decisions of 2026-10-08). So a file per Library node is a file per tagged
  task: 100,000 to 300,000 files at a million blocks, most of a few hundred
  bytes. The shapes to weigh: a file per page by a rule the stage proposes
  (days, nodes with no place in the outline, Home's top nodes), or buckets,
  a fixed set of files each holding the pages whose ids fall in it. Measured
  first: iCloud with that many files, Emacs's id scan across them, git's
  trees per commit, and the open's change detection. Any shape keeps a
  directory to a bounded number of entries, since git rewrites a directory's
  whole tree at each commit. **Your answer, 2026-10-28, after EA12's
  measurements: by month**, the Calendar and the Library split by month
  (a page by the month it was made), Home, Tags, Properties and Favorites
  whole ([`ea12-the-folder-of-org-files.md`](./ea12-the-folder-of-org-files.md),
  The choice); fixed buckets dropped, a file per page measured and passed
  over.
- **Vectors shared between Macs** (EA9): a second Mac reading the first's
  vectors through the folder skips its own first build. Your answer,
  2026-10-26: each Mac builds its own until EA13, which carries them with
  device sync if a second Mac's first build matters then.
- **The phone's search nodes and its clauses by meaning** (M6).

## The stages

Each stage keeps the roadmap's conventions: a plan of its own in
`docs/plans/` where a design question remains (EA6, EA7, EA11, EA12 and
EA13 at least), one PR, the ledger's findings marked `(✅ fixed <date>
<commit>)` with their numbers measured again at 6k, 25k and 50k (100k by
hand), and a test that counts.

### EA3 — Nothing for nothing (S–M) (✅ shipped 2026-10-22)

Takes E5, E3's plain half, History's wait behind the snapshot (E1), and the
probe's gaps.

- **A write that changes nothing leaves no trace.** `getOrCreateDate`
  (`services/blocks.ts:3549`) asks for a save only when it made a year, a
  month or a day. The writer's triggers (`org-sync/org-writer.ts`,
  `WATCHED`) record an update only when a column changed, so
  `requestOrgSync` (`workspace-session.ts:641`) can tell a write that
  changed nothing, and then neither marks the index nor tells the windows. A
  save whose text is the text last written writes nothing, and cues no
  History, snapshot or semantic pass (`commit`, `workspace-session.ts:303`).
- **The Graph rests when hidden.** `GraphView.tsx` stops its simulation and
  its frame loop when `shown` turns false, and picks them up where they were
  when it shows again (`App.tsx:715` keeps it mounted).
- **History never waits on the event loop.** A commit writes its text to a
  file in app data and gives `git hash-object` the path
  (`history/workspace-history.ts:418` feeds it through stdin today).
- **The probe's gaps** (`audit/`): the felt time, from the input to the last
  frame a gesture changes; the window's quiet counting long tasks, with the
  Graph moved to the catalogue's end; each process's heap and resident
  memory at a gesture's end; `pnpm grow-workspace` growing a History, so the
  Trash and History measure at scale; and what runs in the window over a
  minute idle.

**Test**: opening the app and the Calendar on an unchanged workspace writes
nothing into the folder and commits no version (the counters' files and
git); leaving the Graph, the window has no long task in the next 10 s; a
History commit during a snapshot takes git's own time.

**As built, 2026-10-22** (55218d90, ead88f8e, 3ebf278a, 909f319e,
aa910ec3, 06270096, b17489fc):

- **Nothing for nothing.** `OrgWriter.changed()` says whether a write since
  the last render touched what the file holds: the update triggers run only
  when a column changed (a `WHEN` over every column, read from the table at
  install), and `tag_properties` and `org_preamble`, read whole at every
  save, note that they changed in a table of their own.
  `requestOrgSync` returns at once when nothing changed and no edit waits.
  A save whose text is the one last written skips the file, History, the
  snapshot and the semantic pass, and still records the index as matching
  the file (its dirty mark, the blocks it leaves out), writes the trash
  list when it changed and lets the phone's filed captures go.
  `electron/main/nothing-for-nothing.test.ts`, and a case in
  `org-writer.test.ts`.
- **History** writes the commit's text to a file in app data for
  `hash-object -w --no-filters`, one file a driver as the bundle's builds,
  and works out the blob's id itself first: a text HEAD holds, every open's,
  writes nothing and asks git for no hash. `workspace-history.test.ts`.
- **The Graph rests** at the commit that hides it, by a layout effect: the
  layout stops where it stands, no frame paints, and it goes on when the
  view shows. The scene the specs read says `settling`.
  `e2e/graph-rest.spec.ts`. Leaving still costs the tick in flight, up to
  5.5 s at 50k, until EA14.
- **The probe's gaps**: the felt time (`AuditRenderer.felt`: DOM changes,
  the end of an animation that ends, the Graph's canvas frames); long tasks
  and frames in the window's quiet; the Graph last, and leaving it measured
  over ten seconds, pressed where Home sits; resident memory per process
  and both heaps at each gesture's end; ten seconds idle profiled, with the
  animations running; `pnpm grow-workspace --history`, through
  `git fast-import`; and the app's own lines printed as they come.
- **Found at rest**: the caret's breath, about 3.5 s of CPU a minute with
  the caret in a row, nothing else running (E15). Three ways to draw the
  same breath more cheaply were built and measured, in the test window and
  in yours, and none saved: its fades as CSS transitions, then as web
  animations (your first answer, the same breath with fewer frames), and
  your idea, an animated GIF masking the accent. Fades drawn in a few steps
  saved about 40% of the GPU's share in the test window, with coarser
  fades, and weren't taken. It stays as it is, the cost accepted (your
  answer of 2026-10-22).
- **Measured again** at 6k, 25k, 50k and 100k: an open with the index
  kept, and a visit to the Calendar, write nothing into the folder, where
  they wrote the file and then the snapshot (1.9 + 2.7 MB at 6k to 37 +
  52 MB at 100k); a save's History commit takes 1.6 s at 50k and 5.4 s at
  100k, where it took 15.2 s and 147 s behind the snapshot. The e2e suite
  passes, 697 of 697. The numbers are in the ledger, under E1, E3, E4 and
  E5.

### EA4 — The Trash from the index (M) (✅ shipped 2026-10-23)

Takes E4, by question 1's answer.

- A trashed block's rows stay in the index across opens, and
  `.aleph/trash.org` holds each trashed subtree as Org, with its time and
  the places it held, written when the trash changes
  (`WorkspaceCopies.writeTrash`, `workspace-files.ts`). It takes over from
  `trash.json`. Under the CRDT (EA13) the trash is the document's, and this
  file its projection.
- A rebuild seeds the index from it, as V2 seeds the trash list
  (`open-workspace.ts`). `kept-index.test.ts` holds the kept index equal to
  a load of the org file and the trash file.
- `listTrashEntries` (`services/trash-view.ts:191`) lists from the index;
  its window comes with EA10's (your answer of 2026-10-22). `reviveTrashed`,
  its reads of History and `lostIds` go. Restore, Delete for good and Empty
  trash work on the index and the file.
- `scripts/backlog.ts` adds a trashed row's Org with its id
  (`addToTrashFile`). Evalspace's `trash.json` is converted once, by a script
  that reads its rows from History.

**Test**: opening the Trash runs no git command and a number of statements
independent of History's length (the probe, on a grown History); the same
after a new build.

**As built, 2026-10-22 and 23** (165b09b2, 3cd10e2d, 4e72c0fe), its plan
[`ea4-trash-from-the-index.md`](./ea4-trash-from-the-index.md):

- **The trash file.** `.aleph/trash.org` holds each entry as the org file
  writes the block where it stood, its rows under it, closed by
  `:TRASHED:` and a `:TRASHED_FROM:` line per place it held (the parent,
  the row before it there, a reference); `trash.json` is gone. A load
  grafts the entries back where they stood (`graftTrash`, `@aleph/org`),
  and the session writes the file before the org file, never over one
  changed outside since its record.
- **The rows a trashed block holds** (your answer of 2026-10-22, the
  thorough option): each has a trash row naming its entry
  (`trash.root_id`), so every statement that leaves the trash out leaves
  them out, References, counts, inverse relations and the Graph among
  them, across relaunches as within a session.
- **Found on the way**: deleting a tag put the fields its Fields bind in
  the trash; the delete now trashes the tag block alone, and the fields
  stay with their values (your Inbox item of 2026-10-22).
- **Not built**: the conversion of evalspace's old trash from History, at your
  word (2026-10-22: rows of a workspace used while building don't matter
  unless real data could be lost in normal use). A new build's first open
  rebuilds the index and, with no trash file, loads the trash the old index
  rendered. The Trash's window waits for EA10, paging acceptable there.
- **Measured again** at 6k, 25k, 50k and 100k, the same 13 rows in each
  trash: opening the Trash takes 0.35 / 0.34 / 0.34 / 0.50 s, where it took
  6.9 / 23 / 31.7 / 69 s, in 706 / 693 / 693 / 699 statements, where it ran
  0.87 / 1.9 / 3.7 / 7.4 million, and no git command, where it ran 22 to
  46. The main process's heap ends it at 352 MB at 100k, where it reached
  1.6 GB. The e2e suite passes, 697 of 697 (3cd10e2d). The numbers are in
  the ledger, under E4.

### EA5 — Statements that read what they need (L) (✅ shipped 2026-10-23)

Takes E2, and with it most of every gesture's growth: the same calls run 5
to 45 times slower at 100k. Planned 2026-10-23 in
[`ea5-statements-that-read-what-they-need.md`](./ea5-statements-that-read-what-they-need.md).

- **The links, kept on write.** A table of links, from a block to each block
  its text names (`[[id:…]]`), indexed by target, kept by triggers on
  `blocks` through a function the connection registers that reads a text's
  targets (better-sqlite3's table-valued `db.table`), and the same for a
  value's text. File links (`[[file:…]]`) go in it too, by path. Every
  `instr(content, '[[id:' …)` becomes a lookup in it: the reference count
  (`countBlockMentions`, `VALUE_BLOCKS_MENTIONING_SQL`,
  `services/placements.ts:162`), the Library's filing (`readLinkIndex`,
  `standIns`, `linkedFromContent`, `mentionedFromOutside`), Related's
  exclusions (`services/related.ts:103`), dissolving a Library node, the
  load's clone repairs, the "links to" criterion (`services/search.ts:401`),
  the inverse relations (`getInverseRelations`, `placements.ts:1652`), and
  the file links (`services/asset-links.ts`). The load fills it in one
  statement at its end, as it fills the text indexes.
- **Liveness asked of the ids at hand.** The walk of every live block
  (`liveBlocks`, `services/library-filing.ts:43`; 13 ms at 6k and 282 ms at
  100k, at every tag, move, delete and restore) leaves every gesture's path:
  the filing asks `liveAmong` of the blocks it holds, up their places, as
  Cmd+F has since c3cec8f1. Its whole-workspace callers go with their
  stages: the semantic pass (EA9), dissolving a Library node, and TQ's edge
  reader (`services/trail-graph.ts`), which asks per node from its frontier.
- **Search queries that start from an index.** `matchSearchQuery`
  (`services/search.ts:1018`) walks the blocks in update order and tests each
  against the query until its limit fills, so a query that matches few reads
  every block. It gathers its candidates from a clause it can look up (a tag
  and the tags extending it through `block_tags`, a field through
  `block_properties`, a kind, a task state, a text through the full-text
  index, a time through its column), then orders them. The walk in update
  order stays for a query with nothing to look up. Indexes where a clause
  has none; `ANALYZE` after a load and `PRAGMA optimize` at close, so
  SQLite's planner knows the tables.
- **Counts kept on write where a lookup isn't enough.** Tag lineage as a
  table (a recursive view today, `db/schema.ts`), rebuilt when
  `tag_extends` or the tags change, which is rare; a carrier count per tag,
  kept by triggers on `block_tags`.
- **The whole lists** read at every refresh (tagged blocks, clippings, file
  nodes) read by index here, and by change in EA6.

**Test**: the counters report the tables each statement's plan scans whole;
a test fails when a statement on a gesture's path scans `blocks`,
`placements`, `block_properties` or `block_property_values` whole. A
property test holds the links table equal to a scan of every text.

**As built, 2026-10-23** (20a162c6, d3122247, a13e6c1d, cd50ea52,
0e30c541, 612e79bf, e4cc5b62, f5069a30), detailed in its plan's As built:

- **The links** in `block_links`, kept by triggers through the
  connection's `aleph_links`, read by about thirty sites where they searched
  every text. A load fills them in one statement after its rows (f5069a30,
  after the probe found the triggers cost a load at 100k 2.5 s).
- **Liveness** asked of the ids at hand by the filing at every gesture, the
  Library's listing, a delete's decision and the dissolve.
- **Search** from the clause that looks up the fewest blocks, each set
  counted no further than the walk would read; the joins pinned where the
  planner guessed wrong, and no `ANALYZE`.
- **Counts**: a tag's count of its carriers starts from the tags a list
  holds (f5069a30, after the probe found it counted every tag's carriers for
  every list); kept on write in EA6, with a block's places.
- **Measured again** at 6k, 25k, 50k and 100k: a row's reference count
  takes 0.02 ms at every size, where it took 0.65 to 16.4 ms; tagging,
  deleting and restoring a row take 1 to 3 ms at every size, where they took
  259, 602 and 285 ms at 100k; a tag's page shows in 0.6 s at 100k where it
  took 8.0 s, the Library in 0.8 s where it took 12.2 s, Cmd+Opt+→ in 1.0 s
  where it took 7.0 s. What still grew in a page, Home and undo was the tag
  count f5069a30 takes. The e2e suite passed 700 of 701 before the probe,
  the one failure the calendar drag, which passed 3 of 3 alone. The numbers
  are in the ledger, under E2.

### EA6 — Every write says what it changed (L) (✅ shipped 2026-10-24)

Takes E11, E9, E10, and E2's whole lists. Planned 2026-10-23 in
[`ea6-every-write-says-what-it-changed.md`](./ea6-every-write-says-what-it-changed.md).

- **Change sets.** Each write records what it changed, through temporary
  triggers like the writer's (P2): the blocks, the child lists, the tags,
  the definitions, and the blocks whose references changed (from the links,
  EA5). An IPC write's change set rides on `graph-changed`
  (`ipc/graph-changed.ts:38`) to every window; another window's write, a
  reload, a filed capture and an undo carry theirs. EA7 prices them as the
  CRDT's operations, and EA13 sends them as such.
- **Refreshes narrowed to it.** The window maps a change set onto its topics
  (`block:<id>`, `children:<id>`, a tag's, a definition's, a row's
  references) in one place, `DataVersion`, and the refreshes of everything
  go, site by site: undo and redo (`services/history/record.ts`), some 25
  field and property edits (`PropertyValueOutlineItem`, `PropertyField`,
  `usePropertyDefinitions`, `useTagProperties`), tag renames, deletes and
  replacements, Turn into property, a tag's task setting, restore, delete
  for good and Empty trash, a paste's collapse states, a live reload, a
  write in another window. History opened and closed keeps its refresh of
  everything, its reason written beside it. The 12 listeners of
  `GRAPH_CHANGED_TOPIC` each read the part they show.
- **One read per list.** A list's read (a node's children, a search node's
  results, References, a tag's page) returns each row's decorations: its
  reference count, its places and clone mark, its child count, the fields it
  shows, whether it can be ticked, whether it has inverse relations, its tags
  with their colours, and each of its links' tints. A row reads them from
  its list; a row with no list (the hoisted title) reads for itself. The
  link tints' stylesheet goes.
- **A collapse renders its row.** The collapse state moves from a context
  every row reads (`contexts/CollapseContext.tsx`) to a store each row
  subscribes to by its key.
- **Counts kept by what changed** (moved here from EA5, 2026-10-23): a
  tag's count of the rows carrying it or a tag extending it, and a block's
  count of its places, which the search's "in more than one place" reads.
  EA5 found the first read by an index on `block_tags(tag)` already, its
  cost every carrier of the tag, which grows with the tag's use; the
  second has no index to read. A count kept on write takes the change
  set's tags and placements, so it lands here.
- **A check on the change sets.** With `ALEPH_VERIFY_CHANGES=1`, set in e2e,
  each write's change set is checked against a diff of the tables it
  touched, as `ALEPH_VERIFY_ORG_WRITES` checks the writer: a write path whose
  change set misses a row shows up there.

**Test**: opening a page makes a number of calls independent of its rows;
an undo makes calls in proportion to what it changed; opening a row renders
it and what it shows (the counters' renders).

**Built in part, 2026-10-24** (f1d4bf5b, 18fc9876, 1c51dc0f, 21d2494b,
8bb1646e, 8fa043a3, 4eaff72d, d8cebea2, 732d2c90; after its probe,
2d5f845c), detailed in its plan's As built:

- **Change sets** recorded by triggers, sent with every call's answer, and
  landed by one map in the window, with the window's check under
  `ALEPH_VERIFY_CHANGES=1` in the e2e suite beside the main process's.
  The refreshes of everything went; History's stays, and the live
  reload's until EA11 (your answer of 2026-10-23). Callers name nothing.
- **Row facts** on every list's rows, and a closed row reads nothing as it
  mounts; the links' whole lists read only when a change set names them.
- **The collapse store**: opening a row renders it and its rows.
- **Measured** at 6k, 25k, 50k and 100k: a page in 38 calls where it made
  507 (0.33 s at 100k where 1.71 s), an undo in 31 where it made 218 to 362
  (0.64 s where 2.98 s), opening a row 22 renders where 1,257. The Library
  grew, its read bringing all 27,891 rows' facts at 100k (0.82 to 1.08 s).
  The numbers are in the ledger, under E9, E10 and E11.
- **Its plan's questions answered 2026-10-24**: the kept counts go to
  EA8 (Question 2); the links' tints come from the reads, and the file
  nodes, the clippings and the days stay whole lists (Question 3); a long
  list brings the facts of its first rows until EA10 (Question 4); an open
  row's own reads cross in each turn's batch (Question 5).

**Finished 2026-10-24** (bb7f014e, ba2e1152, 03daa5bc, ea94771e,
f1bf6347, 144d2562; after its second probe, 561646d7 and bee6533c):

- **A long list's facts** go to its first 500 rows in the order its view
  shows them, and a row past them reads its own.
- **Entries are rows**: References, inverse relations, unlinked mentions,
  Related and a tag's page bring each row whole with its facts
  (`completeRows`). A search's results read theirs as they mount until
  EA8, since every search node on screen runs again at every change set.
- **A link's tint** comes with its row's read; the tagged blocks' whole
  list and its stylesheet went.
- **An open row's reads** cross in the batch; an entry renders again only
  when it changed; a row a change set names is read alone; References
  lands an entry changed in place with no row travel, after the probe found
  Tab and Shift+Tab felt in 1.1 s at 6k and 25k.
- **Measured again** at the four sizes: a tag's page in 39 calls where
  1,639 (0.42 s at 100k where 0.65 s), a day in 34 at every size where it
  grew to 194, Cmd+Opt+→ in 5 round trips where 363, a row's gestures in a
  third to a half of their renders, Tab and Shift+Tab in their travel's
  half second. Cmd+Opt+→ renders a third more, in the same time, which the
  ledger asks about. The probe found two costs outside EA6: the graph's
  membership read whole at every row the caret settles in (E16), and Tab
  moving its row after three calls in turn (the ledger's To check). The
  e2e suite passed 710 of 710 before its two follow-ups.

### EA7 — The CRDT, measured (M) (✅ shipped 2026-10-25)

Takes question 2's answer, before anything is built on it. Planned
2026-10-25 in [`ea7-the-crdt-measured.md`](./ea7-the-crdt-measured.md).

- **Loro** (MIT) in the Mac's main process through its WASM build, and on
  the iPhone through its Swift binding, holding a grown workspace's model:
  each block a map (text, kind, task, note, times, tags, fields), its child
  lists and its text in the shapes the stage compares (Decide first, in
  their stages).
- **Measured** at 100,000 blocks and at a million, on the Mac and the
  iPhone: the memory it holds, the time to load it (whole, and lazily where
  Loro allows), the size of its snapshot and of a day's updates, the time to
  apply another device's updates, and the cost per write of turning a change
  set (EA6) into its operations.
- **It ends** with the shape and the numbers, in the ledger and in EA13's
  plan. If Loro misses the target, Automerge is measured beside it, and
  question 2 comes back to you with both.

**Measured 2026-10-25** (its plan's Measured): no CRDT document holding the
whole workspace fits at a million blocks. Loro holds 1 to 2.4 GB in every
shape, on its native core and in WASM, whose build of a million runs out of
its 4 GB; a write after an open decodes a container as large as the
workspace, 2.3 s native and 9 s in WASM for the tree. Automerge 3 holds
twice Loro's memory. Question 2 is back with you, with three designs: Loro
in buckets of a thousand blocks, the files as the truth with a log per
device, or one Loro document with the budgets raised.

**Measured in buckets 2026-10-25** (your answer the same day; its plan's
"The buckets, measured"): at a million blocks in 4,096 buckets a write's
CRDT work takes 1.2 to 4.1 ms cold and 0.1 ms warm, the device writing a
heavy day holds 49 MB, two devices with crossed writes converge, and
another device takes a day folded by its writer in 1.06 s, at the edge of
its 1 s. At 1,024 buckets Tab and Shift+Tab take 10 to 13 ms cold. 4,096
recommended. On the iPhone 15 Pro a new device reads the million in 16.7 s
at a peak of 12.5 MB, where its budget is about 650 MB.

### EA8 — Search kept current (L) (✅ shipped 2026-10-26)

Takes E6, and E1's queries. Planned 2026-10-26 in
[`ea8-search-kept-current.md`](./ea8-search-kept-current.md), with your
answer the same day (whole runs on a worker thread), and built the same
day: its As built and Measured say where the build went past this sketch
(the counts kept from a log the triggers write, the calendar's levels in
the kept query, a window per query, a node's ancestry kept).

- **A query re-tested against what changed.** The main process keeps the
  search nodes in play: each one shown in a window, and for the phone's
  snapshot every search node. After a write, a query whose clauses read only
  a block's own rows (its text, tags and their lineage, fields, kind, task,
  times) is re-tested against the change set's blocks; the blocks that
  enter, leave or move are its change. A query with a clause that reads past
  the block (a relation to a node, part of, links to a node whose text
  changed, a tag whose lineage changed, by meaning, this node) runs again
  when writing pauses. A search node on screen takes its change; one off
  screen runs when it shows.
- **Counts kept by what changed** (moved here from EA6, your answer of
  2026-10-24): a tag's count of the live, placed blocks carrying it or a
  tag extending it (`tag_carriers`), and a block's count of its places
  (`block_places`), kept from the change sets' tags, trash and places, up
  the lineage, a block with two tags of one lineage counted once. The
  search reads both: the places for "in more than one place", which walks
  every block, and a tag's count when it picks the clause to start from.
  So does a tag row's count of its carriers, 42 ms for the Tags page at
  100k (EA6's probe), about 0.4 s at a million. A load fills them in one
  statement each, and `kept-index.test.ts` holds them to a rebuild.
- **The snapshot's searches by change.** The phone's snapshot runs only the
  queries a write could change, off the main process's way, and keeps the
  others' last results. It is still written whole until M6 gives the phone
  the document and retires it: 2.8 MB at evalspace's size, 53 MB at 100k, the
  cost left to the transition.

**Test**: a one-word edit runs only the search queries its write could
change (the counters' statements per query), and a search node on screen
takes its change in place.

### EA9 — The semantic index by change (M–L) (✅ shipped 2026-10-26)

Takes E13 and E12, by question 5's answer. Planned 2026-10-26 in
[`ea9-semantic-index-by-change.md`](./ea9-semantic-index-by-change.md),
with your answers the same day (the background band lifted while you're
away; each Mac its own vectors until EA13; the pass once the saves
settle), and built the same day: its As built and Measured say where the
build went past this sketch (no approximate index, since a WASM SIMD
kernel searches a million int8 vectors exactly in 8 to 20 ms, re-ranked
from float16; the GPU measured and left aside, freeing the CPU at the same
speed while it holds the GPU at 99%; Core ML out of reach through
onnxruntime; Related and the clauses by meaning named by the pass that
changed them; ONNX Runtime's spinning threads turned off).

- **A pass takes what changed.** `runPass` takes the change set: the blocks
  that changed and the documents that read them, since a document holds the
  block's parent and grandparent, its tags and its fields (S1): a renamed
  block's children and grandchildren, a changed field's holders, a renamed
  tag's carriers. A whole pass runs only for a new model or an emptied
  store.
- **The first build** at low priority, resumed across launches, its progress
  in Settings, after the Mac's GPU is measured (Core ML through onnxruntime,
  or WebGPU in a hidden window).
- **The vectors** as int8, with an approximate index if a query passes 50 ms
  at a million (projected from 100k). Related's parent vectors (RB1) and
  TQ's meaning hops read the same store.

**Test**: a one-word save embeds one document and reads a number of
documents independent of the workspace (the worker's counters).

### EA10 — Long lists by window (M–L) (✅ shipped 2026-10-27)

Takes "everything is paged" (your answer 1 of 2026-10-21) for the lists
that grow without bound: the Library, a tag's page, References' sections,
the Trash; and the ledger's "a day's page grows with the years". Planned
2026-10-27 in [`ea10-long-lists-by-window.md`](./ea10-long-lists-by-window.md),
with E18, found while planning (a list past 32,764 rows can't be read),
with your answers the same day (a sorted list's order kept, each write
moving the rows it changed; a long list inside a row by 500 until VZ3), and
built the same day: its As built and Measured say where the build went past
this sketch (the window's lists held as runs in `DataVersion`; a kept order
sorted first on the search thread; a closed row's long list read ahead for
its Tab; the kept counts' replaced rows, found on the way).

- A list's read takes a window (a start and a count) and returns its rows,
  with their decorations (EA6), and the list's length. VZ1's visible-rows
  model (`lib/visible-rows.ts`) holds a list as its length and the windows
  it has read. Select All, the arrows past unmounted rows, drag and drop and
  a selection's actions work by position, the model asking for what it
  lacks.
- VZ3 (nested windows inside a day, branch `vz3-nested-windows`) works on
  the same model, and is planned with this stage's in view.
- **Paging is acceptable** where a window can't be had: a page of rows, the
  next a press away, as many apps do. Your answer of 2026-10-22, asked in
  EA4 about the Trash's window: "that would be acceptable anywhere if there
  was no other alternative. many apps do that. in trash, especially, i'd be
  ok with it."

**Test**: opening the Library at 100k reads a number of rows independent of
its length; scrolling to its end reads the windows it shows.

### EA11 — A reload that takes what changed (L) (✅ shipped 2026-10-28)

Takes E8 and E14. Planned, built and measured in
[`ea11-a-reload-that-takes-what-changed.md`](./ea11-a-reload-that-takes-what-changed.md),
with your answer of 2026-10-28: a load version decides whether a new build
rebuilds, and the rebuild it calls for runs behind the window. Its As built
says where the build went past this sketch (the walks read whole, then
write; a list writes its middle; the passes over what the writes touched;
a trashed row's template copies made again at every load, found and
fixed).

- **The reload by heading.** An outside edit (`reloadFromFile`,
  `workspace-session.ts:438`) applies the headings LR1 already finds changed
  (`changedSections`) into the index in place: their rows replaced, and the
  passes a load runs after them (filing, clone repairs, the tags'
  reconciliation, the template broadcast) run over what they touched. The
  windows refresh from its change set (EA6), and the merge with an unsaved
  edit stays LR1's. Another device's operations apply by the same path
  (EA13), and an edit made in Emacs becomes the document's operations
  through it.
- **A new build keeps the index**, by this stage's decision
  ([Decide first, in their stages](#decide-first-in-their-stages)).

**Test**: a one-word outside edit runs statements in proportion to the
headings it changed; `kept-index.test.ts` gains the property that a reload
by heading leaves the index equal to a full load of the new text, over
random edits.

### EA12 — The folder of org files (XL) (✅ shipped 2026-11-04)

Planned, built and measured in
[`ea12-the-folder-of-org-files.md`](./ea12-the-folder-of-org-files.md), by
month at your word of 2026-10-28, in four parts (EA12a to EA12d); its
Built sections say where the build went past this sketch (no `workspace.org`
and no files for the Calendar, the Library or a year while they say
nothing; the Library's view in `.aleph/settings.json`; History's copy a
bundle a month; the files' times in the workspace's home zone).

Takes E7, the idle check (a full render at every quiet stretch, 1.3 s at
100k, E1's table), History per file, and questions 6 and 7's answers. Waits
for the layout ([Decide first, in their stages](#decide-first-in-their-stages)).
Its plan splits it where it can: the writer and the open, History, then
what reads the folder.

- **The layout** the stage settles, each directory bounded.
- **The writer by file.** A save renders each changed file from the index;
  the whole serializer model and the cache of every placement's lines leave
  memory (`org-sync/org-writer.ts`). Every Mac writes the same bytes from the
  same state, which EA13's projection needs. A move between files stays
  whole if the app stops between its writes: the move is recorded before its
  first write and finished or undone at the next open, since rule 3 loads a
  block found twice as a copy.
- **The drawer**, by question 7's answer: new rows' ids are UUIDv7, their
  `:CREATED:` written only when it differs from the id's time, and
  `:UPDATED:` only when its minute differs from the creation's.
- **The open by file.** Each file is checked by size and time against the
  index's record, and macOS's file events since the last close name what
  changed, so a folder of a million blocks opens without reading its files.
  The idle check renders the files the saves wrote.
- **History by file.** A commit writes the changed files' blobs and the
  trees above them; a node's history (H2) and Restore read the files that
  hold its page.
- **What reads the folder.** The Emacs companion finds ids across the files
  (`org-id-extra-files`) and shows a row's creation time from its id,
  checked in batch Emacs; `scripts/backlog.ts` reads and writes the folder;
  evalspace is converted once, by a script, with a backup, after you say so.
- **The rules that change**, in the stage's commit: CLAUDE.md's "The
  workspace is a single `.org` file" and its write path, serialization rule
  1, the spec's file chapters, and `docs/plans/workspace-vault.md`.

**Test**: a one-word edit writes one file, of a size independent of the
workspace, and History hashes that file alone; opening an unchanged folder
reads no org file.

### EA13 — Devices in sync (XL)

Takes question 2's answer: the CRDT holds the truth, and a second Mac
joins. Built on EA7's shape and numbers; its plan splits it. Begun
2026-10-25 in [`ea13-devices-in-sync.md`](./ea13-devices-in-sync.md), with
what EA7's buckets found.

- **The document is the truth.** Each device holds it in app data and
  writes its updates to a file of its own in the folder, reading the
  others'; they fold into a snapshot of the document in the folder, from
  which a new device starts.
- **The write path.** The services write the index as today, and their
  change sets (EA6) become the document's operations in the same tick.
  Another device's operations apply to the index through the services, by
  the reload's path (EA11), and the files follow (EA12).
- **The files as its projection.** Every Mac writes the files alike from the
  same state. Each device's log names the files it wrote with their hashes,
  so a Mac that finds a file another Mac wrote waits for that state, and
  only a file no device wrote reads as an outside edit (Emacs), which
  becomes operations.
- **What the folder must keep.** The document's files beside the org files.
  If they are lost, the org files seed a new document, and only the merge
  history goes with them.
- **Settled in its plan**: History when two Macs write the same projection
  (the bundle's lines), and graph positions and image widths (V2's copies)
  as the document's or as files.
- **CLAUDE.md's first rule amended** in the stage's commit: the document
  holds the truth, and the org files are its complete projection, read and
  edited in Emacs.

**Test**: two sessions with their own indexes and documents, editing one
page apart, write the same files byte for byte once their logs meet (a
property test over random concurrent edits); an edit made in Emacs reaches
the other session as operations.

### EA14 — The Graph at a million (M–L)

Takes E3's other half, by question 8's answer. **Revised 2026-11-08** (question 8): the whole graph at every size, never blocking, the local graph an option; the design below is the one that answer replaced, and EA14's own plan holds the current one.

- The Graph opens on the node it came from: its links in and out and its
  tags, to a depth you pick (two to start), read per node from the links
  (EA5), the tags and the fields; the layout runs in a worker; positions
  stay per node.
- The whole graph stays on offer up to a size this stage measures, laid out
  in the same worker.

**Test**: opening the Graph at 100k reads rows in proportion to the
neighbourhood, and the window has no long task while it lays out.

### EA15 — The budgets (M)

`pnpm test:budgets`, from the counts the stages reach: each gesture on the
25,000-block workspace, failing when it passes its budget in IPC calls,
statements, whole-table scans (none), bytes written into the folder, files
written, renders, felt time and memory per process. Run by hand before a
release, and kept out of the build (the audit plan, F). Once, at the end, a
million blocks grown by `pnpm grow-workspace` and measured by hand, two
Macs' sessions in sync among the gestures: the target's proof, in the
ledger.

- **A loading state where a budget can't be met** (your answer of
  2026-10-24). A view arrives whole today: it waits for its lists behind a
  gate and cross-fades in (design system D45, `RevealGate`), a row grows
  open once its rows are in, and the gate gives up at 300 ms, past which the
  view shows what it has and rows arrive as they come. A gesture the budgets
  find can't make a quarter second at a million blocks gets a designed
  loading state for that wait, rows drawn in the outline's shapes, planned
  then with its states and motion; the window at launch while a slow
  workspace opens (the backlog's 34929b34) with it. Nothing is built before
  the budgets say a gesture needs it.

### After the refactor, in phase 2

- **M6 — The phone a peer.** The document on the phone (EA7's Swift
  measure), its store built from it, keyword search in that store (M5 folds
  in), its search nodes run there, and the snapshot retired.
- **M7 — Editing on the phone.** The SwiftUI outline edits, the phone's
  operations go into its own file in the folder, and new rows take UUIDv7
  ids. Rule §10's exception for the SwiftUI outline widens, and its
  checklist (M3) with it.

Each planned in its own file when it starts.

## Order, and why

```
EA3 → EA4 → EA5 → EA6 → EA7 → EA8 → EA9 → EA10 → EA11 → EA12 → EA13 → EA14 → EA15
→ M6 → M7 (phase 2) → VZ3 (phase 1, on EA10's model)
```

- **EA3 first.** It stops what is paid for nothing: a whole-file write, a
  snapshot and a commit at every open and visit to the Calendar (E5),
  minutes of long tasks after the Graph (E3), History stalled behind the
  snapshot. Every later measure stands on its probe: the felt time, memory,
  long tasks in the quiet, a grown History.
- **EA4 next.** The Trash costs 14.6 s on every visit at evalspace's size
  today, and its fix stands alone.
- **EA5 before the renderer's stages.** The whole-table statements are why a
  gesture making the same calls grows with the workspace. Its search queries
  cut the snapshot's 821 queries at 100k from 222 ms each to what an index
  costs, before EA8 removes the rest.
- **EA6 before EA7.** Change sets are what live search, the semantic pass,
  the reload's refresh and the CRDT's operations read, and the spike prices
  them.
- **EA7 early.** The spike tests what EA11, EA12 and EA13 build on, and the
  phone stages after them: a miss changes their plans, so it comes before
  any of them is planned in full.
- **EA8, then EA9.** The snapshot's queries are the ledger's first finding;
  the semantic pass reads the same change sets.
- **EA10** once rows read their decorations per list (EA6). VZ3 is planned
  on EA10's model, and waits for phase 2's M6 and M7 as it waited for M1 to
  M4: Claude's reading of your answers (the refactor at once, the phone's
  editing right after it).
- **EA11 before EA12, and both before EA13.** The reload by heading works on
  today's one file, the folder reloads its changed files by the same path,
  and device sync applies its operations through it and projects into the
  folder.
- **EA12** is the largest stage, and waits for its layout, measured first.
  Its plan can be written while EA5 to EA11 are built.
- **EA14** after the sync: the Graph's plain half ships in EA3.
- **EA15 last**: budgets from the counts the fixes reach, and the run at a
  million blocks.
- **M6 and M7 right after**, by your answer to question 3.

**In the roadmap.** Ahead of M5 and VZ3, by your word of 2026-10-21: the
refactor of whatever the audit shows is needed, once it is planned. M5 folds
into M6 (Claude's call, above). A critical bug still comes before the
queue.

## Risks

- **Loro at a million blocks, on the phone above all.** Every device holds
  the whole document. EA7 measures it before anything stands on it, and a
  miss returns question 2 to you.
- **A change set misses a change**, and a view stays stale, or another
  device never hears of it. The check in EA6 (`ALEPH_VERIFY_CHANGES`) and
  `row-consistency.spec.ts` run against every stage after it; EA13's
  property test runs the sync side.
- **The projection echoes.** A Mac taking another Mac's write of a file for
  an outside edit would apply it twice. Each device's log names the files it
  wrote, with their hashes (EA13).
- **The document's files are what the folder can't lose.** The org files
  seed a new document if they go, without the merge history.
- **The reload by heading drifts from a load.** Held by the kept-index
  property over random edits (EA11), as P2's writer is held to a full
  render.
- **A move between files is cut short.** Recorded before its first write,
  finished or undone at the next open (EA12).
- **iCloud with many files.** Measured before the layout is chosen (EA12).
- **Links kept by triggers need a registered function** in every connection
  that writes: the index's own, the backlog script's, the version indexes'.
  `openDatabase` registers it, so a connection without it fails at its first
  write, loudly.

## What it changes elsewhere

- `docs/roadmap.md`: EA in phase 1 beside P, the queue, P's "one file"
  reversed on 2026-10-21; phase 2's question 7 reversed and M5 folded into
  M6, with M6 and M7 added; phase 4's Decide first answered for your own
  devices (a CRDT, Loro pending EA7); the local graph out of Parked; the
  decisions log.
- `CLAUDE.md`: the first rule and its write path (EA12 for the folder, EA13
  for the document); serialization rule 1 (EA12); the phone's snapshot
  retired (M6).
- `docs/spec.md`: the file (EA12), the source of truth and sync (EA13), the
  phone (M6, M7), the Graph (EA14), in the stages' commits.
- `docs/efficiency-audit.md`: each finding marked as its stage lands, with
  its numbers measured again.
