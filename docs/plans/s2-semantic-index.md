# S2 — Semantic search: the model in the app and its index

`docs/roadmap.md`, phase 1, S2: "`packages/embeddings` behind its interface,
in a utility process; the vector cache keyed by (model, text hash),
incremental, usable while it fills." S1 picked the model
(granite-embedding-97m-multilingual-r2), what one document is and how the app runs a
model (`plans/s1-semantic-evaluation.md`). S2 puts the model in the app,
keeps an index of every block's vector, and answers a search by meaning
through a service. S3 puts that search in Cmd+F. Planned 2026-09-30.

**Status: shipped 2026-09-30.** The three questions under Decide first were
answered the same day, all as recommended. The model then changed from bekko-a8m
to granite-97m, over bekko's Gemma-derived tokenizer (S1's plan,
Decisions).

## Answered (Miguel, 2026-09-30)

1. **The build downloads the model**, at a pinned revision, checked by
   SHA-256, and cached.
2. **The model unloads after ten minutes idle.**
3. **The first index uses half the cores, at low priority.**

## What it is

At launch, a few seconds after the window shows, the main process starts a
utility process for the open workspace. The worker loads the model, reads
the index (read-only), builds each block's document, and embeds the blocks
whose text changed since it last ran. It keeps the vectors in
`vectors.db`, in the workspace's folder beside `index.db`, a file no rebuild
touches. After each save of the org file the main process tells it
something changed, and it embeds what did. A search sends the query to the
worker and gets back the closest blocks among those indexed so far, with
how far indexing has got.

## The model in the build

The model is 98 MB (int8), and its tokenizer 25 MB. Git doesn't hold them. A
script, `scripts/fetch-model.mjs`, downloads the files from the Hugging Face
hub at a pinned revision, checks each against a SHA-256 written in the
repo, and puts them in `packages/desktop/build/models/granite97m/`
(gitignored). Its licence goes in `licenses/`: Apache 2.0, IBM's model, in
the ONNX build onnx-community publishes.
It runs first in `pnpm package`, and does nothing when the files are
already there and match. electron-builder copies the folder into the app
(`extraResources`), and the worker finds it under `process.resourcesPath`;
in `pnpm dev`, under `build/models/`.

The rest is the spike's, from S1's plan: `@aleph/embeddings`,
`onnxruntime-node` and `@huggingface/tokenizers` become dependencies of the
desktop app; `onnxruntime-node` goes in `asarUnpack`, with its Linux and
Windows binaries left out; `@aleph/embeddings` is bundled like the other
workspace packages; the worker is a second entry of the main-process build.
The app grows by about 210 MB on disk.

## The worker

`electron/main/semantic/worker.ts`, a utility process, one per open
workspace, started and stopped with the workspace session: an open starts
it, a close (quit, switch, rebuild) stops it. Messages from the main
process: `sync` (something changed), `search`, `status`, and `stop`.

- **CPU.** ONNX Runtime gets half the cores, and the process runs at low
  priority (`os.setPriority`), so the first index of a large workspace
  shares the machine. At 5.8 ms a block, 100,000 blocks take about ten
  minutes at full speed; at half, about twenty.
- **Memory.** The model's resident size is measured in S2 (bekko held
  540 MB; granite-97m's graph is smaller). The worker unloads
  it after ten minutes with nothing to embed or search, and loads it again
  on the next (half a second). Question 2.

## The vector store

`vectors.db`, SQLite through `better-sqlite3`:

- `meta`: the model's ID and dimension count. A different model empties
  the table and indexing starts over.
- `vectors`: `block_id` (the key), `text_hash` (SHA-1 of the document
  text), and the vector as a BLOB.

Vectors are stored as 32-bit floats: 1.5 KB a block, 150 MB at 100,000.
int8 with one scale each would be 388 bytes, and cost bekko nothing in S1's
harness (MRR 0.4588 against 0.4586), but it cost granite-97m 0.013 (0.4634
against 0.4765), past the 0.005 this plan allowed.
The worker keeps them in memory as one array for search: brute-force
cosine over 100,000 vectors of 384 dimensions is a few tens of
milliseconds.

## What it indexes, and when

Each block's `full` document, every exclusion rule on
(`services/semantic-documents.ts`, from S1). A pass builds every document,
hashes it, and compares with `vectors.db`: new or changed text is embedded,
and vectors of blocks that are gone or now excluded are deleted. A parent's
rename changes its children's documents, and the hash catches that with no
bookkeeping.

The pass runs at start, and after each save of the org file (the flusher's
write, already one second after the last edit), with passes coalesced while
one runs. Building every document takes 1.8 s at 100,000 blocks today,
nearly all of it looking up each block's home placement one query at a
time. One query can do it for every block: the ordering
`pickCanonicalPlacement` uses becomes one shared SQL fragment, used there
and in the bulk query, which is also the fix the Calendar & dates item on
day placements asks for. Measured in S2, with a floor in
`pipeline-perf.test.ts`.

## Search

Types first, in `@aleph/shared`: `SemanticHit` (`blockId`, `score`) and
`SemanticStatus` (the model, blocks indexed, blocks to index, and whether a
pass is running). The main process's `services/semantic-search.ts` talks to
the worker; the IPC channels `semantic:search` and `semantic:status`, the
preload and the local data service carry them to the renderer. Search
answers over the vectors present, so it works while the index fills; the
status says how far it has got. S3 builds the box on these.

## Tests

- **The pass** (`semantic/indexer.test.ts`), with a fake embedder that
  turns text into a fixed vector: a first pass embeds every document; a
  second embeds nothing; an edit, a rename of a parent, a trash and a new
  exclusion each re-embed or delete exactly what they should; a different
  model ID starts over.
- **The bulk documents** equal what `listSemanticDocuments` builds one
  block at a time today, on S1's fixture and on `evalspace.org`'s shape.
- **The packaged app** (`e2e/semantic-index.spec.ts`): a small workspace
  is indexed; a search for "cansado" brings back the note that says "i'm
  beat, off to bed"; an edit is searchable after the save; the status
  reaches the total.

## Left out

- The search box, and meaning in search nodes: S3 and S4.
- Chunking a very long block: a row is one paragraph at most, and S1 found
  whole outlines worse than their rows.
- Dirty tracking per block: the full pass is cheap once the lookup is bulk.
  If a workspace grows past what it can keep up with, P2's per-heading
  changes give it the list.

## Decide first

1. **How the model gets into the build.** (a) Downloaded by the build
   script from Hugging Face at a pinned revision, checked by SHA-256, and
   cached. (b) Committed to the repo through Git LFS. Recommended: (a).
   Nothing large in git, and a clone stays small; the build needs the
   network once per machine.
2. **Memory while idle.** (a) Keep the model loaded while the app runs:
   about 540 MB, and every search is instant. (b) Unload it after ten
   minutes idle: the first search after a pause waits half a second.
   Recommended: (b). 540 MB is a lot to hold for a feature used now and
   then.
3. **CPU while indexing.** (a) Half the cores at low priority: a first
   index of 100,000 blocks takes about five minutes (bekko; about twenty
   with granite-97m) and leaves the machine free. (b) Every core: about half the time, with the fans on.
   Recommended: (a). The first index happens once, and later passes embed
   a block or two.

## Files

- `packages/shared/src/types/`: `SemanticHit`, `SemanticStatus`.
- `packages/desktop/scripts/fetch-model.mjs` (new), with the pinned
  revision and hashes; `package.json` (`package` runs it; the three
  dependencies); `electron-builder.yml`; `electron.vite.config.ts` (the
  worker entry, `@aleph/embeddings` bundled); `.gitignore` (`build/models/`).
- `packages/desktop/electron/main/semantic/`: `worker.ts`, `indexer.ts`
  (the pass, testable without Electron), `vector-store.ts`, with tests.
- `packages/desktop/electron/main/services/semantic-search.ts` (new): starts,
  stops and talks to the worker.
- `packages/desktop/electron/main/services/semantic-documents.ts` and
  `placements.ts`: the bulk lookup and the shared ordering.
- `packages/desktop/electron/main/workspace-session.ts`: start and stop the
  worker; tell it after each save.
- IPC, preload and the local data service: `semantic:search`,
  `semantic:status`.
- `packages/desktop/e2e/semantic-index.spec.ts` (new).

## As built (2026-09-30)

- **The model** is granite-97m (see Status): its folder is named by
  `APP_MODEL.id` (`build/models/granite-embedding-97m-multilingual-r2@int8/`,
  121 MB with the tokenizer), fetched at revision `536a9f24` of
  onnx-community's ONNX build. Its Apache 2.0 notice is in
  `licenses/granite-embedding-97m-multilingual-r2-Apache-2.0.txt`.
- **Vectors are 32-bit floats.** int8 cost granite-97m 0.013 MRR in S1's
  harness, past the 0.005 allowed (above, The vector store).
- **The search's renderer side waits for S3.** S2 ships the two IPC
  channels, `semantic_search` and `semantic_status`, which the end-to-end
  test calls; the wrappers in `src/lib/ipc.ts` and the local data service
  come with the box that uses them.
- **The home-placement ordering** is written once, `CANONICAL_ORDER` in
  `placements.ts`, for `pickCanonicalPlacement` and the bulk
  `canonicalParents`; `buildAncestorPaths` now uses `canonicalParents` too.
  The document build fell from 1.8 s to 0.55 s at 100,000 blocks, and
  collects a block's subtree only for the evaluation's `subtree` variant.
- **An async IPC handler's failure** is wrapped and logged like a sync one's
  (`ipc/index.ts`).
- **The worker** starts ten seconds after the workspace opens (three,
  until S3), reads the index read-only through `better-sqlite3`, and reads
  a pasted wall of text in one row to its first 2,048 tokens. The main process restarts a worker
  that dies, three times a session at most.

Measured on the author's Mac, 2026-09-30:

- **The app**: 537 MB on disk, from 329 MB (the model 121 MB, the runtime
  85 MB).
- **`evalspace.org`** (2,429 blocks indexed): about 20 seconds from the
  worker's start, 90 s of CPU on half the cores at nice 10; `vectors.db`
  3.7 MB; the worker holds 649 MB with the model loaded.
- **Tests**: `indexer.test.ts` and `vector-store.test.ts` (with a fake
  embedder), `canonicalParents` against `pickCanonicalPlacement`, a floor in
  `pipeline-perf.test.ts`, and `e2e/semantic-index.spec.ts`: indexed, found
  by meaning in two languages, an edit found after its save, the vectors
  kept across a relaunch.
- **The end-to-end suite**: 319 of 320. `selection.spec.ts:176`, which
  measures rows' drift while a selection indents, read 1.5 px against the
  1 px it allows, and passed three times of three alone. It indents about
  3.5 s after launch, when the worker starts; watch it.

