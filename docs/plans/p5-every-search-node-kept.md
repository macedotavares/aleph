# P5 — Every search node kept by change

Between EA9 and EA10, at your word of 2026-10-26: the search nodes that
still run whole after every pause in writing, measured first, then
planned, your answers before code. It finishes EA8's table
([`ea8-search-kept-current.md`](./ea8-search-kept-current.md), §4), whose
rows for the clock, the relations past a block and meaning a pause runs
whole, and takes what EA9 left
([`ea9-semantic-index-by-change.md`](./ea9-semantic-index-by-change.md),
As built). Size M. No migration: the time columns' indexes are EA5's
(v16).

**Status: planned 2026-10-26**, from the measures below. Decide first
answered the same day, both as recommended (at the end).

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

## Measured while planning (2026-10-26)

Each node a pause names, on copies of the EA9 probe's indexes with their
vectors complete, by a scratch script: the match as the search thread runs
it, and the node's whole answer as the main process gives it. A clause by
meaning gets its pool from the worker's own `nearest`, as EA9 keeps it.
Medians of three runs, on the MacBook Air M4.

**Showoff** (6k) has 60 search nodes. A re-test keeps 58, and a pause
names 2: one by meaning ("reunião luso", 10 rows) and one by the clock
(the backlog's items done within 7 days). The grown workspaces copy them
with the Library: 10, 20 and 40 at 25k, 50k and 100k. No workspace holds a
node that reads past a block, so those relations were timed on queries made
for the measure, X picked by the outline's shape at each size.

| A node | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| By meaning, on the main process | 26 ms | 15 ms | 17 ms | 20 ms |
| of it, the rows it reads and cuts | 23 ms | 11 ms | 12 ms | 13 ms |
| Done within 7 days, on the search thread | 3.3 ms | 8.3 ms | 21 ms | 68 ms |
| Descendant of the largest page, on the search thread | 12 ms | 65 ms | 143 ms | 323 ms |
| Descendant of a page of 360 to 390 rows | 1.8 ms | 2.1 ms | 2.8 ms | 3.7 ms |
| Ancestor of the deepest row | 0.2 ms | 0.5 ms | 1.0 ms | 1.9 ms |
| Linked from a row of 3 links | 0.1 ms | 0.5 ms | 0.9 ms | 1.8 ms |

- **The clock's run grows with what it starts from.** No time clause gives
  candidates, so Done within 7 days starts from every done task, 681 /
  3,400 / 6,800 / 13,600 at the four sizes, about 5 ms for each 1,000, to
  find the 34 to 660 inside its window. Done tasks only grow: at showoff's
  share, 11% of its blocks, a million blocks hold 110,000, about 0.55 s of
  the search thread at each pause, for one node.
- **Descendant of X grows with the rows under X**, about 2.5 ms for each
  1,000: a node under a page of 500,000 rows costs 1.2 s at each pause.
  Ancestor of and Linked from read a chain or one row's links, a few ms at
  100k.
- **By meaning is flat, on the main process.** Its pool bounds it, but
  three quarters of it reads rows the cut then drops, and each copy of a
  node runs alone: the keeper shares one run among the copies of a query,
  and a query by meaning never reaches it.
- **Copies multiply all three.** A tag's Template holding such a node
  gives one to every tagged block (EA8 counted 301 copies of one field's
  node at 50k).

## 1. The clock, kept until its next change

A clock clause is re-tested like any other, against the clock as the
re-test runs: a changed block is tested by its own times and values, as a
whole run tests it. What no write brings is time passing, which changes the
answer at moments the kept results name:

- **Within N days** (Created, Edited, Done): a match leaves when its time
  is N days old, to the millisecond, as today; time passing brings none in.
  The next change: the oldest match's time, plus N days.
- **Today**: local midnight, as EA8 keeps it (`midnight`).
- **A date field against Now**, before or after it: the field's values
  cross Now one at a time. The next change: the first of its values after
  Now, one read.

Each kept clock query holds its next change. The session's timer, the one
that wakes at midnight, wakes at the earliest of them, runs those queries
whole and names their nodes, with nothing written. A Mac that slept wakes
it late: at resume (`powerMonitor`), every query whose moment passed runs.

**A whole run starts from its window.** A time clause gives candidates, the
blocks whose Created, Edited or Done falls inside it, by EA5's indexes
(`idx_blocks_created_at`, `idx_blocks_updated_at`, `idx_blocks_closed_at`):
Done within 7 days starts from its 34 to 660 blocks at the four sizes.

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
  "reunião luso", where it reads up to 1,000 now.

## What you see

A node lists what it lists today. Its timing changes in two places, and no
new state or motion comes with them: a node by the clock changes at the
moment its answer does, with nothing written, where today it waits for a
pause; and a row that arrives or leaves that way takes the list's motion
(U3b), as one a write brings.

## Tests

- `search-kept.test.ts`'s walk takes every clause kind, the clock, the
  relations past a block and meaning among them, with a clock the walk
  moves forward and a pool a fake pass changes. After each write and each
  step of the clock, every node equals a run of its query.
- A count: a pause runs no query whole unless the clock or a pass named it,
  by the keeper's runs.
- The measure again at the four sizes: no whole run at a pause.

## Order

1. The plan and the roadmap (this commit).
2. A time clause gives a whole run its candidates.
3. The clock, kept until its next change.
4. Past a block, kept by X's lookup.
5. By meaning, kept by its pool, on the search thread, its rows after the
   cut.
6. Measured, the ledger and the docs.

## Risks

- **A change no reach finds** leaves a node behind until its next whole
  run, where today the pause runs it. The walk is the guard, and so is the
  window's check (`useShownCheck`), which every e2e spec runs.
- **The clock set by hand, or a new time zone**: the timer reads the clock
  again at resume and at midnight.
- **A block outside a pool**: no re-test brings it in; a pass does, and
  EA9 names every pool a changed vector could enter.

## Decide first

1. **By meaning: kept like the rest?**
   - Kept by its pool, run whole when a pass names its text, on the search
     thread. **Recommended**: no pause runs it, the main process does none
     of it, and its copies share one run.
   - Off the main process, its rows after the cut, still run at every
     pause: about 5 ms a node on the search thread, where it is 20 on the
     main process.
   - As it is.
2. **The clock: when may its answer change?**
   - Kept, with a timer at its next change, windows rolling to the
     millisecond as today. **Recommended**: nothing you see changes.
   - Kept, windows by whole days ("within 7 days" from local midnight seven
     days back), midnight's timer alone: simpler, and the answer changes
     once a day.
   - As it is.

**Answered 2026-10-26**: a node by meaning kept by its pool, run whole on
the search thread when a pass names its text; the clock kept with a timer
at its next change, its windows rolling to the millisecond as today.
