# EA5 — Statements that read what they need

The efficiency refactor's third stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA5), taking E2 of
the ledger ([`docs/efficiency-audit.md`](../efficiency-audit.md)): the
statements that read a whole table, per row or per write. Planned
2026-10-23, from the probe's EA4 runs and an inventory of the code.

## What the probe says

Four families of statement take most of every gesture's SQL time, at every
size (EA4's runs, 2026-10-23):

| Gesture | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Home | 183 ms, 94% | 983 ms, 94% | 1,954 ms, 97% | 3,683 ms, 98% |
| A tag's page | 290 ms, 91% | 1,285 ms, 97% | 2,463 ms, 98% | 7,530 ms, 99% |
| The Library | 80 ms, 90% | 894 ms, 96% | 2,578 ms, 98% | 11,718 ms, 99% |
| Cmd+Opt+→ | 282 ms, 91% | 1,288 ms, 98% | 2,696 ms, 98% | 6,815 ms, 99% |
| Undo | 229 ms, 83% | 843 ms, 90% | 1,631 ms, 90% | 4,346 ms, 92% |
| Restore | 220 ms, 82% | 764 ms, 89% | 1,435 ms, 91% | 3,699 ms, 91% |
| Typing a word | 76 ms, 70% | 255 ms, 74% | 392 ms, 71% | 711 ms, 70% |

(The gesture's SQL time, and the four families' share of it.) Across
fourteen gestures at 100k: links found by searching every text, 26.8 s;
reference counts, 9.0 s; counts of a tag's rows, 6.8 s; the walk of every
live block, 2.5 s. The search nodes' walk in update order is the snapshot's
and live search's cost, E1 and E6, and comes here too.

## What changes

1. **The links, kept on write**: a table of every link a text holds,
   indexed by target, which some thirty statements read where they search
   every text today.
2. **Liveness asked of the ids at hand**: the Library's filing and the
   gestures around it ask `liveAmong` of the blocks they hold, where they
   walk every live block.
3. **Search queries that start from an index**: a query gathers its
   candidates from a clause it can look up, then orders them.
4. **Counts and lists by index**: a tag's rows counted through an index on
   `block_tags(tag)`; clippings and file nodes listed by index.

Nothing the user sees changes: each statement answers what it answers
today, faster. The tests hold the old answers.

## 1. The links table

```sql
CREATE TABLE block_links (
  source_id   TEXT NOT NULL,   -- the block, or the value row, whose text holds the link
  source_kind TEXT NOT NULL,   -- 'block' (blocks.content) or 'value' (block_property_values.value)
  kind        TEXT NOT NULL,   -- 'id' ([[id:…]]), 'file' ([[file:…]]), 'query' (a search node's query names it)
  target      TEXT NOT NULL,   -- a block id, or a file's path
  sole        INTEGER NOT NULL, -- the text is this one link, whole: a stand-in, a file node
  PRIMARY KEY (target, kind, source_kind, source_id)
) WITHOUT ROWID;
CREATE INDEX idx_block_links_source ON block_links(source_kind, source_id);
```

- **Kept by triggers** on `blocks` (insert, update of `content`, delete),
  on `block_property_values` (insert, update of `value`, delete) and on
  `block_search_queries` (the ids its `query_json` names). Each calls
  `aleph_links(text)`, a function every connection that writes the index
  registers (`db/index.ts`, beside the migrations, and History's scratch
  indexes), which returns the text's links as JSON for `json_each`. A
  connection without it fails at its first write to those tables, so none
  drifts. The spike (2026-10-23): SQLite takes the function in a stored
  trigger (`trusted_schema` is on); at 100,000 blocks the triggers add
  0.17 s to a load's inserts, and finding who links to a block takes 6 µs
  where the scan took 3 ms in memory and 17 ms in the app.
- **What counts as a link** is what the code counts today: every `[[id:`
  up to the first `]` (`batchCountBlockMentions`'s parse), every
  `[[file:` path up to `]`, and `sole` by `soleLinkTarget`
  (`services/canonical.ts`) and its file counterpart. Code blocks' links are
  in the table; the statements that leave code out keep their `notCode`.
- **A migration** creates it and fills it from the texts in one statement,
  so a kept index opens with it. The kept-index test compares it with a
  rebuild's.
- **The sites**, from the inventory, each to a lookup by `target`:
  - Reference counts: `countBlockMentions`, `VALUE_BLOCKS_MENTIONING_SQL`,
    `batchCountBlockMentions` (FTS, then a parse), and their callers
    (`getReferenceCount`, once per mounted row; `finishRows`;
    `decorateSearchItems`; `getBlocksByTag`, per row).
  - Stand-ins and clones: `batchPlaceCounts`'s stand-ins (FTS, then
    `soleLinkTarget`), `isClonePlacement` (per row), the search's
    multi-placed shape (a scan per candidate), `standIns`.
  - The Library's filing: `readLinkIndex`, `linkedFromContent`,
    `mentionedFromOutside`, `isReferenced` (three scans per Library row in
    `libraryOrphans`, its saved-search scan by `kind = 'query'`), the
    load's candidates and `convertSoleLinkWrappers`'s `linkedFrom` (per
    candidate).
  - Relations and references: `fieldHolders` (`getInverseRelations`, per
    expanded row), `getBlockReferences`'s Mentioned in, the search's
    `links-to`, `linked-from` (per candidate), `references` and
    `VALUE_MENTIONS_SQL`, Related's `tiedTo`, `getUnlinkedMentions`'s
    filter of rows already linked.
  - Renames: `rewriteMentionLabels` (FTS, then `includes`), `replaceTag`,
    other names.
  - Dissolving a Library node: `mentioning` (per selected row).
  - Files: `listFileNodes`, `fileNodeFor`, `relinkAsset`,
    `usedAssetPaths` (blocks and values).

## 2. Liveness asked of the ids at hand

`liveBlocks` (`services/library-filing.ts`) walks every live block from
Root, 13 ms at 6k and 282 ms at 100k, at every tag, untag, move, clone,
remove, paste, trash and restore, and from `getChildren(Library)` and a
delete's decision. Each of those asks `liveAmong` of the blocks it holds,
up their places, as Cmd+F, search nodes and the Trash do since EA4:
`reconcileLibraryFiling` (one id or many), `libraryOrphans`,
`deleteDecision` and `unpinIfPlaceless`, `libraryNodeUsage` and
`dissolveLibraryNode`, and the trail graph's reader, which asks per node
from its frontier. The load and the open's compaction keep the walk: they
read everything once. The semantic pass keeps it until EA9.

## 3. Search queries that start from an index

`matchSearchQuery` (`services/search.ts`) walks `blocks` in update order
and tests each block until its limit fills, so a query that matches few
reads every block. It gathers its candidates from one clause it can look
up, the most selective by the planner's statistics:

- a tag, and the tags extending it: `block_tags` by `tag`;
- a field: `block_properties` by `property_id`;
- a kind or a task state: their columns, indexed where they aren't;
- a text: the full-text indexes;
- links to, linked from, references: `block_links`;
- a time: its column's index.

The candidates are then tested with the whole query and ordered by
`updated_at`. A query with no clause to look up keeps the walk. `ANALYZE`
after a load and `PRAGMA optimize` at close give the planner its numbers.
A property test runs random queries over a random workspace through both
paths and holds the results equal.

## 4. Counts and lists by index

- **A tag's rows**: `batchTaggedCounts` and `searchFieldCandidates` count
  `block_tags` through `tag_lineage`, which has no index on `tag`. An
  index on `block_tags(tag, block_id)` makes each count a range of the
  index. The lineage stays a view: it walks the tags alone, a few hundred
  rows. Counts kept on write come back only if the index falls short at a
  million blocks (EA15 measures). (Revised while building, see As built:
  the index was there, and the counts kept on write went to EA6.)
- **Clippings**: `list_clipping_ids` scans `blocks`; a partial index on
  quotes with a clip place lists them.
- **File nodes**: `list_file_nodes` reads every text; `block_links` with
  `kind = 'file' AND sole = 1` lists them.
- **Tagged blocks** (`list_tagged_blocks`, the links' tints) is every
  tagged row by design, read whole until EA6 reads it by change.

## Tests

- **The stage's test**: a suite of the services each gesture calls (a
  page's rows, a tag's page, the Library, the counts on its rows,
  references, inverse relations, tag, untag, move, paste, trash, restore,
  a search node by each kind of clause) runs on a generated workspace
  under a statement recorder that asks SQLite for each statement's plan, as
  the audit does (`electron/main/audit.ts`). It fails when a plan scans
  `blocks`, `placements`, `block_properties` or `block_property_values`
  whole, an index's full scan included.
- **The links table** equals a fresh parse of every text after the org
  writer's random walk (`org-sync/org-writer.test.ts`), and after a load.
- **Search**: the property test above.
- **Every site's own tests** pass unchanged: the answers stay the same.

## Measured

The probe again at 6k, 25k, 50k and 100k, each gesture's SQL time and the
families' share, written into the ledger under E2. The target is no
statement on a gesture's path that grows with the workspace.

## Order

Four commits, each with its tests: the links table and its sites; liveness
per id; search from an index; counts and lists. Then the probe and the
docs, and EA5 ticked in the roadmap.

## Limits

- A connection that writes the index needs `aleph_links`: the `sqlite3`
  command line can read the index and can't write a block. That holds for
  forensics, which read.
- The table makes every write to a text parse it once more, in the
  function; the spike puts it at under 2 µs a row.
- `list_tagged_blocks` and the snapshot's search nodes stay whole until
  EA6 and EA8.

## Questions

None: the stage changes how statements read, and no answer the user sees.

## As built (2026-10-23)

- **The links table** as planned (migrations v13 and v14, the second its
  index by kind), with `[[ref:` links as a kind of their own, since a ref
  wrapper is a stand-in. About thirty sites read it, the list above, and
  the full-text queries left are the text searches themselves: Cmd+F, the
  @ menu, a search's words, unlinked mentions by name. A block's count and
  its Mentioned in read links by `[[id:]]` alone, where the single count
  matched the id anywhere in a text.
- **Liveness** asked per id (`livenessOf`) by the filing at every gesture,
  the Library's listing, a delete's decision and the dissolve. The trail
  graph's reader keeps the walk: it reads every block anyway, and asking
  per node waits for a reader that walks from a frontier.
- **Search** starts from the clause that looks up the fewest blocks, each
  set counted no further than the point where the walk in update order
  reads fewer (`planning.lookupCap`, √(limit × blocks), `candidates.ts`):
  tags, fields, every relation, words, tasks, kinds, times and meaning
  (migration v16 indexes the kind, a task's state, when a block was made
  and when a task was done). A tag's page chooses the same way. The order
  breaks ties by rowid, newest first, as the walk's index does, so the two
  reads give the same rows in the same order.
- **Found by the stage's test**: References' Mentioned in, its field
  holders and the definitions joined by name to their blocks were read in
  an order SQLite chose to save a sort or by a guess, walking `blocks` or
  every value; each now reads its lookup first (`CROSS JOIN`). The @ menu
  matched tag names on every block and set apart Date and Number values by
  reading every value; it gathers candidates by its indexes, the tag names
  read off `block_tags(tag)` one at a time, and asks the second of the
  block at hand. A block's template copies have a partial index (v15, with
  clippings and the files they name).
- **Counts**: the index on `block_tags(tag)` was there, so a tag's count
  reads every carrier of the tag, through an index; that grows with the
  tag's use. Kept on write, a count takes the change sets' tags, so it went
  to EA6, with a block's count of places, which no index holds (the
  search's "in more than one place" walks).
- **Statistics left out**: the planner without them takes an index as
  selective, which every statement here needs. With `ANALYZE` from a
  sample, six of the scan test's gestures turned to scans; with the joins
  pinned, two still did (the field holders' lookup by value, a field
  clause).
- **Tests**: `db/links.test.ts`; the random walk ends with the table equal
  to a parse of every text, and the kept index holds the same links as a
  rebuild; `statement-scans.test.ts`, the stage's test, 28 gestures, two
  of them allowed the walk; `services/search-candidates.test.ts`, 44
  queries read both ways; the e2e specs of each surface after each step,
  through a build kept apart (`E2E_APP`).
- **After the probe** (2026-10-23, f2b55008): a tag's count ran on every
  list read and counted every tag's carriers before keeping the list's,
  most of what still grew in a page, Home and undo; it now starts from the
  tags the list holds. And the links' triggers ran for every row a load
  wrote, 2.5 s of a 16.5 s load at 100k; the load fills the table in one
  statement after its rows, as Section 1 planned. The numbers are in the
  ledger, under E2.

