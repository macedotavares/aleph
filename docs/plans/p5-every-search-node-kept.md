# P5 — Search nodes kept by change

Between EA9 and EA10, at your word of 2026-10-26: the search nodes that
still run whole after every pause in writing, measured first, then
planned, your answers before code. It finishes EA8's table
([`ea8-search-kept-current.md`](./ea8-search-kept-current.md), §4) for the
relations past a block and for meaning, takes what EA9 left
([`ea9-semantic-index-by-change.md`](./ea9-semantic-index-by-change.md),
As built), and makes each write's re-tests cost what they test, which the
measure found growing with the Calendar. Size M. No migration.

**Status: shipped 2026-10-26** (0373a269, 7c8ac60b, c43bf5b7, 564a91b2;
As built and Measured at the end). Planned the same day from the measures
below, Decide first answered in three rounds.

## The problem

**A pause runs some nodes whole.** EA8 keeps a search node's results by
re-testing the blocks each write changed (`search-kept.ts`), for every
clause that reads a block's own rows (`keptByRetest`). Three kinds read
more, and a pause in writing names every node holding one, which reads its
query again whole:

- **By meaning**: the vectors rank it. Its query skips the keeper and runs
  on the main process (`matchSearchQuery`), reading up to 1,000 rows to
  list its 10.
- **The clock**: Within N days, Today, a date field against Today or Now.
  Kept, made stale by every write, and run whole on the search thread at
  its next ask.
- **Past a block**: Descendant of, Ancestor of, Linked from, Part of. The
  same.

The phone's snapshot asks every named node again after each pause, on
screen or off (`snapshot.ts`, `searchesChanged`), so each of them runs at
every pause.

**Each write's re-tests grow with the Calendar.** A re-test is one
statement for each kept query a write reaches, on the main process, as the
change set is sent. Every search statement leaves out the Calendar's
years, months and days by listing them first (`SYSTEM_BLOCK_EXCLUSION_SQL`,
`CALENDAR_BLOCK_IDS_SQL`), and a tag clause lists its tag lineage the same
way. The Calendar gains about 380 blocks a year of use.

## Measured while planning (2026-10-26)

On copies of the EA9 probe's indexes, by scratch scripts, on the MacBook
Air M4. A clause by meaning gets its pool from the worker's own `nearest`,
as EA9 keeps it. Medians.

**Evalspace** (6k) has 60 search nodes. A re-test keeps 58, and a pause
names 2: one by meaning ("reunião luso", 10 rows) and one by the clock
(the backlog's items done within 7 days). The grown workspaces copy them
with the Library: 10, 20 and 40 at 25k, 50k and 100k. No workspace holds a
node that reads past a block, so those relations were timed on queries made
for the measure, X picked by the outline's shape at each size.

| A node, run whole | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| By meaning, on the main process | 26 ms | 15 ms | 17 ms | 20 ms |
| of it, the rows it reads and cuts | 23 ms | 11 ms | 12 ms | 13 ms |
| Done within 7 days, before 0373a269 | 3.3 ms | 8.3 ms | 21 ms | 68 ms |
| Done within 7 days, after it | 1.3 ms | 2.3 ms | 3.2 ms | 5.3 ms |
| Descendant of the largest page | 12 ms | 65 ms | 143 ms | 323 ms |
| Descendant of a page of 360 to 390 rows | 1.8 ms | 2.1 ms | 2.8 ms | 3.7 ms |
| Ancestor of the deepest row | 0.2 ms | 0.5 ms | 1.0 ms | 1.9 ms |
| Linked from a row of 3 links | 0.1 ms | 0.5 ms | 0.9 ms | 1.8 ms |

| A write's re-tests | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| The Calendar's years, months and days | 244 | 1,211 | 2,421 | 4,861 |
| A re-test of one row, open tasks | 0.06 ms | 0.38 ms | 0.81 ms | 1.78 ms |
| the same, the Calendar left out by the row's own places | 0.004 ms | 0.005 ms | 0.004 ms | 0.005 ms |
| A re-test of one row, a tag | 1.06 ms | 1.64 ms | 2.14 ms | 3.09 ms |
| A typed word's re-tests, on the main process | 14 ms | 32 ms | 51 ms | 101 ms |
| how many | 20 | 25 | 29 | 38 |

- **The clock's run read every block.** A time clause gives a whole run
  its candidates (EA5), and the run wrapped them in SELECT DISTINCT. SQLite
  has no statistics on a range, so it read those distinct ids by scanning
  every block in id order. Fixed in 0373a269, P5's first commit: a run
  reads its window by its index, 0.2 ms with an empty window at every
  size, and grows with the window alone.
- **Descendant of X grows with the rows under X**, about 2.5 ms for each
  1,000: a node under a page of 500,000 rows costs 1.2 s at each pause.
  Ancestor of and Linked from read a chain or one row's links; what grows
  in them is the Calendar's list.
- **By meaning is flat, on the main process.** Its pool bounds it, but
  three quarters of it reads rows the cut then drops, and each copy of a
  node runs alone: the keeper shares one run among the copies of a query,
  and a query by meaning never reaches it.
- **A re-test is the Calendar's list.** With the Calendar left out by the
  row's own places, a re-test of open tasks takes 0.005 ms at every size,
  the same results at all four. A tag clause keeps about 1.3 ms at every
  size, its lineage listed for each statement.

## 1. A re-test costs what it tests

- **The Calendar, by the row's own places.** A block is a year, a month or
  a day when one of its places sits one, two or three levels under the
  Calendar: three lookups of the row's places, in place of the list of
  every year, month and day.
- **A tag's lineage, read once** as its query compiles, and held in the
  compiled form, as a field's key is resolved to its id now
  (`resolvePropertyKeys`). A change to a tag's extensions makes every kept
  query that reads tags run whole at its next ask (EA8's `tag-settings`),
  so it compiles again.

## 2. Past a block, kept by X's lookup

As EA8 planned it (§4, "X's lookup again, its entries and leavers
re-tested"):

- **Descendant of X** is re-tested by each changed row's chain upward, as
  deep as it sits. Its SQL today lists every row under X, even to test one
  row, so the re-test takes a form of its own. A move re-tests the row that
  moved and the rows under it; past a window of them (EA8's "reaches
  far"), a whole run.
- **Ancestor of Y** changes when Y or a block above it moves, leaves or
  comes back (the change set's `places` and `blocks`): a whole run then,
  one chain long.
- **Linked from X** changes with X's links: a whole run when a write names
  X (`blocks`), reading one row's links.
- **Part of X** changes with a part-of value on its chain (`fields`): a
  whole run when one changes.

## 3. By meaning, kept by its pool

The pool is the clause's set: a block matches the clause when its vector is
among the 1,000 nearest the text, which the worker keeps until a pass names
the text (EA9, §4). A query by meaning joins the keeper:

- **Re-tested by change** with the pool it ran with: a write re-tests its
  blocks against the whole query, the pool's ids and scores held in its
  compiled form.
- **In its own order**: closest first, then newest edit, as
  `matchSearchQuery` orders it now.
- **Run whole when a pass names its text** (`byMeaning`), at its next ask,
  one run for every copy of the query.
- **On the search thread**: the main process asks the worker for the pool,
  which it keeps, and sends it with the run.
- **Its rows read after the cut**: a run reads the rows it lists, 10 for
  "reunião luso".

## The clock stays at pauses

At your second answer, a clock query keeps running whole at each pause and
at midnight, as EA8 built it: 0373a269 bounds its run by its window, so its
cost grows with what falls inside the window, never with the workspace.

## What you see

A node lists what it lists today, at the same moments. No new state or
motion comes with the stage. What changes is the work behind each pause and
each typed word, on the process that handles your typing.

## Tests

- `statement-scans.test.ts`: a re-test lists nothing from the Calendar or
  the tag lineage, by its query plan; two time clauses read their windows
  by their indexes (0373a269).
- `search-kept.test.ts`'s walk takes the relations past a block and
  meaning among its queries, with a pool a fake pass changes. After each
  write, every node equals a run of its query.
- A count: a pause runs no query by meaning or past a block whole, by the
  keeper's runs.
- The measure again at the four sizes: a typed word's re-tests, and the
  runs at a pause.

## Order

1. The plan and the roadmap.
2. A time clause's window read by its index (0373a269).
3. A re-test costs what it tests.
4. Past a block, kept by X's lookup.
5. By meaning, kept by its pool, on the search thread, its rows after the
   cut.
6. Measured, the ledger and the docs.

## Risks

- **A change no reach finds** leaves a node behind until its next whole
  run, where today the pause runs it. The walk is the guard, and so is the
  window's check (`useShownCheck`), which every e2e spec runs.
- **A block outside a pool**: no re-test brings it in; a pass does, and
  EA9 names every pool a changed vector could enter.
- **The Calendar's own check**: a row placed one, two or three levels under
  the Calendar is left out, as the list leaves it out today; the scans test
  and the walk hold the two to the same rows.

## Decide first

Asked and answered 2026-10-26, in three rounds. Rewritten after the
second as briefs, by the global rule on explaining decisions.

Scales: a screen frame is 16 ms. A delay starts to feel slow around
100 ms. Aleph's target is every gesture in a quarter of a second (250 ms)
or less at a million blocks, and typing answered within the first frame.

### 1. A search by meaning: kept, or run again at every pause?

**What's decided.** Whether a search node that ranks by meaning keeps its
list between writes, as other search nodes have since EA8, or keeps
running its whole query each time you pause typing.

**What you see.** The same list either way. The difference is work done
behind the screen, on the process that also handles your typing.

**A scenario.** Home's "reunião luso" node lists the 10 rows closest in
meaning to those words. Today, each pause in your typing makes Aleph read
up to 1,000 rows to pick those 10 again. That takes about 20 ms, more than
a frame, on the process your next keystroke waits for. A tag's Template
holding such a node gives a copy to every tagged block, and each copy does
the same.

| | Kept by its pool | Off the typing process | As it is |
|---|---|---|---|
| Work at each pause | none | about 5 ms a node, in the background | about 20 ms a node, on the typing process |
| Copies of one node | share one list | each runs | each runs |
| Build | the largest step of P5, a few hours | about an hour | none |
| New ways to break | a write that should change the list and doesn't, which the walk test checks after every write | few | none |

**Recommended and answered: kept by its pool.** No pause runs it, and its
copies share one list.

### 2. The clock: a timer, or at pauses as today?

**What's decided.** How a search that reads the clock (Within N days,
Today, a date against Now) follows time passing.

**What you see.** ✅ Tasks' "done this week" lists the backlog items ticked
in the last 7 days. Today an item ticked last Monday at 15:00 leaves the
list at your first pause in typing after 15:00 this Monday, or at midnight.
A timer would take it out at 15:00 with nothing typed.

**The correction between the rounds.** The first round put its run at
68 ms at 100k, growing with the done tasks. The growth came from a fault:
the run read every block (fixed in 0373a269). After the fix the run takes
0.2 ms with nothing in the window and 5 ms with 660 rows, in the
background, and grows with the window alone.

| | Leave it at pauses | A timer at its next change |
|---|---|---|
| When the list follows time | at a pause, and at midnight | at the moment |
| Work at each pause | a run of its window, about 1 to 5 ms | none |
| Build | none | an hour or two |
| New ways to break | none | a timer that wakes late, after the Mac sleeps |

**First answer: the timer. Second answer, after the correction: leave it
at pauses, as recommended.** Its cost no longer grows with the workspace,
and P5 stays smaller.

### 3. Re-tests: P5's first step?

**What's decided.** When to fix the cost of checking each write against
your saved searches.

**What you see.** At evalspace's size a typed word's checks take 14 ms, under
a frame. At 100k blocks they take 101 ms on the process that handles your
typing, past the point where a delay feels slow. They grow with the years
of days in your Calendar.

**A scenario.** You type a word in today's page. As Aleph saves it, it
checks that row against each of the 20 or so searches any row can enter (a
tag, a task state, words). Each check first lists every year, month and day
in your Calendar to leave them out of the results: 0.06 ms at your size,
1.8 ms at 100k.

| | First step of P5 | A stage after P5 | Left to EA15 |
|---|---|---|---|
| A typed word's checks at 100k | a few ms, soon | a few ms, later | 101 ms until then |
| Build | an hour or two | the same | the same, later |
| New ways to break | a row left in or out of a list by mistake, which the scans test and the walk catch | the same | the same |

**Recommended and answered: P5's first step.** Every query P5 keeps adds
checks to each write, so the checks get cheap first.

## As built (2026-10-26)

- **A time clause's window, read by its index** (0373a269). A candidate
  source whose ids come from `blocks` itself, each once (a time clause, a
  task state, a kind), skips the DISTINCT around it
  (`CandidateSource.unique`). With one, SQLite read a range's distinct ids
  by scanning every block in id order.
- **A re-test reads its rows alone** (7c8ac60b). `retestBlocks` leaves the
  Calendar out by each row's own places (`calendarBlockSql`,
  `LISTABLE_ROW_SQL`). A whole run, Cmd+F and the @ menu keep the list
  (`CALENDAR_BLOCK_IDS_SQL`): over thousands of rows, three lookups a row
  cost more than one list. A query reads its tags' lineage once as it
  compiles (`resolveTagLineage`, `CompiledQuery.lineage`), and a row's own
  tags are tested against it (`+bt.tag`). A text clause keeps its list of
  the rows its words match: asked one row at a time, the full-text index
  expands each word's prefix again for every row, and a whole run of "de"
  took 6.7 s at 100k.
- **Past a block** (c43bf5b7). `keptByRetest` keeps every relation. A query
  compiles a second form for its re-tests (`CompiledQuery.rows`,
  `Resolved.rows`), in which Descendant of and Part of walk up from the row
  (`ABOVE_ROW_SQL`, `partOfRowSql`). Any write reaches these queries, since
  they need no node of their own. `pastReadsOf` names what each reads past
  its blocks, and `pastChanged` runs it whole at its next ask when a write
  changes that: a move of Ancestor of's block or of one above it, a write to
  Linked from's block, any part-of value, more than 2,000 rows moved under
  a Descendant of (`MOVED_ROWS`). The rows under a smaller move are
  re-tested with the write's own.
- **By meaning** (564a91b2). A query by meaning is kept like the others,
  its pool held in its compiled form. Its whole run reads every match of
  its pool, orders them closest first (`orderOf`) and keeps its window;
  `meaningCut` reads its root clause's count from the query. `byMeaning`
  runs it whole at its next ask when a pass names its text, names its
  nodes, and sends a run that is out again. The search thread, which has no
  semantic index, is given the pool with the query in one message, so the
  pool stays keyed by the query's own clauses (`SearchRunsRequest.meaning`,
  `compileQuery`'s `given`). A run without the keeper (tests, a past
  version) reads its rows after the cut too.
- **Found on the way**: EA9 broke the two eval scripts, which no typecheck
  covered (95484201); `pnpm typecheck` covers `scripts/` since.
- **The tests**. `statement-scans.test.ts` holds each clause's re-test to
  build no list from the tables, but a text clause's match list and the
  chain above one block, and two time clauses to their indexes.
  `search-kept.test.ts`'s walk takes the four relations, a chain of parts,
  and four queries by meaning against a stand-in index whose pools change
  at a pass alone, with steps that pass and that set and clear part-of
  values; a scenario moves subtrees of two rows and of five under a block
  and out, past the three rows the walk's keeper re-tests.
  `search-runs.test.ts` sends a query by meaning to the thread with its
  pool. Four faults made on purpose (a missed staleness, a move's rows not
  re-tested, a pass that names and keeps, a re-test in the wrong order)
  each failed the tests.

## Measured (2026-10-26)

On copies of the EA9 probe's indexes, by the planning's scratch scripts,
on the MacBook Air M4.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| A typed word's re-tests on the main process, before | 14 ms | 32 ms | 51 ms | 101 ms |
| after | 0.5 ms | 1.4 ms | 2.6 ms | 5.4 ms |
| A re-test of one row by a tag, before | 1.06 ms | 1.64 ms | 2.14 ms | 3.09 ms |
| after | 0.01 ms | 0.01 ms | 0.01 ms | 0.01 ms |
| Done within 7 days run whole, before | 3.3 ms | 8.3 ms | 21 ms | 68 ms |
| after, its window empty | 0.2 ms | 0.2 ms | 0.2 ms | 0.2 ms |
| after, the probe's windows of 34 to 660 rows | 1.3 ms | 2.3 ms | 3.2 ms | 5.3 ms |
| A node by meaning at each pause, main process, before | 26 ms | 15 ms | 17 ms | 20 ms |
| after | none | none | none | none |
| its whole run, at a pass that names its text, search thread | 3.2 ms | 3.8 ms | 4.6 ms | 5.5 ms |
| the rows it lists, main process | 0.03 ms | 0.03 ms | 0.03 ms | 0.04 ms |
| its re-test of three rows at a write | 0.30 ms | 0.31 ms | 0.32 ms | 0.32 ms |
| Descendant of the largest page at each pause, before | 12 ms | 65 ms | 143 ms | 323 ms |
| after, its re-test of one row at a write | 0.01 ms | 0.01 ms | 0.01 ms | 0.01 ms |

Whole runs keep their times: a common word at 100k ran in 80 ms before and
83 ms after, a tag and a word in 23 and 21. A pause still runs the clock's
queries whole, one in evalspace, each bounded by its window.

The unit suites pass (2,054 in the desktop package, 203 in shared), and
the full e2e suite on the packaged build, 731 of 731.
