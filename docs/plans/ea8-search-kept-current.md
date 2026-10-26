# EA8 — Search kept current

The efficiency refactor's eighth stage, after P4
([`efficiency-refactor.md`](./efficiency-refactor.md), EA8). It takes the
ledger's E6 and E1's queries ([`../efficiency-audit.md`](../efficiency-audit.md)),
and the kept counts EA6 handed on (its Question 2, your answer of
2026-10-24: both tables in EA8). Size L. Two migrations, for the counts.

**Status: planned 2026-10-26. Decide first answered the same day, as
recommended** (at the end): whole runs in a worker thread.

## The problem

**The phone's snapshot** runs every search node's query each time writing
pauses, on the main process, a query a turn, so a window's call waits
behind the query in flight. EA6's probe (`<size>-ea6d`, 2026-10-24):

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Search nodes | 60 | 221 | 421 | 821 |
| Their run, after a pause | 0.24–0.43 s | 7.9–12.6 s | 33–55 s | 162–265 s |

**A search node on screen** runs its whole query again at every change set
(`useSearchResults`, on `GRAPH_CHANGED_TOPIC`, 50 ms after the last). Home's
query took 4 / 16 / 31 / 47 ms at the four sizes after EA5 (E6).

**The counts.** The Tags page counts each tag's carriers at every read: 42 ms
at 100k (EA6's probe), about 0.4 s at a million by a straight line. "In more
than one place" walks every block and counts each one's places. A Tag
clause counts its carriers, up to a cap, to choose where its query starts.

### Measured while planning (2026-10-26)

Every search node's query on a throwaway index of the probe's workspaces,
by a script (`executeSearchQuery`, then the match alone):

| | 6k | 25k | 50k |
|---|---|---|---|
| Every search node, run whole | 0.18 s | 8.7 s | 32.9 s |
| Of it, a field whose value is a node, `all(field = <node>)` | 31 nodes, 0.07 s | 151, 7.3 s | 301, 29.8 s |
| The rest | 29 nodes, 0.12 s | 70, 1.3 s | 120, 3.0 s |

- **The match is the whole cost.** A node's view and its paths took 13 ms of
  the 8.7 s at 25k.
- **One shape is nine tenths of it**: a field whose value is a node, about
  100 ms a query at 50k, for 0 or 1 rows. These are the copies of a tag's
  Template search node ("the rows whose projecto is this node"), one for
  each tagged block, so they grow with the workspace. The clause's
  candidates are every holder of the field, past the cap at 50k (EA5's
  `lookupCap`), so the query walks every block in update order.
- **Started from the values naming the node** (`block_property_values`'s
  index on `ref_block_id`, and the links' key for a value block that
  mentions it), the 301 took 67.5 ms together: 0.22 ms each, against 98 ms
  today.
- **The rest**: a tag's carriers with Not done or a field, 3.0 s for 120
  nodes at 50k. The slowest, `all(tag, not done, any(tag, field))`, took
  122 ms, which a straight line puts at about 2.4 s at a million.

## The target

- A write costs search what it changed. A one-word edit tests its block
  against the search nodes its change could reach, found by key, and runs
  no query whole.
- A search node on screen takes its change with the write's change set.
- The snapshot after a pause runs a query whole only for a node a write
  marked for it.
- Whole runs leave the main process (E1's fix, as answered), so a window's
  call never waits behind a search.
- The counts are read by id.

## 1. A field's node values start the query

A Field clause naming nodes (`has-any`, `eq`, and the first value of
`has-all`) gets candidates of its own: the holders of a value naming one of
the nodes, by `ref_block_id`'s index, and the holders of a value block that
mentions one (a pill beside text, `VALUE_MENTIONS_SQL`), by the links' key.
The planner (`candidateSources`) counts them as it counts the others, and
`search-candidates.test.ts` holds them to the walk. A text value keeps the
field's holders as its candidates: its match reads a value node's text,
which no index serves.

This alone takes the snapshot's searches at 50k from about 33 s to about
3 s, and goes first.

## 2. Every search node's results, kept

The main process keeps each search node's results: the ids its query
matches, in the query's order (last edited first), up to its limit, with
the change set they are current to. Every search node is kept, since the
phone's snapshot lists them all. A node's results are made at its first ask
(a window's, or the snapshot's) and kept from then on: ids alone, about
10 MB for 821 nodes at 100k.

`executeSearchQuery` answers from them. It reads the rows of the kept ids
with their facts (`completeRows`, which EA6 left to EA8 for search results)
and places them in the node's view. View…'s fields (`searchResultIds`), a
pill's fields that take a node (`fieldsTakingNode`) and a field whose
options come from a search read the same results. A History version's
search runs whole, as today: what is kept is the live index's.

A search node never lists itself or its ancestors. Its kept results hold
them, with a margin past the limit, and a read drops the ancestors the node
has at that moment, so a move of a block above it needs no run.

## 3. What a write can change

Each clause reads something, and the change set names it changing:

| Clause | Reads | Named by | Kept by |
|---|---|---|---|
| Text | the block's text and note | `blocks` | a re-test |
| Kind, Task, Created, Edited, Done | the block's own row | `blocks` | a re-test |
| Tag | the block's tags | `tags` | a re-test |
| Field | the block's values, a value node's text | `fields`; `blocks` for a value node, its holders found by `ref_block_id` | a re-test |
| Has rows | the block's child list | `lists` | a re-test |
| In more than one place | the block's places, in `block_places` (§7) | `places` | a re-test |
| Child of X, Parent of X, Links to X, References X | the block's places, child list, links and values | `places`, `lists`, `blocks`, `fields` | a re-test |
| Linked from X, Ancestor of X, Descendant of X, Part of X | X's links, X's ancestors, the rows under X, the chain of parts | `blocks` naming X; `places` and `lists`; `fields` | X's lookup again, its entries and leavers re-tested; a whole run when it reaches far (§5) |
| A tag's lineage, a field's definition | the tags extending it, the definition's settings | `tag-settings`, `definitions` | a whole run |
| By meaning | the semantic index | its pass ending (`fillTick`) | a whole run, as today |
| Today, Now, Within N days | the clock | the clock | a whole run when writing pauses, and at local midnight |
| This node, this node's parent | where the search node sits | `places` naming the search node | a whole run |

Liveness reaches every clause: a block trashed or restored is named in
`blocks`, and so is each row held under it (EA4's trash rows). A block that
becomes part of the workspace's structure (a tag, a definition, a
container), which no search lists, is named by `places` or `blocks`, and
its re-test drops it.

## 4. A re-test

**Which nodes.** Found by key, so a write never asks every node. A node's
query gives the keys a block must have to enter it: the tags of a Tag
clause and every tag extending them, the field of a Field clause, the node
a relation or a value names, a Kind or a Task state. A clause under Any
gives each arm's keys. An arm with none (Text, a time, a shape, Not) makes
the node one that every changed block is tested against. A change set's
blocks find their keys (their tags, fields and values, the nodes they link
to and sit under), and the keys find the nodes. Every node whose kept
results hold a changed block is tested too, which catches every row that
leaves.

**The test.** One statement a node: its filter over the ids it is tested
against (`b.id IN (…)`), with the exclusions a run makes. A match enters at
its place in the query's order, and the row past the limit leaves. A kept
row that fails leaves; when the list was full, a whole run brings the next
one in.

**When.** As each change set is sent (`sendChangeSet`), after the call's
writes, so the change set says which nodes' results changed (§6). A
re-test reads the rows it tests: a one-word edit reads one row for each
node it could reach.

## 5. Whole runs

**When**: at a node's first ask, and when its query changes; when a lineage
or a definition its clauses read changes; for a clock clause, when writing
pauses and at local midnight; when a kept row leaves a full list; when the
search node moves; when X's lookup reaches far (the rows under a large
page); and at a reload, every node, until EA11 names what a reload changed.

**Where**: a worker thread of the main process, with a read-only
connection of its own (Decide first 1), by E1's fix as answered. A run
reads the index as it stood when the run began. The writes
made while it ran are re-tested against its results when they come back,
so they come back current. A meaning clause's ids are asked of the
semantic index before the run begins, as today.

A node on screen runs whole at once. One off screen runs when it is next
shown, or when the snapshot is due.

## 6. A search node on screen

- **The change set names the search nodes whose results changed**
  (`searches`), and those marked for a whole run (`stale`). The window
  reads a named node again where it shows it, as it reads a named list, and
  a stale one when its run comes back. `land-changes.ts` maps each to a
  topic of its own, which `useSearchResults` listens to.
- **The re-run of every search node at every change set goes**, with its
  listeners on `GRAPH_CHANGED_TOPIC` and the shared run (`sharedRun`). The
  kept results are the run every view of a node shares.
- **A collapsed search node, and a pinned one in the sidebar, take their
  change as an open one does.** A chevron appears with the write that gives
  the node its first result. Today it waits for writing to pause.
- **A row that stops matching while you work inside the node** stays where
  it was until you move on, as today
  ([`live-search-results.md`](./live-search-results.md)).

## 7. The kept counts

- **`tag_carriers (tag, count)`**: the live, placed blocks carrying the tag
  or a tag extending it, a block with two tags of one lineage counted once.
  Kept by triggers, as the links are (EA5): a tag taken or lost, a block
  trashed or restored, a block's first place or its last, each moves the
  counts of the tag's lineage by one. A lineage changed counts its tags
  again.
- **`block_places (block_id, places, filed)`**: the clone rule's count
  (`batchPlaceCounts`), indexed on `places`. Kept as each change set is
  sent, for the blocks it names in `places`: EA6's check already holds
  `places` to every block whose count changed (`placeCounts`,
  `change-set-check.ts`).
- **Read by** In more than one place, which becomes an index range of
  `block_places`; the planner's count for a Tag clause; and a tag's count
  of its carriers (`batchTaggedCounts`: the Tags page, a tag's row). Today
  the first walks every block, and the other two count carriers.
- **Filled by a load** in one statement each, after its rows, with the
  triggers rested as the links' are. `kept-index.test.ts` holds both to a
  rebuild.

## 8. The phone's snapshot

`searchResults` reads each node's kept results, and a stale node runs whole
first (§5). Its queries leave the main process. The snapshot is still built
and written whole, until M6 retires it (the refactor plan's answers).

## What you see

The same rows, sooner. No new UI and no new motion:

- **A search node on screen** takes its change with the write's change set.
  Rows that enter or leave travel as a refresh's rows do today
  (`useTravelLanding`). A stale node's rows arrive when its run comes back.
- **A collapsed or pinned search node's chevron** appears with the write.
- **While you type**, the main process runs no search whole, so a key never
  waits behind one.

## Tests

- **`services/search-kept.test.ts`**: random workspaces and random writes
  through the services (the writer's random walk, `org-writer.test.ts`),
  with search nodes of every clause kind. After each change set, every
  node's kept results equal a whole run, row for row, and the nodes its
  keys found equal the nodes whose results changed. A new clause kind or
  write path joins it.
- **`search-candidates.test.ts`**: a field's node values give what the walk
  gives.
- **`kept-index.test.ts`**: the counts equal a rebuild's, and a property
  test holds them to the reads they replace over random writes.
- **`statement-scans.test.ts`**: a re-test, and a query on a field's node
  value, scan nothing whole.
- **The e2e suite**, with the window's check on (`ALEPH_VERIFY_CHANGES`):
  each search node on screen is read again after each landing and compared.
- **The probe** at the four sizes: a one-word edit's search statements (none
  run whole), the snapshot after a pause, typing with Home's search nodes on
  screen.

## Order

One commit each, on main:

1. A field's node values start the query (§1), measured.
2. The kept counts and their readers (§7).
3. The kept results and the re-test, in the main process (§2 to §4), with
   the property test.
4. Whole runs off the main process (§5).
5. The window (§6) and the snapshot (§8).
6. The probe at four sizes, the ledger (E1 and E6 marked), the roadmap,
   the backlog.

## Risks

- **A change set misses what a clause reads**, and a kept list stays stale
  until its next whole run. The property test generates every clause kind,
  and the window's check reads every search node on screen again in each
  e2e run.
- **A clause kind added later** reads something §3's table doesn't name.
  It joins the table and the property test, which fails on the first
  difference.
- **The keys drift from the clauses**, and a node they miss never takes a
  change. The property test checks the nodes the keys find against a test
  of every node.
- **A whole run reads an index a reload replaced.** Its results are
  dropped, as the snapshot's are today (`stop`).

## Decide first

1. **How whole runs leave the main process.** E1's fix, as answered, takes
   search off it. After §1 whole runs are rare: a lineage or a definition
   changed, a clock clause, a full list, a reload until EA11. The slowest
   query measured takes 122 ms at 50k, about 2.4 s at a million, and a
   reload's run of every node about 3 s at 50k, about a minute at a
   million. Recommended: **a worker thread** of the main process, with a
   read-only connection of its own (the index is in WAL mode). A run waits
   for nothing else, and it costs a thread and a connection for each open
   workspace, opened again at a reload. Or **the semantic index's utility
   process**, which already reads the index read-only and opens it again at
   a reload: no new process, and a meaning clause is answered beside the
   vectors. A run there waits behind the pass's read of every document
   after each save, 3 s at 100k until EA9 (E13). Or **the main process,
   the walk cut into turns of 10,000 rows**, which reverses the answer: no
   second connection, and a whole run shares the thread with every call.
   **Your answer, 2026-10-26: a worker thread.**

## As built (2026-10-26)

Built on main: b37c842a (§1), 78fca04f (§7), 81b94936 (§2 to §4),
e97f246c (§5), a726759e (§6 and §8), 96b24b70 (a result's row with its
facts), a6374197 (the reach through a node alone, which the probe found,
and the clock's queries named at midnight), and the docs with the probe's
numbers.

**§1, a field's node values**, as planned (`nodeValueCandidates`). Every
search node's query, timed on the probe's workspaces by a script: 0.18 /
8.7 / 32.9 s at 6k / 25k / 50k before, 0.13 / 1.5 / 3.4 s after.

**§7, the kept counts** (`services/kept-counts.ts`, migration v17), kept
from a log the triggers write (`count_changes`), where the plan had triggers
keep them. A tag's count reads its lineage, a recursive view that takes
1.3 ms at any size, and a rename rewrites every carrier's row in one
statement: a trigger reading the lineage for each row would take seconds
for a tag of a few thousand carriers. The log outlives a close and holds
what an open's own passes wrote; `settleCounts` applies it before anything
reads a count and before each change set goes out, so the search thread's
read-only connection finds them settled. A lineage changed where Extends
reach counts every tag again (22 ms at 50k); otherwise each block's tags
and liveness, before and after, give its change. `block_places` follows a
placement, the trash, a sole link and a kind, with the rows under a block
trashed or restored and every stand-in's target. A load fills both after
its passes, 87 ms at 50k.

**§2 to §4, the kept results** (`services/search-kept.ts`), as planned but
for three things the walk (`search-kept.test.ts`) found:

- **Where a block sits.** Whether the outline reaches a block (`liveAmong`)
  is asked as a node reads its results: a move far above a block changes
  it, and no change set names the block. The Calendar's levels stay in the
  kept query: years, months and days match a broad query by their rows,
  and the recent days filled its window. A move under or out of the
  Calendar's first three levels re-tests the rows two below it; a move into
  or out of the outline's reach names the lists holding a row below it.
- **A window per kept query**, its limit and 32 rows past it, wider for a
  node it runs short for (the node and the blocks above it are among the
  matches), run again; a node runs its own query only past two widenings.
- **A node's place.** The kept results hold each node's ancestors at its
  last read, so a move above a node names it: its "this node" and the
  blocks it never lists moved with it.

**§5, whole runs on a thread**, as answered: `search-worker.ts`, a third
build entry, started per workspace by `search-runs.ts`, opened again after
a rebuild, stopped with the session. A run reads the index as it stood;
what the change sets name meanwhile is re-tested when it comes back, and a
field or a tag changed whole runs it again. A query no re-test keeps keeps
the run's result for that ask and runs again at the next.

**§6, the window.** `ChangeSet.results` names the nodes whose results
changed, hold a block the writes touched (a block whose references changed
included: a row counts them), or sit below a block that moved; a node
whose query no re-test keeps (`keptByRetest`, in `@aleph/shared`), or one
by meaning, is named once writing pauses, a second after the last change
set, in a change set of its own (`sendSearchResults`). The window maps
`results` to `search:<id>`, and `useSearchResults` listens to that alone:
the re-run at every change set went, and so did the collapsed node's wait
for the pause. A result's row comes with its facts (`completeRows`, which
EA6 left to EA8), its reference mark off as before, so a row reads nothing
as it mounts; the node registers the blocks it shows and the nodes its
rows link to (`useShowBlocks`), so a retagged node it links to reads it
again, as References. The window's check holds a search node's list to a
fresh read, but for rows held under the hand and the queries named once
writing pauses. `live-search.spec.ts`'s pinned node counts one read for each
naming, shared by the pin and the row, with the change check off for its
count (`launchWith`'s `checkChanges`): the check reads every list on screen
again.

**The clock.** A query that reads the clock (`readsClock`, in
`@aleph/shared`) runs whole at its next ask after local midnight, and its
nodes are named then (`midnight`, a timer in the session), with nothing
written.

**§8, the snapshot**: the change sets' names reach it
(`searchesChanged`); a run asks again only the nodes named since the last
one, and every node after a rebuild.

**Tests**: `search-kept.test.ts` (31 queries, a clause of every kind,
through the writer's cases and a 300-step walk, also failing when a node's
results change and the window would not read it again, by the change set's
`results` or the landing's own rule for a list of entries; twenty seeds of
700 steps pass, and
it fails with the re-tests or the reach through nodes taken out),
`search-runs.test.ts` (the thread itself, through tsx by a shim, and runs
that come back after writes landed), `kept-counts.test.ts` (both counts
against a recount after every write of the writer's cases and a 400-step
walk), `statement-scans.test.ts` (a field's node value under a cap, In
more than one place with no walk), `search-candidates.test.ts`,
`kept-index.test.ts` (the counts against a rebuild), and the snapshot's
runs.

**Found on the way**: the desktop unit suite peaks at about 2.65 GB of
resident memory, with or without EA8's tests (measured both ways), above
the 2.6 GB a watchdog line allowed; one run went to 2.87 GB.

## Measured (2026-10-26)

A probe of EA8's gestures, as the efficiency probe measures them
(`audit/harness.ts`), on the probe's workspaces at the four sizes
(`<size>-ea8`), against EA6's probe of 2026-10-24 (`<size>-ea6d`). A whole
run on the search thread is no longer the main process's SQL: the
snapshot's own log gives the searches' time, the thread's included.

**The phone's snapshot (E1)**, its searches' time:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| After each pause, EA6 | 0.23–0.43 s | 7.6–12.6 s | 32–55 s | 162–265 s |
| After each pause, now | 0.06 s | 0.37–0.44 s | 0.97–1.29 s | 2.35–3.05 s |
| The first, at open, now | 0.53 s | 4.7 s | 9.5 s | 21.9 s |
| After a live reload, now | 0.14 s | 0.87 s | 2.3 s | 5.9 s |

The main process's SQL in a save's later work (`type a word, after`):
0.22 / 7.7 / 31.7 / 158.6 s before, 0.05 / 0.23 / 0.61 / 1.5 s now; at
open (`open, index built, after`), 238.6 s at 100k before, 3.2 s now.
What a run after a pause still takes is the nodes named every time: those
by meaning and those reading the clock or past a block, run whole.

**Live search (E6).** Writing on the probe's day, with the six search
nodes pinned in the sidebar, ran each again at every change set: `Enter, a new
row` made 6 search calls of 34 / 68 / 93 / 147 ms in all, and `type a
word` 6 of 38 / 81 / 113 / 224 ms. Both make none now, and their SQL went
from 43 / 104 / 153 / 304 ms to 14 / 36 / 57 / 120 ms (Enter) and from 38 /
83 / 116 / 241 ms to 11 / 31 / 32 / 83 ms (a word). Typing on Home, its
nine search nodes on screen, makes no search call at any size.

**The kept counts.** The Tags page's SQL: 8 / 38 / 55 / 82 ms before, 5 /
6 / 8 / 9 ms now.

**Home**, its nine search nodes shown at once, each its first ask: 9
searches of 59 / 95 / 322 / 840 ms in all before, 27 / 119 / 382 / 710 ms
now; felt 403 / 393 / 566 / 915 ms before, 412 / 512 / 510 / 800 ms now. A
first ask runs whole on the thread and reads its rows with their facts:
slower at 25k and 50k, faster at 100k.

**Tagging a row**, which the probe found 2.8 s felt at 100k where EA6 took
1.3 s: a row filed in the Library named the Library's list, and the reach
to the queries that need a node took every row under each list named, so
every Template copy of a "this node" search was re-tested, 210 / 360 / 660
of them at 25k / 50k / 100k. Fixed (a6374197) and measured again at 50k
and 100k (`<size>-ea8b`): 60 re-tests at both sizes, felt 1,375 / 1,412 ms
and SQL 191 / 376 ms, where EA6 took 1,270 / 1,311 ms and 146 / 368 ms.

**A live reload** at 100k: felt 21.6 s and SQL 13.0 s in the second run,
as EA6's 21.2 s and 12.8 s; the first run's 27.8 s came with this
session's own tests running beside it. At 50k, 12.9 s and 6.3 s where EA6
took 11.1 s and 5.2 s: the searches the windows read again after it run
whole and come with their facts.

The second run's Home and first snapshots at 50k came while the semantic
index's first build ran on, 31 minutes into the run where the first run
had finished it: the snapshot's own build and write took three times their
usual time with its searches, and the runs after were 1.1 to 2.4 s.
