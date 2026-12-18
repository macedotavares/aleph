# S1 — Semantic search: the evaluation and the packaging spike

`docs/roadmap.md`, phase 1, S1: "The script and the query set; both models;
hybrid against semantic-only; FTS5 against Orama for keywords;
`onnxruntime-node` unpacked from asar in a packaged build. Decides the model
and the keyword engine." S1 also answers two of the roadmap's open notes,
what one document is and what to do about spelling and accents, since both
are measured the same way. Planned 2026-09-30.

**Status: shipped 2026-09-30.** The model is
granite-embedding-97m-multilingual-r2 (Decisions, at the end). The two questions under Decide first were answered the same
day, both as recommended.

## Answered (Miguel, 2026-09-30)

1. **Any copy of an answer counts as a hit.**
2. **Long notes go in first**: 30 to 50 in `evalspace.org`, and 6 to 8 blind
   queries aimed inside them.

Then a correction from you, the same day: "Aleph's notes don't even allow
newlines!!" A note is one line of small text under a row, and long content
is an outline. So the 32 long notes went in as outlines: each paragraph, e-mail
header line and transcript turn a row under its item. The 32 multi-line notes
the corpus already had were turned into rows the same way. Long content is
therefore a node with many rows, and what that means for the index is the
`subtree` variant below.

## Candidates (surveyed 2026-09-30)

MIT or Apache 2.0, multilingual with Portuguese, an ONNX build, and small
enough to ship in the installer. The score is MMTEB multilingual retrieval
as the vendors report it (the Granite R2 and bekko model cards); the query
set decides.

| Model | Licence | Parameters | Dimensions | Prefixes | MMTEB retrieval |
|---|---|---|---|---|---|
| multilingual-e5-small | MIT | 118M | 384 | `query: ` / `passage: ` | 50.9 |
| bekko-embedding-v1-a8m | MIT | 7.7M active, 106M in all | 384, cut to 256/128/64 | none | 56.2 |
| granite-embedding-97m-multilingual-r2 | Apache 2.0 | 97M | 384 | none | 60.3 |
| granite-embedding-311m-multilingual-r2 | Apache 2.0 | 311M | 768, cut to 512/384/256/128 | none | 65.2 |

EmbeddingGemma, out on its licence, scores 62.5 on the same table, so both
Granite models are in its range or above it.

- **multilingual-e5-small** is the roadmap's first candidate and the
  baseline. About 118 MB as int8 ONNX.
- **bekko-a8m** is mostly an embedding table (a lookup) with a small encoder
  on top, so it should embed much faster than the others. About 124 MiB with the
  table in int8.
- **granite-97m** (ModernBERT, CLS pooling, 32k context) is the likely pick
  on size and score. The hub has an fp32 ONNX; its int8 size and whether
  quantizing it costs recall are measured here.
- **granite-311m** is the ceiling: about 310 MB as int8, which would more
  than double the installer. It's in the evaluation so the cost of the
  smaller models is known.

Left out: gte-multilingual-base (57.2) and snowflake-arctic-embed-m-v2.0
(54.8), three times granite-97m's size for a lower score;
paraphrase-multilingual-MiniLM, trained for sentence similarity and weak at
retrieval; Qwen3-Embedding-0.6B and bge-m3, too heavy to ship.

## What the evaluation runs

**The corpus** is `evalspace.org`, loaded by the app's own loader into a fresh
index, so each block's text, ancestors, field values and FTS5 row are what
the app has: 2,888 blocks. Besides the original content and the generated
rows, 32 long items (e-mails, meeting transcripts, clippings, diary entries,
reading notes; 9,500 words), each an outline under a heading that doesn't
give its content away, written to agree with what the corpus already says.

**The queries** are `evalspace.queries.json`: 38 queries. The first 30: 21 in
Portuguese, 7 in English, 2 mixed; 12 cross a language, 6 need the parent's
heading, 2 the field values, and one has no answer. q31 to q38, written
blind by an evaluator agent the same day, each aim at one sentence deep
inside a long item, 5 of them across a language. Scored as the file's notes
say: recall@5, recall@10 and MRR over the grade-2 blocks, grade 1 neutral;
trap@5, the share of queries with a trap ranked above the first answer; and
for the no-answer query, its top score against the distribution of top
scores. Any copy of an answer counts, and so does the row that holds it: a
search that lands on the e-mail, or on its row with the fact, has found it.

**Retrieval**, three ways: keyword only, meaning only, and hybrid, the two
lists merged by reciprocal rank fusion (k = 60), with the keyword list whole
or cut to its top 20.

**Keyword engines**, two: FTS5's `bm25()` as the index has it (`unicode61`,
accents folded), and Orama 3.1's BM25 over the same documents, its words
split by `Intl.Segmenter`. Orama earns its place only by beating FTS5 here,
since FTS5 is already in the index.

**What one document is**, five variants, each run through both halves:

- `text`: the block's heading and note.
- `path`: the same, with the headings of its parent and grandparent.
  Anchors, calendar years and months are dropped from the path; a day
  reads as its name.
- `fields`: the same, with its tags and field values (`#filme`,
  `director: Wim Wenders`).
- `full`: path and fields together.
- `subtree`: heading and note, then every row under the block, so a node
  carries its whole outline. This is where a model's window counts: e5
  reads 512 tokens; the others read up to the evaluation's cap of 4,096
  (a block's subtree can be the whole corpus, and a 32k-token text sent
  granite past 17 GB). The longest real item runs about 1,500 tokens.

**What the index leaves out**, measured as rules, each reporting how many
blocks it drops and what it does to the scores: calendar years, months and
days, the anchors, kind containers (`Fields`, `Template`, `Options`),
anything under Tags and Properties, rows with no letter in them, and short
untagged rows that only hold children ("Ingredientes").

**Spelling and accents.** FTS5 already folds accents, for documents and
queries alike. The keyword half runs with and without a pre- and
post-reform fold ("projecto" and "projeto", "acta" and "ata", "acção" and
"ação", "óptimo" and "ótimo", about 75 pairs), applied to both sides.
The embeddings take the text as written; the per-query results show whether
they need the help.

**Measured per model:** files on disk, load time, time to embed the whole
corpus, time per query, peak memory, and a brute-force cosine search over
every vector.

## Where the code goes

- **`packages/embeddings`**, new. The `Embedder` interface
  (`embed(texts, role: 'query' | 'document')`, with the model's ID and
  dimension count), each model's prefixes and pooling, and one
  implementation on `onnxruntime-node` with `@huggingface/tokenizers` (pure
  JS). Transformers.js does the same work, but it brings `sharp`, a native
  image library, and a second ONNX runtime for the browser, which an
  installer would carry for nothing. It's the fallback if a candidate won't
  run on the lean path. S2 builds the worker and the vector cache on this
  interface.
- **The document builder**, `electron/main/services/semantic-documents.ts`:
  a block's text under each variant, and the exclusion rules. The
  evaluation uses it, and S2 indexes with the winning variant.
- **The evaluation**, `electron/main/semantic/semantic-eval.test.ts` with
  `eval-keyword.ts` and `eval-metrics.ts` beside it, run like
  `pipeline-perf`: `pnpm test:semantic` sets `ALEPH_EVAL=1`, and without it
  the file skips. `@aleph/embeddings` is a dev dependency of the desktop
  app for now: as a dependency, electron-builder would put
  `onnxruntime-node` in today's installer. S2 makes it one, with the
  pruning the spike works out. It reads the corpus and the queries from the
  repo root (both gitignored) or from paths in the environment, downloads
  the models to `~/.cache/aleph-eval/` on its first run, and writes its
  report to `packages/desktop/eval-results/` (gitignored). The results go
  in this plan. The evaluation, its two modules, `pnpm test:semantic` and
  `@orama/orama` were removed on 2026-12-03, the model chosen and the
  one-file workspace it read gone (MD8, `docs/test-audit.md`); git keeps
  them for a later choice of model.

## The packaging spike

In a worktree, thrown away at the end, so `main` gets no code without a
caller; S2 lands the real thing with the findings recorded here.

- `onnxruntime-node` in the desktop app, unpacked from asar, with only the
  macOS binaries kept (the package unpacks to 287 MB across every platform,
  85 MB of it macOS). It ships macOS binaries for arm64 alone, and Aleph
  supports no Intel Macs (your word, 2026-09-30), so the macOS build is
  arm64 only.
- One model in `extraResources`.
- A utility process in the packaged app loads it and embeds a sentence; a
  probe reads the vector and the time.
- Reported: the app's size before and after, and anything
  electron-builder needed.

## Decide first

1. **Duplicates.** After the corpus's revision, 5% of its content blocks
   repeat another's text (ingredient rows, a note written on two days), and
   decisions sit in both the project and the meeting. Count any block with
   the same text as an answer as a hit. Recommended, as the roadmap says:
   the two blocks are the same answer, and a search that finds either has
   found it.
2. **Long notes** (asked before the correction above). The corpus is mostly headlines: a median of five words,
   87 blocks with a body, 46 over forty words. Truncation at a model's
   window and a long note diluting its one relevant sentence go untested.
   (a) Add 30 to 50 long notes to `evalspace.org` with the generator (pasted
   e-mails, meeting transcripts, clippings), and 6 to 8 queries aimed at one
   sentence inside them, written blind by an evaluator agent as the others
   were: one agent run. (b) Leave them out, and test long notes on your
   real notes later. Recommended: (a). Long notes are where the models
   differ most, and granite's 32k window against e5's 512 tokens only shows
   there.

After the evaluation, one choice comes back to you with the numbers:
granite-97m or granite-311m, if the larger one wins by enough to be worth
about 200 MB more in the installer.

## Left out

- Segmenting CJK and Thai for FTS5: the corpus has neither. Noted for S3,
  where the keyword half is built for real.
- Rerankers, and anything generative (the roadmap's constraint).
- The phone. Phase 2 starts with keyword search; the ONNX constraint keeps
  the door open.

## Files

- `packages/embeddings/` (new): `package.json`, `src/embedder.ts`,
  `src/models.ts`, `src/onnx-embedder.ts`, `src/index.ts`.
- `packages/desktop/electron/main/services/semantic-documents.ts` (new),
  with its test.
- `packages/desktop/electron/main/semantic/` (new): `semantic-eval.test.ts`,
  `eval-keyword.ts`, `eval-metrics.ts`.
- `packages/desktop/package.json`: `test:semantic`; `@aleph/embeddings` and
  `@orama/orama` as dev dependencies.
- `.gitignore`: `eval-results/`.
- This plan: Results and Decisions, once run.

## Results (2026-09-30)

Two runs on `evalspace.org`: 2,888 blocks, 2,429 after every rule; 37
queries with answers and one without. The reports are in
`packages/desktop/eval-results/` (gitignored): `…18-05-59` has every
candidate and granite-97m unquantized, `…18-15-15` the four candidates with
weighted fusion and the time per block. A rerun can move an MRR by about
0.01, since batches group texts differently. The groups are small (short
note 3 queries, exact term 4, cross-language 5, needs parent 6, long
content 8), so read them as direction.

### The models, searching by meaning, `full` documents

| Model | MRR | R@5 | R@10 | trap@5 | cross-language | needs parent | long content | short note | exact term |
|---|---|---|---|---|---|---|---|---|---|
| granite-311m | 0.596 | 67 | 75 | 27 | 0.71 | 0.51 | 0.66 | 0.06 | 1.00 |
| granite-97m | 0.477 | 61 | 70 | 32 | 0.44 | 0.46 | 0.48 | 0.01 | 0.83 |
| bekko-a8m | 0.459 | 61 | 67 | 41 | 0.55 | 0.27 | 0.71 | 0.48 | 0.88 |
| e5-small | 0.391 | 40 | 55 | 30 | 0.22 | 0.39 | 0.51 | 0.05 | 0.79 |

- granite-311m leads overall and across languages. Very short notes are
  its weak spot: the three short-note queries find their answer at ranks
  20, 41 and 11, where bekko finds them at 4, 5 and 1.
- bekko is weak where the answer needs its parent (0.27).
- Quantizing granite-97m to int8 costs 0.014 MRR (0.491 unquantized). On
  this Mac the int8 build also runs slower than the unquantized one.
- e5-small, the roadmap's first candidate, trails on every group but long
  content.

### What each costs, measured in the packaged app

In an Electron utility process, embedding the 2,429 blocks the index would
hold:

| | bekko-a8m | granite-311m |
|---|---|---|
| Model and tokenizer on disk | 161 MB | 338 MB |
| Compressed, as downloaded | 113 MB | 193 MB |
| Load | 0.5 s | 0.8 s |
| Per block | 1.5 ms | 14 ms |
| First index at 100,000 blocks | about 2.5 min | about 25 min |
| Memory after load, and at peak | 542 MB, 817 MB | 744 MB, 1.2 GB |

`onnxruntime-node` adds 85 MB on disk (25 MB compressed) once the Linux and
Windows binaries are pruned. The app today is 329 MB on disk and 144 MB
compressed, so about 575 MB and 280 MB with bekko, about 750 MB and 360 MB
with granite-311m. Later indexing is one block per edit, milliseconds.

### What one document is

MRR by variant, searching by meaning (and FTS5 with the fold):

| | text | path | fields | full | subtree |
|---|---|---|---|---|---|
| granite-311m | 0.468 | 0.562 | 0.507 | **0.596** | 0.478 |
| granite-97m | 0.400 | 0.460 | 0.435 | **0.477** | 0.373 |
| bekko-a8m | 0.408 | 0.439 | 0.446 | **0.459** | 0.419 |
| e5-small | 0.346 | 0.380 | 0.357 | **0.398** | 0.334 |
| FTS5 with the fold | 0.144 | 0.190 | 0.179 | **0.228** | 0.186 |

`full` wins everywhere: the block, its parent and grandparent, its tags and
field values. The parent's heading lifts the queries that need it from 0.08
to 0.40 with e5-small, and adding fields helps every model a little more.
`subtree` loses for every model, granite's long window included: a node
carrying its whole outline dilutes it. So one document per block, rows
included, and long content is found through its rows: the long-content
queries score 0.66 with granite-311m and 0.71 with bekko.

### The rules

With every rule on, granite-311m scores 0.596; with none, 0.565. No rule
drops an answer. Each rule alone moves the scores by 0.002 at most, so they
stay for the smaller index as much as for the scores. The bare-container
rule spares tagged blocks and blocks with fields (it first dropped people
and projects with two-word names).

### Keyword search

FTS5 scores 0.207, with the spelling fold 0.228. Orama scores 0.098, with
the fold 0.122. FTS5 is already in the index, and wins.

### Fused search

Every fused run scores below meaning alone, at every weight and depth
tried. granite-311m alone scores 0.596; fused with FTS5 at a quarter weight
on its top 20, 0.497; at full weight on its top 200, 0.344. The same holds
for every model. Meaning alone already finds the four exact-term queries at
rank 1 with granite-311m ("AA-00-ZZ", "autocarro 727"), and the keyword half
alone reaches 0.23. On this query set, the keyword list adds noise and
nothing else. That questions how the one box ranks, answered 2026-09-30 as
"keyword and meaning fused". The box can stay one; what goes into its
ranking is for S3 to settle, with queries of its own for what meaning
misses (codes, rare names, quoted phrases).

### The query with no answer

"receita de bacalhau com natas" has no answer, and its top cosine sits
above the top cosine of every answered query (granite-311m) or 89% of them
(bekko). A score threshold can't say "nothing matches".

### The packaging spike

In the worktree `s1-spike`, thrown away after. What it took:

- `@aleph/embeddings`, `onnxruntime-node` and `@huggingface/tokenizers` as
  dependencies of the desktop app; `@aleph/embeddings` in
  `externalizeDepsPlugin`'s exclude list, as the other workspace packages
  are (TypeScript source); a second main-process entry, `embed-worker`,
  for the utility process.
- `electron-builder.yml`: `onnxruntime-node` in `asarUnpack`; its
  `bin/napi-v6/linux` and `win32` folders excluded from `files`; the models
  in `extraResources`, read from `process.resourcesPath`.
- `utilityProcess.fork()` on the worker, with `parentPort` messages.
- `onnxruntime-node` is N-API, so `npmRebuild` leaves it alone. It ships
  macOS binaries for arm64 only, which the no-Intel decision covers.

## Decisions

1. **One document per block, the `full` variant, every rule on.** Settled
   by the numbers.
2. **FTS5 for keywords, with the spelling fold.** Orama is out.
3. **How the one box ranks**: open for S3, above.
4. **The model: granite-embedding-97m-multilingual-r2.** You first picked
   bekko-a8m over my recommendation, granite-311m. Starting S2, its
   provenance turned up a question: bekko is pruned from mmBERT-small,
   whose tokenizer is Gemma 2's, and granite-311m uses Gemma 3's. Both
   models are MIT or Apache, but no card says whether the Gemma terms, the
   ones that ruled out EmbeddingGemma, reach a vocabulary taken from Gemma.
   granite-97m's tokenizer is pruned from GPT-OSS's (Apache 2.0), so its
   whole chain is Apache. Asked again, you picked it the same day. It
   scores a little above bekko overall (0.477 against 0.459), below it on
   very short notes and across languages, and indexes about four times
   slower (5.8 ms a block). It leads by 30% on MRR,
   and most where semantic search earns its place: across languages (0.71
   against bekko's 0.55) and where the answer needs its parent (0.51
   against 0.27). Its costs against bekko: about 180 MB more on disk (80 MB
   more to download), a first index of about 25 minutes at 100,000 blocks
   in the background, and 1.2 GB at peak while it indexes. bekko is the
   pick if size and indexing time weigh more, and it finds very short notes
   far better (three queries).

   For S2: granite-97m's weak spots are very short notes (0.01 on the three
   short-note queries) and cross-language queries (0.44). Worth watching in
   real use, and a reason to keep the harness: a later model is one entry
   in `models.ts` and a rerun.
