# Related blocks (RB)

<!-- register-lint: allow (the brief below is the author's text, quoted as written) -->

Your feature specification, filed 2026-10-16 ("include this on the Phase 1
roadmap"). The brief is kept below as written, its headings one level down,
under notes from the codebase that correct it where the code has moved on;
the brief itself asks that the code win for what exists. It names
`docs/features/related-blocks.md` as its home; stage plans live in
`docs/plans/`, so it is here. The roadmap's entry is
[RB — Related blocks](../roadmap.md#rb--related-blocks), with the questions
to answer before code.

## Notes from the codebase (Claude, 2026-10-16)

Read against the code on main the day the brief was filed. They fill the
brief's Discovery Notes (at its end) and list where the brief and the code
disagree, as its §0 asks.

1. **The spec already has search by meaning.** The brief's §0 reads Draft
   16 (pgvector, post-MVP); Draft 19 (2026-09-29) describes the local model
   in §13.6, and S1 to S4 shipped between 2026-09-30 and 2026-10-04
   (roadmap, S). §14's correction of the spec is done. Its section numbers
   ("Referenced by" as §11.14, a new §11.15) predate Draft 19's; Related
   takes the next free number when it is built.
2. **The model and the store.** `packages/embeddings` runs
   granite-embedding-97m-multilingual-r2 (int8 ONNX, 384 dimensions, no
   prefixes) in a worker per workspace (`electron/main/semantic/worker.ts`,
   a utility process). Vectors are f32 BLOBs, 1.5 KB a block, in
   `vectors.db` beside `index.db` (`semantic/vector-store.ts`), a file no
   rebuild touches, stamped with the model, the dimensions and a format; a
   mismatch empties it. The worker holds them in an in-memory `VectorIndex`
   searched by brute force (`index.search(vector, limit)`), which Cmd+F's
   meaning half and search nodes' Meaning criterion use. Related's query is
   that search, from a block's own vector.
3. **The stored vector is already a context vector.** A block's document
   (`services/semantic-documents.ts`, `documentText(doc, 'full')`, S1's
   pick) is its parent and grandparent headings, then its heading, its note,
   its tags (`#name`) and its fields (`key: values`). Anchors, calendar
   years and months are left out of the path, and a day reads as its name.
   So the brief's `v_ctx` (§6.2) exists, with the two ancestors
   `breadcrumbAncestors: 2` asks for, and its open question 3 is answered:
   tags are in the text. There is no own-text vector, the `v_content` of
   §3. §6.3 aggregates own-text vectors so a parent's text isn't counted
   again through its children's breadcrumbs; the stored vectors would count
   it. A decision for before code (roadmap, Decide first).
4. **Invalidation exists, by text hash.** Each pass (`semantic/indexer.ts`,
   `runPass`) builds every document, embeds the ones whose hash changed,
   and drops the vectors of blocks gone or left out: a parent's rename
   changes its children's documents, and the hash catches it with no
   bookkeeping. That covers the leaf side of §6.2 and §6.4 (the
   `related_dirty` queue, the ancestor fan-out and its cap). A subtree
   vector needs no model call, so it can be computed at query time from the
   stored vectors (three levels of per-level means), with no table at all.
5. **Where derived data lives.** §5's `related_vectors`, in the index with
   `ON DELETE CASCADE`, would be emptied by every rebuild of the index (a
   new build, an edit outside Aleph), which is why S2 put the vectors in
   `vectors.db`. Anything Related stores goes there, or nowhere (computed
   per query). Either way, no migration of the index.
6. **The index already leaves blocks out.** Each document carries the
   rules that exclude it (`excludedBy`, S1's: bare calendar days, container
   headings, junk rows), and an excluded block has no vector. Related's
   candidates and subtree levels inherit that, which covers part of §7's
   step 3 and of §13.
7. **No Rust.** The Tauri backend went with the Electron port
   (2026-09-24). §8's `src-tauri/src/related/` is the main process and the
   worker, in TypeScript. Its `src/services/related/` files hold logic, so
   they go to `electron/main/services/` too: rule §2 keeps business logic
   out of the renderer, whose `src/services/` holds the data service and the
   undo history.
8. **The panel.** "Referenced by" is the References section on a hoisted
   page. Its entries render through `OutlineItem`, with the compact path
   above the row (`EntryPath`, design-system D93), as rule §10 and
   "everything is a node" want; Related's results are the same entries,
   which gives §9.2's preview and breadcrumb. The anchor the brief calls
   `Days` is the Calendar.

## Your answers (2026-10-16)

The roadmap's Decide first, answered the day the brief was filed. They
settle the brief where it left a choice, and override it where they differ.

- **Link** (§9.3, §15.1) copies the related block's link to the
  clipboard. Related writes nothing, and nothing reaches the file until the
  link is pasted.
- **Dismissals** (§15.2): none in v1.
- **Siblings** (§15.4): every sibling is left out, the brief's default,
  chosen knowing that the Library's nodes are all siblings of each other,
  as are a day's rows, so none of them suggests another. *The Library's
  part reversed on 2026-11-21, below.*
- **Days** (§15.5): no Related on a day's heading. Rows inside a day get it.
- **Tags in the text** (§15.3): already there, in S1's document (note 3).
- **A parent's vector** (§6.3): its own stored vector plus a decayed mean
  per level of its descendants' stored vectors, three levels, with no
  model call. Each stored vector carries its parent's heading, so a
  parent's heading weighs a little more; RB1's evaluation judges it.
- **Where it lives** (§5): computed per query from the stored vectors, with
  no table and no dirty queue. It is kept in `vectors.db` only if RB1's
  measurement misses the 100 ms target at 50,000 blocks.

---

## The brief: Related Blocks — Feature Specification

> Target: `docs/features/related-blocks.md` in the Aleph monorepo. Audience: Claude Code. Read `CLAUDE.md` and `docs/spec.md` first. Status: Draft 1. Applies to the private (local) graph only.

---

### 0. Read This First

**`docs/spec.md` (Draft 16) is outdated.** It lists semantic search as post-MVP and describes it as pgvector-based. In reality, a **local embeddings model already powers search by meaning** in the desktop app. Before writing any code:

1. Locate the existing embeddings pipeline (model loading, vector storage, text preprocessing, update triggers, similarity search).
2. Record what you find in a short "Discovery notes" section at the end of this file (model name, vector dimension, storage table/format, where text is preprocessed, how/when vectors are updated).
3. **Where this spec and the code disagree, the code wins for existing behaviour.** Flag the disagreement in your PR description. Do not silently reconcile.

This feature must **reuse** the existing embeddings model and pipeline. It must not introduce a second model, a second inference path, or a parallel vector store for block content.

---

### 1. Summary

Add a **Related** section to the block context UI. For any open or hoisted block, it shows other blocks in the private graph that are semantically similar but **not already structurally or explicitly connected** to it. It is a discovery surface for unlinked connections.

Two ideas make it work well in an outliner:

1. **Subtree-aware vectors.** Parent blocks are often just titles; their meaning lives in their descendants. A block's ranking vector therefore incorporates descendants to a bounded depth.
2. **Context-aware leaf vectors.** Leaf blocks are often short and ambiguous. A leaf's ranking vector is computed from its text prefixed with a short ancestor breadcrumb.

A lexical signal (tf-idf cosine) is a **gated Phase 2**, built only if evaluation shows embeddings miss exact-term matches (see section 12).

#### 1.1 Goals

- Show up to N related blocks for the current block, ranked by similarity.
- Work for both leaf blocks and parent blocks (via subtree aggregation).
- Be fully local, offline, deterministic given the same index state, and rebuildable from the org file.
- Be suggestion-only: never mutate the org file except through an explicit user action.

#### 1.2 Non-Goals (v1)

- Persisted dismissals ("hide this suggestion"). See open questions.
- Related for published/remote blocks or cross-workspace results.
- Visual graph integration.
- Cross-encoder re-ranking or any additional model.
- Approximate nearest neighbour indexing (only if measurement demands it).
- Explaining matches (shared terms) — arrives with Phase 2 if built.

---

### 2. Architectural Constraints (from CLAUDE.md)

This feature must conform to every rule in `CLAUDE.md`. The ones that bite here:

| Rule | Consequence for this feature |
| --- | --- |
| Org file is the source of truth | Embeddings and related-vectors are **derived**. Never written to the org file. Deleting SQLite must be recoverable by rebuild. |
| Components never touch data directly | `RelatedPanel` renders only; calls `useRelatedBlocks`; hook calls the local service. |
| One responsibility per file | Query logic, vector aggregation, indexing queue, hook, component are separate files. |
| Shared types first | Define all types in `packages/shared/` **before** implementation. |
| Rendering decoupled from querying | Related is a **query** (`RelatedQuery`) with a **renderer**. The query layer knows nothing about display. |
| Migrations forward-only | Any schema change to the SQLite index is a new migration file. |
| No hardcoded environment values | Tunables are named constants in one central config module in `packages/shared/` (the local layer has no env vars by design). |
| No orphaned code | If an earlier prototype of related/similar blocks exists, remove it or reuse it; do not leave it dead. |

---

### 3. Terminology

- **Content vector** (`v_content`): embedding of a block's own text only. This is the **existing** vector from the search-by-meaning pipeline. Reuse it; do not recompute.
- **Context vector** (`v_ctx`): embedding of a leaf block's text prefixed with a short ancestor breadcrumb.
- **Subtree vector** (`v_subtree`): a unit vector aggregating a parent block's own content vector and its descendants' content vectors, with depth decay.
- **Rank vector** (`v_rank`): the vector used for Related ranking. `v_ctx` for leaves, `v_subtree` for blocks with children.
- **Placement**: a block's position in the tree (see `placements` table in `docs/spec.md` §18.2).
- **Structural relatives** of block B: its ancestors, descendants, and (configurable) siblings.

All vectors are L2-normalised so cosine similarity equals dot product.

---

### 4. Shared Types (define first, in `packages/shared/src/related/`)

```ts
// types.ts
export type RankVectorKind = 'ctx' | 'subtree';

export interface RelatedQuery {
  blockId: string;          // block to find relatives for
  limit: number;            // max results (default from config)
  excludeSiblings: boolean; // default from config
}

export interface RelatedResult {
  blockId: string;
  score: number;            // blended score in [0,1]; internal, not shown raw in UI
  contentPreview: string;   // truncated plain text (links rendered as their label)
  locationPath: PathSegment[]; // breadcrumb of the primary placement
  matchKind: RankVectorKind;   // how the candidate was represented
}

export interface PathSegment {
  blockId: string;
  label: string;
}

export interface RelatedIndexStatus {
  pendingBlocks: number;    // dirty queue length
  modelId: string;
  ready: boolean;
}
```

```ts
// config.ts — central tunables. No magic numbers elsewhere.
export const RELATED_CONFIG = {
  limit: 10,
  candidateK: 50,               // top-K by cosine before filtering/collapsing
  subtreeMaxDepth: 3,           // descendant levels included in v_subtree
  subtreeDecay: 0.5,            // gamma, per level
  breadcrumbAncestors: 2,       // nearest N ancestors prefixed to leaf text
  breadcrumbMaxChars: 200,      // truncation of the breadcrumb prefix
  minCandidateChars: 12,        // blocks shorter than this are not candidates
  minScore: 0.0,                // tune after evaluation; do not guess a value
  excludeSiblings: true,
  maxDirtyFanOutPerEdit: 500,   // cap on descendants re-embedded for one ancestor edit
  indexDebounceMs: 800,
} as const;
```

The values above are **starting points, not validated**. Tuning is part of Phase 1 evaluation (section 12).

---

### 5. Data Model (SQLite, derived)

Add one table via a **new forward-only migration**. Do not edit existing migrations.

```sql
CREATE TABLE related_vectors (
  block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('ctx', 'subtree')),
  vector      BLOB NOT NULL,       -- f32 little-endian, L2-normalised, dimension = model dim
  input_hash  TEXT NOT NULL,       -- hash of composed input (see section 6.3)
  model_id    TEXT NOT NULL,       -- embeddings model identifier
  params_hash TEXT NOT NULL,       -- hash of the RELATED_CONFIG fields that affect the vector
  updated_at  INTEGER NOT NULL     -- Unix ms
);

CREATE TABLE related_dirty (
  block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  marked_at   INTEGER NOT NULL
);
```

Notes:

- One row per block. A block is either a leaf (`ctx`) or a parent (`subtree`); `kind` records which. When a leaf gains a child or a parent loses its last child, the row is marked dirty and recomputed with the other kind.
- `related_vectors` is derived and disposable. If `model_id` or `params_hash` differ from current values, treat every row as stale and rebuild in the background.
- Reuse the existing content-vector storage for `v_content`. Do not duplicate it. If it is not accessible through a clean interface, add an interface in the service layer rather than reaching into its table from new code.

---

### 6. Vector Computation

#### 6.1 Text preprocessing (shared by ctx and breadcrumb)

Reuse the existing preprocessing used for content vectors. In addition, for any text fed to the model by this feature:

- Strip the `:PROPERTIES:` drawer and org tags.
- Replace `[[id:uuid][label]]` links with `label`.
- Collapse whitespace.
- Empty result → block has no vector and is skipped everywhere in this feature.

#### 6.2 Leaf blocks: `v_ctx`

Input text:

```
{ancestor_n_text} › … › {ancestor_1_text} › {block_text}
```

- Use the nearest `breadcrumbAncestors` ancestors, **excluding** structural blocks (`Root`, `Library`, `Days`) and Day-node date headings.
- Truncate the breadcrumb prefix to `breadcrumbMaxChars` (truncate from the far end, keep the nearest ancestors).
- Embed the composed string with the existing model. Normalise.

**Cost to be aware of:** the breadcrumb couples a leaf's vector to its ancestors' text. Editing an ancestor dirties its descendants within `breadcrumbAncestors` levels. Mitigations: `input_hash` check skips re-embedding when the composed text is unchanged, work is queued at low priority, and a single edit never dirties more than `maxDirtyFanOutPerEdit` blocks (the remainder is enqueued in subsequent batches, not dropped). If measurement shows this fan-out is a problem, the fallback is a blended vector `normalize(v_content + β·v_content(parent))` that needs no re-embedding. Do not implement the fallback unless evaluation requires it.

#### 6.3 Parent blocks: `v_subtree`

```
v_subtree(b) = normalize( v_content(b) + Σ_{d=1..D} γ^d · mean( v_content(c) for c in level_d(b) ) )
```

- `D = subtreeMaxDepth`, `γ = subtreeDecay`.
- `level_d(b)` = descendants of `b` at exactly depth `d`, **excluding** trashed blocks and blocks with no vector.
- Per-level **mean** (not sum) so the number of children does not dominate. Known limitation: very large subtrees drift toward their centroid and become generic. Accept for v1; check during evaluation.
- Aggregate **content vectors**, not ctx vectors, to avoid double-counting parent text via breadcrumbs.
- Computed purely from stored vectors. **No model call**, so it is cheap and safe to recompute.
- Traversal: breadth-first over placements, with a visited set keyed by `block_id`. Required even though embed cycles are prevented elsewhere, because one block can appear via multiple placements.
- **Embed children:** a child block whose sole content is an ID link is a live embed. Resolve it to the target block and use the target's content vector at that level; descend into the target's children only within the remaining depth budget. *Confirm against how the current index represents embeds; adjust if it differs.*
- **Children belong to the block, not the placement.** The subtree vector is identical wherever the block appears. Traverse from the block's canonical placement (under `Library` if promoted).

#### 6.4 Invalidation

Mark blocks dirty (insert into `related_dirty`) on these events, all emitted from the existing org-file → index sync path, never from components:

| Event | Dirty set |
| --- | --- |
| Block content changed | the block; its ancestors within `max(subtreeMaxDepth, 0)` levels; its descendants within `breadcrumbAncestors` levels (their breadcrumb changed) |
| Block created / moved / indented / outdented | the block, old and new ancestor chains (within depth), the block's descendants within `breadcrumbAncestors` |
| Block trashed / restored / permanently deleted | ancestors within depth |
| Child added/removed (leaf ↔ parent transition) | the block (kind flips) |
| `model_id` or `params_hash` change | everything (background rebuild) |

Processing:

- Debounce by `indexDebounceMs`; process on commit points (block blur, after Enter/Tab as the editor already commits), **never mid-keystroke**. This must not touch the editor's write path or trigger re-renders of the focused block.
- Idempotent and retriable. A crash mid-batch leaves rows dirty and the next run completes them.
- Process in dependency order: ensure `v_content` exists (existing pipeline) → compute `v_ctx` for leaves → compute `v_subtree` for parents, deepest first.
- Rebuild from scratch on first run after migration and whenever the SQLite index is rebuilt from the org file.

---

### 7. Query Semantics

`getRelated(query: RelatedQuery): RelatedResult[]`

1. Load `v_rank` for `query.blockId`. If none (empty block, still pending), return `[]`.
2. Compute cosine (dot product) against all `related_vectors` rows. Brute force in the Rust backend; no ANN in v1. Take the top `candidateK`.
3. **Exclude**:
   - the block itself
   - its ancestors and descendants (any depth)
   - its siblings if `excludeSiblings`
   - blocks it links to, and blocks that link to / embed it (existing backlinks), and clones of it (same block, other placements)
   - trashed blocks
   - structural blocks (`Root`, `Library`, `Days`) and Day-node heading blocks themselves (blocks *inside* a Day are fine)
   - candidates with fewer than `minCandidateChars` characters of own text
4. **Collapse** by `block_id`: multiple placements of one block yield one result, using its primary placement for `locationPath`.
5. **Collapse ancestor/descendant pairs** among the results: if one result is an ancestor of another, keep the higher-scoring one.
6. Drop results below `minScore`, sort descending, truncate to `limit`.

Why step 3 matters: a block's ancestors always contain it in their subtree vector, so they would otherwise dominate. Related exists to surface **unlinked** connections; already-visible relationships are noise.

#### 7.1 Hoisted views

When a block is hoisted, Related is computed for the hoisted block using the same rule (its `v_subtree` if it has children). No separate "view-level" computation in v1.

---

### 8. Layering and Files

Follow the repository's separation. Suggested structure (adapt names to existing conventions):

```
packages/shared/src/related/
  types.ts
  config.ts
packages/desktop/src/services/related/
  relatedService.ts        // getRelated(); calls IPC; no UI knowledge
  relatedIndexer.ts        // dirty queue processing, ordering, debounce
  vectorAggregation.ts     // pure functions: v_subtree math, normalisation
  breadcrumb.ts            // pure function: compose ctx input text
  relatedFilters.ts        // pure functions: exclusions, collapsing
packages/desktop/src/hooks/
  useRelatedBlocks.ts      // bridge: blockId -> results, loading, status
packages/desktop/src/components/
  RelatedPanel.tsx         // render only
src-tauri/src/related/     // Rust: vector scan, BLOB (de)serialisation, dirty queue SQL
```

Rules:

- Pure functions (`vectorAggregation`, `breadcrumb`, `relatedFilters`) take plain data and return plain data. They are the unit-test surface.
- Rust handles the hot loop (dot products over BLOBs) and SQL. TypeScript handles orchestration and composition. If the embeddings model is invoked from TypeScript today, keep calling it from there via the existing abstraction.
- The AI-provider abstraction rule (#8) applies to remote providers. The local embeddings model is accessed through whatever interface the search-by-meaning feature already uses; do not bypass it.

---

### 9. UI

#### 9.1 Placement

A collapsible **"Related"** section directly **below "Referenced by"** (spec §11.14) on any open or hoisted block. Same visual language as Backlinks.

- Hidden entirely when there are no results (same as Backlinks).
- Expanded/collapsed state persists per session (not per block).
- Never renders a spinner that blocks the block; if the index is still building, show a muted "Indexing…" line.

#### 9.2 Each result shows

- Truncated content preview (links rendered as labels).
- Location breadcrumb (`locationPath`), truncated in the middle if long.
- **No raw similarity score.** Order conveys ranking.

#### 9.3 Interactions

- **Click** → navigate to the block (hoist, same as backlink navigation).
- **"Link" action** (explicit, per result) → creates an explicit `[[id:uuid][label]]` link to the related block. **Default behaviour pending decision (see open questions):** append a new last child under the current block containing only that link. This goes through the normal block-creation path, so it enters undo history and is written to the org file by the standard write path. Related itself never writes.

#### 9.4 Accessibility

Section is keyboard reachable; each result is a focusable element; the Link action has a label.

---

### 10. Performance and Resource Targets

These are **targets to verify**, not guarantees.

- Query latency (p95) for a graph of \~50,000 blocks: under 100 ms from hook call to results. Measure on the developer's actual workspace and on a synthetic 50k/100k-block workspace.
- Vector storage: `dimension × 4 bytes` per block. Report the actual number from the existing model's dimension in the PR.
- Indexing must not cause dropped frames or typing latency. Run it off the UI thread and low priority.
- Brute-force scan is the v1 approach. Introduce an ANN structure **only** if measurement shows the target is missed, and say so in the PR.

---

### 11. Tests

Add to the critical-path test list in `CLAUDE.md`: **"Related index invalidation and ranking."**

Unit (pure functions):

- `v_subtree`: correct decay, per-level mean, normalisation, depth cap, empty levels, trashed/no-vector children skipped.
- Visited set: one block reachable via two placements is counted once; no infinite loop on cyclic structure.
- Embed child resolution within the remaining depth budget.
- `breadcrumb`: nearest-ancestor selection, structural blocks excluded, truncation from the far end, link-to-label replacement.
- Filters: each exclusion rule independently; sibling toggle; ancestor/descendant pair collapse keeps the higher score; clone collapse by `block_id`.

Integration:

- Edit a leaf → its ancestors within depth are dirtied and recomputed; ancestors beyond depth are not.
- Edit an ancestor → descendants within `breadcrumbAncestors` are dirtied; unchanged composed text skips re-embedding (assert no model call).
- Leaf gains a child → `kind` flips to `subtree`; last child removed → flips back.
- Delete SQLite → rebuild from org file → identical `related_vectors` (within float tolerance) and identical results.
- Change `model_id` or `params_hash` → full background rebuild; queries during rebuild return partial or empty results without error.
- Crash mid-batch (simulate) → dirty rows survive; next run completes.
- Fan-out cap: editing a parent with >`maxDirtyFanOutPerEdit` descendants enqueues the remainder rather than dropping it.
- Editing a block while indexing runs never alters the focused block's DOM or cursor.

---

### 12. Evaluation and Phase Gating

#### Phase 1 — Embeddings-only Related (build this)

Everything in sections 4–11 except lexical scoring.

**Evaluation step (required before declaring Phase 1 done).** Add a dev-only script (not shipped in the app bundle, not leaving dead code) that:

1. Samples \~30 blocks from a real workspace, stratified: \~10 leaves, \~10 parents, \~10 containing a rare term (name, identifier, unusual word).
2. Prints the top 10 related blocks for each, with scores, and which kind (`ctx`/`subtree`) each candidate used.
3. Allows tuning `subtreeDecay`, `subtreeMaxDepth`, `breadcrumbAncestors`, `minScore` and re-running.
4. Computes, **inside the script only** (in-memory tf-idf over the sampled workspace; no production table, no migration), two lexical rankings for the same sampled blocks and prints them as separate columns next to the dense ranking: **tf-idf cosine** and **weighted Jaccard**. This lets the developer judge both whether Phase 2 is needed and, if so, which similarity function to use. The same subtree aggregation and exclusion rules apply to all three rankings so the comparison is fair.

The developer judges results by reading them. Report observations in the PR: where results were good, specifically **whether blocks built around a rare term failed to surface other blocks containing that term**, and, if so, whether tf-idf cosine or weighted Jaccard recovered them better.

#### Phase 2 — Lexical signal (build ONLY if the evaluation shows the miss above)

If and only if embeddings demonstrably miss exact-term matches, add a lexical term based on **cosine similarity over L2-normalised tf-idf vectors**:

```
score = α · cos_dense(v_a, v_b) + (1 − α) · cos_sparse(t_a, t_b)
tf-idf weight:  w_t = (1 + ln tf_t) · idf_t        (sublinear tf)
idf_t = ln((N + 1) / (df_t + 1)) + 1
```

**Why cosine, not Jaccard (decision rationale, keep in the PR description):**

- Subtree aggregation makes parents much larger than leaves. Weighted Jaccard, `Σ min / Σ max`, penalises that size mismatch heavily, so a short leaf matching the core of a large parent scores low. Cosine is far more tolerant of it, which is the behaviour Related needs.
- Aggregation interacts cleanly with cosine: sum the decayed term maps, L2-normalise, and the decay affects direction only. Jaccard is magnitude-sensitive, so aggregation would change scores directly.
- A cosine on the sparse side is on a comparable scale to the dense cosine, which makes the α blend easier to tune than mixing a cosine with a Jaccard.
- The sparse side becomes an inverted index plus dot products, the same computational shape as the dense scan.

Weighted Jaccard, `wjaccard(a, b) = Σ_t min(a_t, b_t) / Σ_t max(a_t, b_t)`, is **not** the default. It is computed as a comparison column in the evaluation script (section 12) only. Switch to it only if evaluation shows it clearly outperforms cosine on the sampled blocks. Whether it does on this graph is unmeasured.

Implementation:

- Tokenisation: lowercase, Unicode NFKD with diacritics folded, split on non-letter/digit. Must work for Portuguese and English. Stopword handling: rely on idf; add an explicit list only if evaluation shows need.
- `df_t` and `N` are computed over blocks and maintained incrementally via a derived `block_terms` table. Idf shifts globally as the corpus changes; define a recompute policy (e.g. recompute weights lazily when `N` has changed by more than a set fraction since the last full pass) and record it in discovery notes.
- Subtree term vector = own terms + Σ γ^d · level-d term maps (per-level mean, as in section 6.3), then L2-normalised. Same depth/decay config.
- Candidate set remains dense-cosine top-K; the sparse cosine re-ranks within it (plus, optionally, a small sparse-only candidate injection for rare-term queries — decide from evaluation).
- Start `α = 0.7`; tune on the same evaluation script.
- New derived table via a new migration; same dirty/invalidation machinery.

If the evaluation does not show the miss, **do not build Phase 2.** Record the result in the PR so the decision is documented.

---

### 13. Edge Cases

- **Empty or whitespace-only block:** no vector, never a candidate, no Related panel content.
- **Block just edited, vector pending:** panel shows the last known result or the indexing line; never errors.
- **Block with only a link as content (embed):** its rank vector is the target's; Related is computed for the target. Do not list the embed's own target as a result.
- **Very large subtrees:** depth cap and per-level mean bound the cost. Log (debug level) when a traversal touches more than a configured node count, for evaluation.
- **Promoted/Library blocks:** keyed by `block_id`; clones collapse to one result.
- **Trash:** trashed blocks excluded from candidates and from subtree aggregation; restoring dirties the ancestors.
- **Model change:** old vectors are never mixed with new ones; compare `model_id` on read.
- **Multilingual content:** handled by the model. Do not language-detect or branch on language.

---

### 14. Spec and CLAUDE.md Updates (part of the work)

- Add a **Section 11.15 "Related Blocks"** to `docs/spec.md` summarising this feature and linking here.
- Correct the outdated semantic-search statements in `docs/spec.md` (§6.5 "Post-MVP: semantic vector matching", §16 Tier 3, §19 table) to reflect that local-embeddings semantic search exists. Describe what you found in discovery; do not guess.
- Add "Related index invalidation and ranking" to the **Critical Paths That Must Have Tests** list in `CLAUDE.md` and in the canonical copy inside `docs/spec.md`.

---

### 15. Open Questions (stop and ask before deciding)

1. **"Link" action target:** append as a last child of the current block (default above), insert at the cursor, or copy to clipboard? Choose before building 9.3.
2. **Dismissals:** v1 has none. If wanted, they are user state and cannot live only in derived SQLite. Would need an org representation (e.g. a property). Out of scope until decided.
3. **Supertags in text:** should tag names be added to the text fed to the model? Not in v1 unless discovery shows the existing pipeline already does it.
4. **Siblings:** excluded by default. Confirm this matches how siblings are visually adjacent in the outliner.
5. **Panel for Day nodes:** whether Related should appear on Day nodes at all (their vectors are aggregates of arbitrary captured content). Default: do not render Related on Day heading blocks.

If any of these affects an architectural decision, stop and ask rather than choosing arbitrarily (per `CLAUDE.md`).

---

### 16. Implementation Order

1. Discovery notes (section 0). Report findings before proceeding.
2. Shared types and config (section 4).
3. New migration for `related_vectors` and `related_dirty` (section 5).
4. Pure functions + unit tests: `vectorAggregation`, `breadcrumb`, `relatedFilters`.
5. Rust vector scan and SQL; indexer with dirty queue and invalidation hooks into the existing org → index sync.
6. `relatedService`, `useRelatedBlocks`, `RelatedPanel`.
7. Integration tests (section 11).
8. Evaluation script and PR write-up (section 12). Decide on Phase 2 from evidence.
9. Spec and CLAUDE.md updates (section 14).

---

### Discovery Notes

*(Claude Code: fill in during step 1.)* Filled 2026-10-16 from the notes at the top of this file.

- Embeddings model and identifier: granite-embedding-97m-multilingual-r2, int8 ONNX, in `packages/embeddings` (note 2).
- Vector dimension and storage format/table: 384 dimensions, f32 BLOBs, the `vectors` table of `vectors.db` beside the index, outside every rebuild (notes 2, 5).
- Text preprocessing location: `electron/main/services/semantic-documents.ts`, `listSemanticDocuments` and `documentText(doc, 'full')`: parent and grandparent, heading, note, tags, fields (note 3).
- Update triggers and where they hook into org → index sync: passes of `electron/main/semantic/indexer.ts` (`runPass`), keyed by each document's text hash (note 4).
- Existing similarity search code that can be reused: the worker's `VectorIndex.search` (`semantic/vector-store.ts`, `semantic/worker.ts`) (note 2).
- Deviations between `docs/spec.md` and the code: none for search by meaning, which Draft 19 describes in §13.6; the brief's §0 read Draft 16 (note 1).

## RB1, as built (2026-10-19, autopilot)

- **Types and tunables**: `RELATED_CONFIG` and `RelatedBlocks` in
  `@aleph/shared` (`types/related.ts`); the entries are `ReferenceEntry`s,
  so the section is a References group. No table, no dirty queue, no
  migration (your answers): the page's vector is computed per query.
- **The rank vector**: `rankVector` (`semantic/related-vector.ts`), the
  page's stored vector plus, per level of its rows, three levels, the mean
  of theirs at `0.5^d`, normalised; the worker answers a `related` request
  with its brute-force search from it (`VectorIndex.get`, `search`).
- **The service**: `services/related.ts`, `getRelated`: the levels
  (`subtreeLevels`: by placement, each block once, an embed standing for
  its target), what the page is tied to (`tiedTo`: itself, ancestors,
  descendants, every sibling, links from it or its rows, links to it, a
  field's value either way), what is never a suggestion (`suggestible`:
  anchors, the calendar's headings, a row that is only a link or only a
  file, fewer than 12 characters), the nearest `candidateK` left, a
  result inside another folded into the nearer, ten kept, each at its home
  placement with its path. No Related on a day's heading. The read reaches
  past the page's own rows, which are often the nearest.
- **The section**: `RelatedSection` under References on a hoisted page,
  one References group, "Related", open by default and kept for the
  session; entries through `ListedBlockEntry` with an action, **Link**,
  which copies `aleph://id/…` (a paste makes it a link) and says so in a
  toast (D103). "Indexing…" in a muted line while the index builds and
  nothing is listed. `RANK.related` for the visible-rows model.
  Unlinked mentions' "Link this" became the same action.
- **The evaluation**: `pnpm related-eval --workspace <app-data workspace>`
  (`scripts/related-eval.ts`), on copies of the index and the vectors;
  `--sample`, `--decay`, `--depth`, `--min-score`, `--min-query-chars`,
  `--seed`, `--summary` (a line a page: its query characters and its
  scores) and `--only <words>` (the pages whose text holds them, in place
  of the sample).
- **First run** (the autopilot, a sample of 6 on your workspace's index, for
  the script's sake; the reading is yours): the dense scores sit between
  0.80 and 0.94, so a `minScore` of 0 lists ten whatever they are, and a
  floor near the top of that range may be worth trying. On a sprint retro,
  a block built around rare words, tf-idf cosine ranked "O que correu mal"
  and "Retrospectiva do sprint 14" first, and the dense column had neither:
  the miss RB2 waits for, to confirm on the full sample. Weighted Jaccard
  ranked the same three, at lower scores. Pasted images crowded a leaf's
  dense column until rows that are only a file were left out.
- **Tests**: `related-vector.test.ts` (the decay, the mean, an empty level,
  normalising); `related.test.ts` (the levels and the embed, every
  exclusion, the Trash, the fold, the paths, no index);
  `e2e/related-blocks.spec.ts` (the real model: a baked sea bream listed
  first on a page of fish recipes, its rows, sibling and backlink left out,
  Link copying the link and writing nothing); screenshots in both themes.

## RB1b, fewer and stronger (2026-11-16)

Your answers of 2026-11-13, and of 2026-11-15 from your Inbox: "the
'Related' section keeps showing totally unrelated rows… we're force-showing
the top 10 results even for very short rows… Aleph should be free to
display no 'Related' section at all if no results are absolutely
meaningful."

### What changed

- **A row inside a tagged item is listed as the item** (`nearestTagged`),
  once however many of its rows matched, with its best row's score. The
  climb happens before the exclusions, so an item the page is already tied
  to stays out whichever of its rows matched, and a Status line or an
  answer that matched reads as the item it belongs to. A row with no
  tagged parent stays itself.
- **At most five**: `limit` 10 → 5.
- **A page of a few words asks for nothing**: `minQueryChars` 48, counted
  over the page's own text and its rows' (`enoughQueryText`, the levels
  the rank vector takes). Taken from your Inbox entry of 2026-11-15, the
  second of its two ways ("we only consider the similarity of large enough
  blocks"); the first, a short title rare enough to earn its match, is
  RB2's lexical signal (`docs/roadmap.md`, RB2).
- **The floor stays off** (`minScore` 0): the measurement below found no
  fixed value that keeps true matches and drops the junk. It waits for
  your choice, under the item. *Since set at 0.88, below.*

### Your answers, later on 2026-11-16

- **The floor at 0.88**, of three ways: 0.88, quieter and losing some true
  lists (the D&D world ideas at 0.861, a 1:1's earlier 1:1s at 0.878);
  0.88 with shared rare words as a second way in (RB2 now); or no floor.
  About 3 pages in 10 now show no Related. RB2 stays the way to bring the
  quieter true lists back if you miss them: on four pages, word overlap
  confirmed the sidebar's true match (tf-idf 0.59) and not the D&D list's
  (0.22, as low as the junk pages' best, 0.19 to 0.25).
- **What Unlinked mentions lists stays out**, from your Inbox: "matches
  that are only exact matches of the page's title make no sense, since
  that is already covered by 'Unlinked mentions'". A block holding the
  page's name scores near it for the name alone, and the page shows it.
  The test is the list's own rule, asked of the rows Related would list
  (`unlinkedAmong`, `services/placements.ts`, which `mentionsUnlinked`
  asks too).
- **An item whose row the page lists stays out**: a tagged item one of
  whose own rows (no tagged block between) is under Mentioned in, Appears
  as or Unlinked mentions. Related would list the item for its row, and
  the page shows it through that row's path. What links to the page was
  left out since RB1; the item around it now goes too.

The check reads down from each item Related would list, its own rows,
never the page's mentions (`listedThrough`, `services/related.ts`), so it
costs what those items hold however often the page is named: on a
made-up workspace whose page is named 10,000 and 40,000 times, a Related
read takes 2 and 5 ms with the check, 2 and 4 ms without. Reading up
from every mention instead cost 22 and 95 ms. The e2e's fixture changed
with the floor: its page lists the fish dishes at 0.919, and leaves out
the row naming it (0.928, the nearest of all) and the far three (0.69 to
0.73).

### The measurement (evalspace, 5,914 blocks with vectors)

`pnpm related-eval --summary --sample 150 --seed 11`, every score the
dense ranking gives after the exclusions:

| | |
|---|---|
| Top score a page | min 0.820, p25 0.872, median 0.895, p75 0.919, max 0.960 |
| At a floor of 0.86 | 17% of pages show nothing |
| At 0.88 | 31% show nothing; 3.6 of a page's top 8 survive |
| At 0.90 | 55% show nothing |

**The short pages scored highest.** "4. Acabar com leite de coco e sumo de
lima" (42 characters) topped at 0.960, "3. Refrescar com o vinho" (24) at
0.931, each matching the numbered steps of other recipes. Of 150 pages, 23
held under 48 characters, and 11 of those would have cleared any floor up
to 0.88. All eleven were of that kind, so a floor alone could never have
silenced them. The gate does.

**A fixed floor can't tell a true match from chance.** The e2e's page of
fish recipes, ten blocks in all, lists a baked sea bream at 0.838, with the
noise at 0.69–0.73. In evalspace the best of 5,900 unrelated blocks reaches
0.85–0.88 for most pages, by chance alone. A floor of 0.88 drops that sea
bream, and drops evalspace lists that read as true: the D&D world ideas
(top 0.861), a 1:1's earlier 1:1s (0.878). A floor of 0.83 brings the junk
back.

**A floor relative to the page's background doesn't either.** Each page's
margin, its top score less the median of everything it could list:

| Page | Margin | Its list |
|---|---|---|
| "Comunicado aos condóminos" | 0.087 | junk |
| "hj nao fiz nada de jeito" | 0.099 | junk |
| The e2e's fish recipes | 0.113 | true |
| "Clube de Filósofos do Porto" | 0.128 | junk |
| "Por exemplo, ultrapassável…" (D&D) | 0.137 | true |
| "She was equally independent…" | 0.151 | junk (people) |
| "Pinned's and Recent's headings…" | 0.163 | true |
| "Alertas de manutenção…" | 0.180 | true |
| "Your answer, 2026-10-23: trim on leaving…" | 0.217 | true |

Junk spans 0.087–0.151 and true lists 0.113–0.217: a margin of 0.16 keeps
the clearly good and drops the junk, and drops the two quieter true lists
with it, the same loss as the fixed floor.

Three pages, before and after what shipped:

| Page | Before | After |
|---|---|---|
| "Pinned's and Recent's headings stay at the top…" (your example of 2026-10-28) | 10 rows, Status lines and answers among them | 5: "Fixed sidebar top" and "Pinned and Recent spacing" (the design-system entries about the same thing), then "things about design", "Hot take on dashboards" and "Disabled controls", the junk the floor would take |
| "4. Acabar com leite de coco e sumo de lima" (42 chars) | 10 rows, other recipes' steps | nothing |
| "Base de dados de clientes cheia de duplicados" (45 chars) | 10 rows, among them two people | nothing |

### Cost

No new cadence and nothing that grows with the workspace: the climb runs
over at most `candidateK` hits past what the page is tied to, each a walk
up a block's places, and the query gate reads a row or two and stops. A
page of a few words reads nothing at all.

### Tests

`related.test.ts` gains a tagged item with a Status line and an answer
under it: the item listed once however many of its rows matched, an item
tied to the page kept out through the climb, a page of a few words asking
nothing, and the floor's rule at a given value, ready for the one you
choose. The cases from RB1 run with the floor and the gate off (`LOOSE`),
so each rule is held on its own. `e2e/related-blocks.spec.ts` passes as
it stood: its page holds 72 characters.

## Siblings by the page's own places (2026-11-21)

Your answer of 2026-11-21: "Related counts a page's siblings by its own
places in the outline, leaving the Library's filing out of it, so a page
filed in the Library can suggest tagged items and named pages (Rafaela's
page can suggest a meeting on her subject that doesn't name her); rows
beside it in a day or a list stay left out."

Why it came up: since 2026-11-19 a field files the node it names when the
node has a row elsewhere (`docs/plans/exact-clones.md`, decision 7). A page
a field names then sat in the Library beside every tagged item, and its
Related left all of them out, with the rows inside them, which the climb
to the nearest tagged item lists as the item. Every tagged item was in the
same place already, filed beside every other.

### What changed

`tiedTo` (`services/related.ts`) reads a page's siblings from its places
under any parent but the Library. A page in the Library alone has no
siblings; a page under Home and filed in the Library has those under Home;
a meeting in a day has the day's other rows. Nothing else in the rule
moved: the Library is still an ancestor, and an anchor is never a
suggestion.

### The measurement (evalspace, 7,369 blocks with vectors)

`pnpm related-eval --summary --sample 150 --seed 11`, the 122 pages that
ask (the rest under the 48-character gate), before and after:

| | Before | After |
|---|---|---|
| Top score a page | min 0.835, p25 0.887, median 0.909, p75 0.925, max 0.971 | min 0.835, p25 0.889, median 0.911, p75 0.925, max 0.980 |
| At the floor of 0.88 | 23 pages show nothing (19%) | 19 (16%) |
| Of a page's top 8, over the floor | 4.89 | 5.27 |

51 of the 150 lists changed, every one by blocks the Library had hidden
coming in. "Ensaio sobre a Cegueira" now lists "Livro do Desassossego"
(0.885), where it showed nothing; a backlog item, "(Outliner) Random
node.", lists other items about nodes and the outline from other areas
(0.921 to 0.893), where its best was 0.876.

### Tests

`related.test.ts`: a page filed in the Library lists the tagged item and
Rafaela's page (in the Library alone) and leaves out its sibling under
Home; Rafaela's page lists a meeting in a day; the meeting leaves out the
row beside it in the day and lists what stands beside it only in the
Library. The case at 0c969a29, a row inside a tagged item listed as the
item, now lists the item with the page filed or not.
`e2e/related-blocks.spec.ts`: a page of fish recipes that a dinner's field
names, filed in the Library, lists the fish dishes, tagged and filed there
too, through the real model, and leaves out the row beside it under Home.
