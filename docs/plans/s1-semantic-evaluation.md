# S1 — Semantic search: the evaluation and the packaging spike

`docs/roadmap.md`, phase 1, S1: "The script and the query set; both models;
hybrid against semantic-only; FTS5 against Orama for keywords;
`onnxruntime-node` unpacked from asar in a packaged build. Decides the model
and the keyword engine." S1 also answers two of the roadmap's open notes,
what one document is and what to do about spelling and accents, since both
are measured the same way. Planned 2026-09-30.

**Status: planned.** The two questions under Decide first were answered
the same day, both as recommended.

## Answered (Miguel, 2026-09-30)

1. **Any copy of an answer counts as a hit.**
2. **Long notes go in first**: 30 to 50 in `showoff.org`, and 6 to 8 blind
   queries aimed inside them.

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

**The corpus** is `showoff.org`, loaded by the app's own loader into a fresh
index, so each block's text, ancestors, field values and FTS5 row are what
the app has. About 2,800 generated rows and the original content.

**The queries** are `showoff.queries.json`: 30 queries, 21 in Portuguese, 7
in English, 2 mixed; 12 cross a language, 6 need the parent's heading, 2 the
field values, and one has no answer. Scored as its notes say: recall@5,
recall@10 and MRR over the grade-2 blocks, grade 1 neutral; trap@5, the
share of queries with a trap ranked above the first answer; and for the
no-answer query, its top score against the distribution of top scores.

**Retrieval**, three ways: keyword only, meaning only, and hybrid, the two
lists merged by reciprocal rank fusion (k = 60).

**Keyword engines**, two: FTS5's `bm25()` as the index has it (`unicode61`,
accents folded), and Orama 3.1's BM25 over the same documents, its words
split by `Intl.Segmenter`. Orama earns its place only by beating FTS5 here,
since FTS5 is already in the index.

**What one document is**, four variants, each run through both halves:

- A: the block's heading and note.
- B: A, with the headings of its parent and grandparent. Anchors, calendar
  years and months are dropped from the path; a day keeps its date.
- C: A, with its field values (`director: Wim Wenders`).
- D: B and C together.

**What the index leaves out**, measured as rules, each reporting how many
blocks it drops and what it does to the scores: bare calendar days, the
anchors, kind containers (`Fields`, `Template`, `Options`), rows with no
letter in them, and short rows that only hold children ("Ingredientes").

**Spelling and accents.** FTS5 already folds accents, for documents and
queries alike. The keyword half runs with and without a pre- and
post-reform fold ("projecto" and "projeto", "factura" and "fatura", "acção"
and "ação", "óptimo" and "ótimo", about 40 pairs), applied to both sides.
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
- **The evaluation**, `electron/main/semantic/semantic-eval.test.ts`, run
  like `pipeline-perf`: `pnpm test:semantic` sets `ALEPH_EVAL=1`, and
  without it the file skips. It reads the corpus and the queries from the
  repo root (both gitignored) or from paths in the environment, downloads
  the models to `~/.cache/aleph-eval/` on its first run, and writes its
  report to `packages/desktop/eval-results/` (gitignored). The results go
  in this plan.

## The packaging spike

In a worktree, thrown away at the end, so `main` gets no code without a
caller; S2 lands the real thing with the findings recorded here.

- `onnxruntime-node` in the desktop app, unpacked from asar, with only the
  macOS arm64 and x64 binaries kept (the package unpacks to 301 MB across
  every platform).
- One model in `extraResources`.
- A utility process in the packaged app loads it and embeds a sentence; a
  probe reads the vector and the time.
- Reported: the installer's size before and after, for each architecture,
  and anything electron-builder needed.

## Decide first

1. **Duplicates.** After the corpus's revision, 5% of its content blocks
   repeat another's text (ingredient rows, a note written on two days), and
   decisions sit in both the project and the meeting. Count any block with
   the same text as an answer as a hit. Recommended, as the roadmap says:
   the two blocks are the same answer, and a search that finds either has
   found it.
2. **Long notes.** The corpus is mostly headlines: a median of five words,
   87 blocks with a body, 46 over forty words. Truncation at a model's
   window and a long note diluting its one relevant sentence go untested.
   (a) Add 30 to 50 long notes to `showoff.org` with the generator (pasted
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
- `packages/desktop/electron/main/semantic/semantic-eval.test.ts` (new).
- `packages/desktop/package.json`: `test:semantic`, and
  `@aleph/embeddings` as a dependency.
- `.gitignore`: `eval-results/`.
- This plan: Results and Decisions, once run.
