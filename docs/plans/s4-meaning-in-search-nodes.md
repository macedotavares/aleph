# S4 — Semantic search: meaning in search nodes

`docs/roadmap.md`, phase 1, S4: "A criterion that matches by meaning." S3
put meaning into Cmd+F; S4 puts it into a search node's query, so a saved
search can hold "the blocks about X" and stay live. The last semantic
stage. Planned 2026-10-04.

**Status: shipped 2026-10-04.** Built as designed; `translate` takes the
resolution as a parameter (no scratch field on the shared type), the score
ordering and the window cut land in JS after the one SQL statement (the
candidate pool is at most 1000 rows, the statement's own cap), and the
refetch-on-fill is a shared renderer poll (`useSemanticFillSettled`) that
runs only while a meaning query is on screen. An older build meeting the
new kind: `getSearchQuery` parses it (plain JSON), its `translate` throws
on the unknown kind, and the hook catches and shows an empty list — the
file itself stays intact, verified against the switch's shape.

**Answered (Miguel, 2026-10-04), both as recommended:** the window is the
count — "the N closest", default 25, visible in the clause row — and Not
on a meaning clause is refused.

## What exists

- A search node's query is a `FilterNode` AST (`@aleph/shared`,
  `types/search.ts`), stored as JSON on the block's `:QUERY:` line.
  `executeSearchQuery` (`services/search.ts`) compiles it to one
  synchronous SQL statement: the node and its ancestors excluded, trash and
  system blocks out, `translate()` for the WHERE, `ORDER BY b.updated_at
  DESC`, the limit capped at 1000. The renderer reaches it through IPC
  (`search_results`), and `useSearchResults` refetches on the search
  topic's bumps.
- The semantic index (S2): one worker per open workspace, reachable as
  `ctx.semantic`. `SemanticIndex.search(query, limit)` embeds the query and
  returns `SemanticHit[]` — `blockId` with a cosine `score` — and
  `status()` reports `indexed`, `total`, `indexing` and `error`. Cmd+F's By
  meaning group reads it through the `semantic_search` IPC, which maps hits
  to rows and drops the scores; `useSemanticStatus` polls the status every
  second while the index fills.
- The setup panel (`SearchSetupPanel.tsx`) builds one clause draft per
  kind and compiles the drafts back to the AST on save;
  `search-query-roundtrip.test.ts` holds the round trip.

## Design

**The clause.** A new `FilterNode` kind in `@aleph/shared`, types first:

```json
{ "kind": "meaning", "text": "receitas de bacalhau", "count": 25 }
```

`text` is what the blocks should be about. `count` is the clause's window:
it admits the `count` closest blocks among what the query's other clauses
allow (default 25 — question 1). The `:QUERY:` line stays legible, like
the property clause's keys.

**Execution.** `executeSearchQuery` grows an async pre-pass, and the IPC
handler awaits it; the renderer's call is already a promise, and the
service's other callers go async with it. The pre-pass walks the AST and,
for each meaning clause, asks `ctx.semantic` for a candidate pool —
`min(1000, status().total)` hits, ids with scores — and the clause
compiles to `b.id IN (pool)`. The statement stays one piece of SQL, and
the scores come back in through the ordering:

- Root `all` with a meaning clause: results order by the clause's score,
  closest first, and the clause's `count` cuts the list after the other
  clauses have filtered. `#task` + meaning "cooking" with count 25 reads:
  the 25 tasks closest to cooking. The node's own `limit` still caps
  everything.
- Root `any`: each meaning arm contributes its `count` closest on its own
  (the window lands before the union). Scored rows order first, by score;
  the rest keep today's newest-edit order.
- A meaning clause under `not` is refused at save, and the panel offers no
  Not on it: "far in meaning" has no edge a user could predict
  (question 2).
- Several meaning clauses are legal; a row matched by more than one
  carries its best score. The panel adds them one at a time like any
  clause.

Ordering by score where a meaning clause is present is part of the
clause's contract — a ranked criterion ranks its results. Every other
query keeps today's newest-edit order.

**When the index can't answer.** While the index fills, the clause matches
what the pool already holds, and the setup panel shows the Cmd+F line
("Indexing: 1,204 of 2,429 blocks") through `useSemanticStatus`; when the
status stops filling, a query whose AST holds a meaning clause refetches
once, so the list completes itself without a visit. A worker that is gone
(`status().error`, or no `ctx.semantic`) makes the clause match nothing,
and the panel shows the status error beside the clause.

**Latency.** Each run embeds the query once in the worker: milliseconds
warm, about half a second after the model unloaded, the price Cmd+F
already pays. The SQL around it is unchanged.

**UI.** One new button in the panel's criteria row: Meaning. The clause
row is a text input and a small count field. No exact toggle, no Not
toggle.

**Compat.** Forward-only, as when `task` and `shape` arrived (O8b): an
older build meeting `"kind":"meaning"` in a `:QUERY:` line doesn't know
the kind. Verify during the build what `translate` does with an unknown
kind and record it here; the file itself stays valid Org either way.

**Tests** (search-node execution is a critical path):

- `meaning-search.test.ts`: a fake `SemanticIndex` on the ctx; the window
  under `all` and under `any`, ordering by score, the best-score rule for
  two clauses, `not` refused, the empty answer with no worker.
- `search-query-roundtrip.test.ts` gains the clause.
- e2e on the packaged app, which ships the model: a search node with one
  meaning clause over the e2e workspace, results present and ordered, and
  the refetch when indexing finishes. S3's spec has the waiting pattern.

Size: S, as the roadmap says.

## Decide first

1. **The window.** A meaning clause has no natural edge: every block in
   the workspace has a score against the query. So the clause names its
   own edge — "the N closest", default 25, visible and editable in the
   clause row. The alternative is a similarity threshold. A threshold
   composes like a set and never pads a thin topic with weak matches; its
   number also means nothing to a user, moves with the model, and S1
   showed scores bunching differently per language. Recommended: the
   count, default 25.
2. **Not on meaning.** Refuse it (recommended), or define "not about X" as
   everything outside the window, which returns almost the whole
   workspace and changes as the index fills.
