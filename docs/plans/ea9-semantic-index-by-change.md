# EA9 — The semantic index by change

The efficiency refactor's ninth stage, after EA8
([`efficiency-refactor.md`](./efficiency-refactor.md), EA9). It takes the
ledger's E13 and E12 ([`../efficiency-audit.md`](../efficiency-audit.md))
by question 5's answer (every block, quantized, a GPU path measured), and
Related's and unlinked mentions' reads at every pause, which E11 left to
it. Size M–L. No migration: the index gains one trigger record, and the
worker's own file, `vectors.db`, changes format.

**Status: planned 2026-10-26**, from a reading of the code and the
measures below. Decide first answered the same day, all three as
recommended (at the end).

## The problem

**Every save reads every document** (E13). A save is the worker's cue, and
its pass (`semantic/indexer.ts`, `runPass`) builds every block's document
(`listSemanticDocuments`), hashes each, and reads every stored hash to find
the few that changed. The worker's CPU after a one-word save: 0.14 / 0.81
/ 1.43 / 3.07 s at 6k / 25k / 50k / 100k, about 30 s at a million. Nothing
waits on it; a core and the battery do. It also holds every document at
once: 880,000 at a million.

**The first build** (E12): the worker's CPU 5 min / 27 min / 58 min / 2 h
at the four sizes (EA2's probe), on half the cores at a low priority.

**The vectors**: 32-bit floats, 1.5 KB a block, 1.5 GB of the worker's
memory at a million, each query reading all of them in plain JavaScript.

**The windows ask on a clock.** Related reads again at every pause in
writing (`GRAPH_SETTLED_TOPIC`) and every 5 s while the index builds; a
search node by meaning polls the status every 1 to 3 s while it shows; so
do the status lines in Cmd+F and View…. Unlinked mentions run their
full-text search again at every pause.

## Measured while planning (2026-10-26)

On your MacBook Air M4 (4 performance and 6 efficiency cores, 16 GB, no
fan), with granite-97m as the app ships it, over 2,000 of evalspace's 4,858
documents (median 32 tokens, 90th percentile 157, longest 507). Scratch
scripts, outside the repo. Documents are 88% of blocks in evalspace, so 100k
blocks make about 88,000 documents.

**The model, by engine:**

| Engine | A document | CPU a document | 100k blocks | A million |
|---|---|---|---|---|
| int8 model, half the cores at nice 10 (today) | 7.2 ms | 35 ms | 11 min | 1.8 h |
| int8 model, macOS's background band (the efficiency cores, as Spotlight indexes) | 40 ms | 149 ms, efficiency cores | 58 min | 9.8 h |
| fp32 model, half the cores | 7.3 ms | 36 ms | 11 min | 1.8 h |
| fp32 model, the GPU (WebGPU, in onnxruntime-node 1.30) | 6.1 ms | 1 ms | 9 min | 1.5 h |
| int8 model, the GPU | 14.6 ms | 21 ms | | |

- **The GPU frees the CPU and saves no time.** Its vectors equal the fp32
  model's on the CPU (cosine 1.000), and it holds the GPU at 98 to 99% busy
  for the whole run, the GPU every window draws on. The int8 model on the
  GPU runs its quantized steps on the CPU, at half the speed, and its
  vectors drift (cosine 0.95, as low as 0.90).
- **Core ML can't run this model through onnxruntime.** Its provider takes
  746 of the graph's 890 nodes in 49 pieces and then fails to build the
  model's plan; with fixed shapes it takes 262 nodes in 48 pieces and stops
  on a MatMul. The fp16 build fails to load (a float16 cast in the rotary
  embedding). The Neural Engine needs the model converted to Core ML and a
  native helper to run it: a spike of its own, which the phone's search by
  meaning (M6) may want too.
- **Batches of 1,024 tokens** take 6.5 ms a document and the process holds
  755 MB; today's 8,192 take 7.2 ms and hold 1.38 GB. A query waits behind
  the batch in flight, so a smaller batch serves it sooner.

**One query** (Cmd+F, a clause by meaning): 2.6 ms on the CPU (90th
percentile 2.9), 10 ms in the background band (19), 22 ms on the GPU (its
first 183 ms).

**A search at a million vectors** (384 dimensions, the best 50):

| | Time | Memory |
|---|---|---|
| float32, plain JavaScript (today) | 26 ms at 100k, 260 ms at a million | 1.5 GB |
| int8, plain JavaScript | 260 ms | 394 MB |
| int8, a WASM SIMD kernel (245 bytes) | 20 ms | 394 MB |
| int8, the same with relaxed SIMD's dot product | 8.3 ms | 394 MB |

The kernel's scores sit within 0.0017 of the float ones. No approximate
index is needed: the refactor plan's line was 50 ms.

**What int8 changes**, on evalspace's real vectors (2,000 documents, 500 of
them as the queries): each top 10 keeps 96.8% of its entries with a scale
per vector (94.9% with the 7-bit query relaxed SIMD needs, 96.2% with a
scale per dimension), and the top 1 stays the same 95% of the time.
**Re-ranking the int8 search's best 50 by the float vectors gives the float
top 10 exactly**, every time. S1's harness put int8 vectors at 0.463 MRR
against 0.477; on its 37 queries one answer moving from first place to
second moves MRR by 0.0135, so that gap is one query.

## 1. A pass takes what changed

**What a document reads.** S1's `full` document
(`services/semantic-documents.ts`): the block's heading and note, the labels
of its parent and grandparent by its home placement, its tags, its fields'
values (a value naming a node reads the node's text), and the rules that
leave it out, two of which read the whole chain above it (under Tags or
Properties; a year, month or day of the Calendar).

| A document reads | A write that changes it is named by | The pass builds again |
|---|---|---|
| The block's text, note and kind; whether it is live and placed | `blocks` (the rows under a block trashed or restored come with it, EA4), `places` | the block |
| Its tags and its fields' values | `tags`, `fields` (a tag or a field renamed rewrites each carrier's row, so each is named) | the block |
| Whether it has rows (the bare-container rule) | `lists` | the block |
| Its parent's and grandparent's labels | a block whose text or kind changed (`label`, a new record of the triggers) | the rows one and two levels under it, by their home placement |
| | a block moved (`places`) | the rows one level under it; every row under it when the move leaves or enters Tags, Properties, or the Calendar's years and months |
| A node's text, through a field value naming it | `label` | the blocks holding a value that names it |

The `label` record is one condition on the triggers EA6 installed
(`change-sets.ts`): `old.content IS NOT new.content OR old.kind IS NOT
new.kind`. It goes to the pass alone; the windows' change set doesn't carry
it.

**The documents by id.** `semanticDocuments(ctx, ids)` builds the documents
of the blocks it is given, each read by key: the blocks, their home
placements and the chains above them, their tags and values. The whole read
(`listSemanticDocuments`) stays for S1's evaluation and as the test's
oracle.

**Where.** The session gathers what each change set names, beside EA8's
search keeper (`workspace-session.ts`, `keeping`), and sends it to the
worker with the cue. The worker writes it into a table of its own in
`vectors.db` before anything else, and works from that table, so a quit or
a crash in the middle of a pass loses nothing. It builds the documents the
table names and those the rules above reach from them, hashes each, embeds
the ones whose hash changed, and drops the vectors of blocks no longer
documents.

**When.** Once the saves settle, as the phone's snapshot does: 10 s after
the last save, 60 s at most while you keep writing, and at quit. Today
the pass follows every save. A heading with 130 rows under it, renamed
over three saves, is embedded with them once (Decide first 3).

**What it costs.** A one-word edit builds one document, hashes it, and
embeds it: about 3 ms of the worker, the same at every size. A renamed
heading costs its rows one and two levels down; a renamed tag, its carriers;
a moved block, its rows one level down. That is what changed in each
document's text, and no pass reads past it.

## 2. A whole pass, in slices

**When.** Three times only: the store empty, or made by another model or
another version of the document rules (a constant, bumped with a test that
fails when a fixture's documents change); the index built again (a reload
until EA11, File › Rebuild Index, a new build until EA11); and a session
that ended without the worker's stop (a crash, a worker that died). The
session tells the worker which at its start; `vectors.db` records a session
in progress and clears it at the stop.

**How.** The blocks in the index's order, 2,000 at a time: each slice's
documents built by id, hashed against the stored hashes, the stale ones
embedded. The slice reached is kept in `vectors.db`, so a quit resumes
where it stopped. One slice is held at a time. A vector whose block is
gone is deleted at the end, by a walk of the stored ids in slices.

**A trashed block keeps its vector**, out of the search, so an undo or a
restore embeds nothing; the vector goes with the block (Delete for good,
Empty Trash). Today a trash deletes the vector and a restore embeds it
again: an undo of a deleted page of 2,000 rows costs 14 s of half the
cores.

**The first build** is a whole pass from an empty store. Search by meaning,
Related and the trails' meaning hops answer from what it has embedded so
far, as today. How it runs is Decide first 1.

## 3. The vectors: int8, searched exactly

- **Each vector is kept twice in `vectors.db`**: int8 with its scale (388
  bytes) and float16 (768 bytes). The worker holds the int8 ones: 39 MB at
  100k, 390 MB at a million, where float32 holds 1.5 GB. A search scores
  every int8 vector and re-ranks its best 50 by their float16 copies, read
  from the file by id: the float search's results, exactly. On disk, 1.16
  KB a block: 116 MB at 100k, 1.16 GB at a million, where today's float32
  takes 150 MB and 1.5 GB. Your answer of 2026-10-22 (int8) stands, with
  nothing lost.
- **The kernel**: relaxed SIMD's dot product in WASM, 8 ms at a million,
  with the standard SIMD kernel (20 ms) where the instruction is missing.
  Its source is WebAssembly text in the repo; a test assembles it and holds
  the bytes the worker loads to it. The best k of a million scores are found
  by a selection, in linear time, so Related's reach of up to 5,000 costs
  what 50 does.
- **Related's page vectors and the trails' pairs** (RB1, TQ2) read the int8
  vectors, scaled back: an average of a page's rows, where the rounding
  washes out.
- **The format changes**: today's float32 vectors are dropped and embedded
  again, in one first build (evalspace: about 35 s at half the cores, 3 min
  in the background band). No conversion code.
- **The embedder's batch** goes from 8,192 tokens to 1,024: the same speed,
  half the memory, and a query never waits behind more than one small
  batch. A query is served ahead of the pass's next batch.

## 4. What a pass changed, named

- **The worker keeps what it last answered** for each page's Related and
  each search node's clause by meaning: the vector it ranked by, its hits,
  and the score of its last hit. At a pass's end it tests the vectors it
  changed against them, and names the pages and the clauses whose answer
  could change: a changed vector scoring at or above the last hit, a hit
  changed or gone, a row of the page's own subtree changed. Cmd+F's queries
  pass and are kept by no one.
- **The main process names them in a change set**: Related's pages in a
  new list, `related`, which the window lands on `related:<id>`; the search
  nodes with those clauses in `results`, as EA8 names a node. The status
  (how far a pass has got) comes with every pass's end, as a change set's
  global, `meaning`.
- **What goes**: Related's read at every pause and every 5 s while the
  index builds; the status polls of a search node by meaning
  (`useSemanticFillSettled`) and of the status lines (`useSemanticStatus`);
  EA8's naming of a node by meaning once writing pauses.
- **Unlinked mentions** read again at a pause only when a block the change
  sets named since their last read could be one: the window sends those
  ids, the main process tests their text against the page's names, and the
  list is read again when one matches or was listed. Today the full-text
  search runs at every pause, whatever changed.

## 5. Settings: the index

Settings › Workspace gets a group, **Search by meaning**, with one row:

| State | The row says |
|---|---|
| Ready | 102,477 blocks indexed |
| Building | 45,210 of 102,477 blocks indexed, about 20 minutes left |
| Checking (a whole pass with a full store) | Checking 45,210 of 102,477 blocks |
| Stopped | The worker's error |
| Off | No model in this build |

Text alone, in the row's description; no new primitive. The time left is
the last minute's rate. **Motion**: none; the text changes in place as each
pass's status lands.

## What you see

- **Search by meaning, Related and the trails find what you wrote** about
  10 s after you stop writing (Decide first 3), at every size. Today it
  follows each save, a second later, behind a read of every document (3 s
  at 100k).
- **Related and a search node by meaning stay still** until a pass changes
  what they show. Today Related reads again at every pause.
- **The first build** as Decide first 1 says, its progress in Settings, and
  resumed across launches.
- **An undo of a delete** brings its rows back to search by meaning at
  once.
- No new motion; the Settings row above is the one new piece of UI.

## Tests

- **`services/semantic-documents.test.ts`**: the documents by id equal the
  whole read's for the same ids, on S1's fixture and along the writer's
  random walk.
- **`semantic/indexer.test.ts`**, extended: random workspaces and random
  writes through the services (the writer's walk, `org-writer.test.ts`),
  with a fake embedder; after each cue, the store's hashes equal a whole
  pass's, block for block. It counts: a one-word edit builds one document
  and embeds one, at two workspace sizes. A crash in the middle of a pass,
  a rebuild, and a quit with changes not yet passed each end equal to a
  whole pass.
- **`semantic/vector-store.test.ts`**: the int8 search's top 10 re-ranked
  equals float32's, on random vectors; the kernel's bytes equal its text
  assembled; a trashed block's vector is kept and found again on restore.
- **The kept answers**: along the walk, a page's Related and a clause's
  pool, read after each pass, change only when the pass named them.
- **`e2e/semantic-index.spec.ts`**, extended: a first build resumes after a
  relaunch; an edit is found after the saves settle; a Related list
  on screen takes a pass's naming; the Settings row shows each state.
- **The probe** at the four sizes: the worker's CPU after a one-word edit
  (`type a word, after`), its memory, the first build's time, a query's
  time.

## Order

One commit each, on main:

1. The documents by id, held to the whole read.
2. The store: int8 and float16, the kernel, the exact search, the smaller
   batch; today's vectors embedded again.
3. The pass by change: the `label` record, the session's gathering, the
   worker's table, the reach, the cue, the walk test.
4. The whole pass in slices: the first build and the check, resumed, the
   trash's vectors kept, and Decide first 1's engine.
5. Named after a pass: Related, the clauses by meaning, the status, the
   unlinked mentions' test, the Settings row.
6. The probe at four sizes, the ledger (E12 and E13 marked), the roadmap,
   the backlog.

## Risks

- **The reach misses something a document reads**, and a vector stays
  stale until its block changes or the next whole pass. The walk test
  holds every cue to a whole pass, and a whole pass follows every rebuild
  and every crash.
- **The document rules change without their version**, and the store keeps
  vectors of old documents. The fixture test fails on any change to them
  and names the constant.
- **Relaxed SIMD's dot product is defined only for a 7-bit second
  operand**: the query is quantized to it, which the 94.9% above measured
  before the re-rank; the re-rank restores the float order.
- **The background band throttles the worker's disk too**: a slice's write
  to `vectors.db` is measured there before the band is used.
- **The window's GPU**: not measured with the GPU busy, which needs your
  real window. Decide first 1's GPU option would be measured that way
  before it ships.

## Decide first

1. **How the first build runs.** The first build is the one large job
   left once a pass takes what changed, with a model change and a large
   rename (a tag on 5,000 blocks re-embeds 5,000 documents). At 100k
   blocks / a million:
   - **The background band, lifted while you're away** (recommended): the
     worker runs where macOS runs Spotlight's indexing, on the efficiency
     cores, and on half the cores while the Mac is on power and has had no
     input for two minutes. 11 min to 58 min / 1.8 h to 9.8 h, as you use
     the Mac. Nothing you do competes with it; the Air stays cool.
   - **As today**: half the cores at a low priority, 11 min / 1.8 h. The
     performance cores are busy whenever you aren't using them, and a
     fanless Air runs warm for the length of it.
   - **The GPU**: the fp32 model on WebGPU, 9 min / 1.5 h, with the CPU
     free and the GPU at 99% for the length of it, the GPU your windows draw
     on. The app grows by 292 MB (the model at full precision), and
     everything is embedded again once. S1 scored this model 0.491 MRR
     against 0.477, the one-query gap above.
   - **The Neural Engine** is out of reach through onnxruntime; a spike of
     its own (the model converted to Core ML and a native helper) would
     tell.

   **Your answer, 2026-10-26: the background band, lifted while you're
   away.**
2. **Vectors shared between Macs**, which the refactor plan put here. A
   second Mac reading the first's vectors through the folder skips its own
   first build. Recommended: **each Mac builds its own until EA13**, which
   carries them with device sync if a second Mac's first build matters
   then. The folder's layout is EA12's and device sync EA13's, so a vector
   file format now would come before both. EA9 keeps each vector's text
   hash, which is what a second Mac needs to match its documents to them.
   Or **vectors in the folder now**: `.aleph/vectors/` as files of
   int8 vectors by text hash, written as they are made; 40 MB at 100k,
   390 MB at a million in iCloud, which the phone could read for Related
   too.

   **Your answer, 2026-10-26: each Mac builds its own until EA13.**
3. **When a pass runs.** Recommended: **once the saves settle**, as the
   phone's snapshot does (10 s after the last save, 60 s at most): search
   by meaning finds an edit about 10 s after you stop writing, and a
   heading renamed over several saves embeds its rows once. Or **after
   every save**, as today: about a second later, and a heading's rows
   embedded again at each save while you type in it.

   **Your answer, 2026-10-26: once the saves settle.**

## As built (2026-10-26)

Built on main: 987fc82f (the documents by id), 888eb568 (the store, the
kernel, the re-rank), 180e3d6f (the pass by change), 778f8fc8 (whole passes
in slices, the kept vectors, the band), 67407ff3 (what a pass changed,
named; Settings), and three the probe led to: 05f42d99 (the embedder's
threads), a9b96fbc (a quit with no worker running) and 9b0dfda4 (a clause's
pool answered as kept); then the docs with the probe's numbers. As
planned, but for these:

- **The documents by id** (`semanticDocuments`) share their rules with the
  whole read (`documentOf`, `pathLabel`), which S1's evaluation keeps, and
  `canonicalParentsOf` shares the canonical order with `canonicalParents`.
  A slice of 2,000 takes 62 ms at 6k and at 50k; one document 0.07 ms.
- **The store** keeps a vector's int8 copy and its float16 one in one row,
  with `live` (searched or kept out) and the session's state in `meta`:
  the whole pass under way, the document rules' version, and whether the
  last worker stopped. The kernel's two builds are WebAssembly text in the
  repo, assembled by `pnpm kernel` (`scripts/assemble-kernel.ts`, with
  `wabt` a dev dependency); `kernel.test.ts` holds the bytes to the text
  and each build to the integer dot products. A search re-ranks `limit +
  max(40, limit)` candidates; two blocks within float16's rounding of each
  other can swap, which the test allows (gaps of 0.00001 on random
  vectors).
- **The `renamed` record** rides on the change set's body and is taken off
  before the windows hear it; the session gathers each body
  (`semantic/changes.ts`) and the index sends what gathered on the cue.
- **The reach's walk test** passed on its first run but caught one of five
  broken rules: the writer's workspace has no document whose path a rename
  or a move changes (the step's detail is filed in the Library, whose home
  is the Library). A test per rule on a recipe, a soup and a step of its
  own catches every one; the holders' rule needs a rename whose labels
  follow later, since labels that follow at once name the holders anyway.
- **A whole pass is owed** (`wholeOwed`) for a store made or emptied now, an
  index the open rebuilt (the session says so in the start), new document
  rules (`DOCUMENTS_VERSION`, which a pinned digest of the fixture's
  documents guards), or a last worker that never stopped. A kill and a
  relaunch on a 6k copy checked every vector in 1.25 s of CPU with no model
  call.
- **The band**: the worker sets itself with `taskpolicy` (priority 4 in
  `ps`), lifts it while a search embeds, and the main process watches for
  you being away (every 15 s while a whole pass runs, and on going to
  battery). A probe's first build ran lifted while you were away, back in
  the band when it ended.
- **What a pass names**: the worker keeps up to 64 Related answers and 64
  pools (`semantic/answers.ts`); an answer asked before there was anything
  to rank (an empty index, a page with no vector) is kept as one any new
  vector changes, which two e2e specs found. A whole pass names every kept
  answer when it ends, so none goes on saying it indexes. A change set that
  only names a pass's end starts no pause in the writes in the window.
- **Unlinked mentions**: `mentions_unlinked` and the window's `trackNamed`,
  as planned; a list paged past what it shows reads again at every pause.
- **Found by the probe**: ONNX Runtime's threads spin between runs, which
  cost a typed word 0.3 s of the worker's CPU at 6k; off, a lone document
  costs 21 ms where it cost 127, and a first build half its CPU (05f42d99).
  And a typed word still cost the worker 1.6 s at 100k, where the pass read
  one document: every search node by meaning runs whole after each pause
  (EA8's rule), and each run asked the model to embed its clause's text
  again, 40 nodes in the probe's 100k workspace (2 in evalspace, the rest its
  Library's copies). The worker answers a clause's pool as kept until a
  pass names it, and searches a named one again with the vector it kept
  (9b0dfda4). The nodes still run whole on the main process at every
  pause, which EA8's rule asks; P5 keeps them
  ([`p5-every-search-node-kept.md`](./p5-every-search-node-kept.md)).
- **A quit with no worker running**, inside the launch's first ten seconds
  or after the worker died, dropped what changed that session; the main
  process now writes it into `vectors.db`'s pending rows (a9b96fbc).
- **Each pass by change logs** what it read, embedded and took out, and its
  CPU, as the org writer logs each save.

## Measured (2026-10-26)

A probe of its own (in the session's scratchpad, as EA8's was): each of
the probe's workspaces opened by the packaged app in a fresh folder, the
first build waited for, a word typed in a row twice, 25 s apart, with the
worker's CPU and its pass's log line, then a relaunch. Run twice: before
9b0dfda4 (the clauses by meaning asked the model at every pause) and
after. The builds ran lifted, you away from a Mac on power; the band's
rate is the bench's (40 ms a document).

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| First build, lifted | 35 s | 2.9 min | 5.7 min | 12 min |
| Its CPU | 1.7 min | 7.8 min | 16 min | 35 min |
| A typed word's pass, documents read and embedded | 1 and 1 | 1 and 1 | 1 and 1 | 1 and 1 |
| The pass's time, and its CPU | 32–52 ms, 80–96 ms | 25–45 ms, 49–85 ms | 23–31 ms, 53–56 ms | 45–51 ms, 100–112 ms |
| The worker's CPU over the 25 s after the word | 0.11–0.15 s | 0.07–0.21 s | 0.08–0.21 s | 0.14–0.30 s |
| The same, before 9b0dfda4 | 0.12–0.15 s | 0.18–0.29 s | 0.42–1.38 s | 1.57–1.64 s |
| EA2's, a whole pass after every save | 0.14 s | 0.81 s | 1.43 s | 3.07 s |
| A relaunch: ready, the worker's CPU | 13 s, 0.13 s | 13 s, 0.16 s | 13 s, 0.17 s | 13 s, 0.27 s |

- **A save costs the semantic index one document at every size**, where it
  cost a read of every document: 0.10 s of CPU at 100k where 3.07 s, about
  the same at a million where 30 s.
- **The relaunch** waits the ten seconds the worker's start keeps for the
  launch, and loads the vectors; it owes no pass.
- **Memory**: the worker holds 450 to 530 MB at the end of a build, the
  model loaded, and 107 to 182 MB after a relaunch, the vectors loaded and
  the model not yet; the vectors themselves take 36 MB at 100k, where
  float32 took 150 MB.
- **What the probe doesn't measure**: a first build in the band, which the
  bench measured apart (40 ms a document on the efficiency cores), and
  Related and the clauses read only when named, which the e2e specs hold
  (`related-blocks.spec.ts` and `search-meaning.spec.ts` fill as the index
  does, in 3 to 5 s where they waited on polls).
