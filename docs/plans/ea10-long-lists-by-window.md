# EA10 — Long lists by window

The efficiency refactor's tenth stage, after P5
([`efficiency-refactor.md`](./efficiency-refactor.md), EA10). It takes
"everything is paged" (your answer 1 of 2026-10-21) for the lists that grow
without bound: the Library, a tag's page, References' sections, the named
sections that point at a row, the Trash, and a page of thousands of rows. It
takes the ledger's "a day's page grows with the years" (To check), which
the measure below traces to Unlinked mentions, and the cap EA6 put on a long
list's facts (its Question 4: "EA10's windows take the cap out"). VZ3, the
rows inside a day, is planned on its model. Size L. No migration.

**Status: planned 2026-10-27, from the measures below. Decide first
answered the same day, as recommended** (at the end): a long list a view
sorts keeps its order and moves the rows a write changed; a long list open
inside a row shows its first 500 rows and a "Show 500 more" button until
VZ3.

## The problem

**Every list is read whole.** A node's rows (`getChildren`), a tag's rows
(`getBlocksByTag`), each References section (`getBlockReferences`,
`getUnlinkedMentions`), the named sections pointing at a row
(`getInverseRelations`) and the Trash (`listTrashEntries`) read every row
they hold in the main process. A node's list sends every row to the window,
which keeps them all (`useChildren`, `DataVersion`'s `shownRows`) and draws
the ones in view: about 36 on a page that windows its rows (VZ1, from 200
rows). A change set naming a long list reads it whole again; a list a view
orders is read whole for any change to a row in it.

The Library is the longest list, and it grows with everything you tag:
evalspace's holds 1,447 nodes; the probe's grown workspace at 100k, 27,423; in
those proportions, about 280,000 at a million blocks. The probe
(`<size>-p4`, 2026-10-26):

| The Library | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Felt | 404 ms | 527 ms | 743 ms | 851 ms |
| Rows read | 6,386 | 24,936 | 48,229 | 94,573 |
| Main process CPU | 57 ms | 225 ms | 442 ms | 844 ms |

**Found while planning:**

- **A list past 32,764 rows doesn't open.** Three statements that finish a
  list's rows (`batchUnlistedPlacements`, `batchTaggedCounts` and
  `batchPlaceCounts`, in `services/placements.ts`) pass one SQL parameter
  per row, and SQLite takes 32,766 (`MAX_VARIABLE_NUMBER`, better-sqlite3's
  build). A list of 33,000 rows throws "too many SQL variables". The grown
  workspaces' Library reaches it at about 125,000 blocks. A tag's delete
  passes its carriers the same way (`deleteTag`), so a tag on 33,000 rows
  can't be deleted. New in the ledger as E18.
- **A tag's page lists its first 200 rows.** `getBlocksByTag` reads the
  carriers newest edit first and stops at 200 (`LIMIT 200`). #improvement
  carries 4,427 rows at 100k; its page shows 200, with nothing that reaches
  the rest.
- **A day's page grows with the years by its Unlinked mentions**: rows whose
  text names the day. The probe's day has 874 at 100k, the backlog's lines
  "Looked at 2026-09-27, not built…" copied into every grown year. Each
  open, and each pause in writing (`GRAPH_SETTLED_TOPIC`), reads every match
  with its counts and filters them in the main process, to show 20 in a
  section that starts closed. The grown workspace's copies make the number;
  the finding is the shape: the read grows with every match.

### Measured while planning (2026-10-27)

By scratch scripts on this Mac: the grown 100k workspace (106,058 blocks,
its Library 27,423 rows) loaded into a throwaway index; and a list of
280,000 rows made under one node in an empty index, a million-block
Library's size. Medians of three.

| | The Library at 100k, 27,423 rows | A list of 280,000 rows |
|---|---|---|
| Read whole, as today | 329 ms, and 19.1 MB sent to the window | throws |
| A window of 100 rows at the top | 0.3 ms | 0.1 ms |
| at the middle, by its index | 7.1 ms | 26 ms |
| at the end, by its index | 14.1 ms | 58 ms |
| after a row it holds, by that row's place | | 0.1 ms |
| The list's length | 4.2 ms | 16 ms |
| A row's index in it | | 4.8 ms |
| The facts of 100 rows | 1.3 ms | |
| Sorted by text, the view's order | 138 ms | 1,164 ms, after 217 ms reading the keys |
| Sorted by a field; grouped by it | 104 ms; 85 ms | |
| Sorted by time edited | 7 ms | 75 ms |
| Done tasks hidden | 1.3 ms | 33 ms |
| One row placed in an order kept sorted | | under 0.1 ms |

- **A window read by its index walks the rows before it**: 58 ms at the end
  of 280,000 rows, a quarter of the target. A window read next to a row it
  holds seeks by that row's place in the index: 0.1 ms anywhere.
- **A view's sort runs in the main process** with the collator
  (`placeInView`), over every row: 1.4 s by text at 280,000 rows, keys and
  sort. Below about 50,000 rows a sort by text fits in the quarter second.
- **A tag's page**: #improvement's first 200 rows in 35 ms, 304 KB.

## The target

- Opening a list reads its length and the rows in view: a number of rows
  independent of its length (the refactor plan's test).
- Scrolling reads the rows it reaches; a jump anywhere reads the rows there.
- A write that changes a long list reads again the rows on screen.
- Every list opens at any length, and every entry of a list can be reached.
- A short list reads and draws as today.

## 1. A statement takes its ids as one parameter

The statements that pass one parameter per id take a JSON array as one,
`IN (SELECT value FROM json_each(?))`, as most statements have since EA5:
the three that finish a list's rows, and a tag's delete (`deleteTag`, its
carriers into one `UPDATE` and into the filing's call). The others in that
shape take ids that stay few (a search's results, up to 1,000; a query's
values; a tag's fields), and take the same form when next touched. It goes
first: a fault at any speed.

## 2. A list read by window

`read_list(list, at, count)` answers a list's length, where the window
starts, and its rows, each with its facts (EA6). Every row of a window
carries them, so `ROW_FACTS_CAP` goes, and a row reads nothing for itself
as it mounts.

- **`list`** names a node's rows (with the Library's filter), a tag's rows, a
  References section (Mentioned in, Cloned in, Appears as a field, Unlinked
  mentions), a named section pointing at a row, or the Trash.
- **`at`** is an index (a jump), a row with a side (the rows after it or
  before it), or a row to centre on (a reveal).
- **A short list comes whole**: when the length fits the first window (500
  rows, the cap EA6 measured), the first read is the list, as today. A page
  of 67 rows makes the reads it makes now.

Each kind of list:

- **A node's rows in your order** read by the index on
  `placements(parent_id, position)`. A step past a row it holds seeks by
  that row's position, 0.1 ms anywhere. A jump counts its way in, up to
  58 ms at the end of 280,000 rows. The length counts the list, 16 ms at
  280,000. The rest of today's whole read is asked of the window's rows
  alone: the Library's orphan mark, the counts, the clone mark, the facts.
- **A node's rows in a view's order** (sorted, grouped, done tasks hidden):
  their order comes from a sort of every row, which no index gives. A long
  list's first sort is a whole run, and goes to the search thread (EA8's),
  so typing never waits for it. The main process keeps the order while the
  list shows, and each change set moves the rows it changed (Decide first
  1, answered).
- **A tag's rows**: every carrier, newest edit first, by window, its ids
  ordered first and its rows built for the window. 200 stops being the end.
- **References' sections and the named sections**: by window in SQL, in
  today's orders, each with its total. The slice of everything read
  (`paginate`) goes. **Unlinked mentions** stay a search of every text:
  their total needs each match's text (the name as a whole word, with no
  link to the node yet), so a window reads the matches' ids and texts, and
  builds rows for its own.
- **The Trash**: its entries by window, newest first, from the trash's
  index on `root_id`; whether a root is an entry of its own
  (`trashEntries`) is asked of the window's roots.
- **The Library's orphans** (its filter's rows, and their count in View…)
  are kept in the main process while the Library shows: the set made at
  its first ask, then each change set's places, links and tags re-tested,
  as EA8 keeps a search node's results. Today every Library read asks it of
  every row, 18 ms at 100k.

What a search node lists stays whole: its limit bounds it (200 by default,
1,000 at most), and so do Related's and Recent's.

## 3. The window holds a list as its length and its windows

- **`useList`**, where `useChildren` stood, gives a list as its length and
  the windows read: the view's window (the rows on screen and a margin
  read ahead) and a window around each pinned row (the focused row's, the
  dragged rows'). A window is a run of rows with the index of its first. A
  short list's one window is all of it.
- **Reads follow the view.** As the view nears a window's edge, the next
  rows are read past its last (or before its first) by key. A jump (the
  scrollbar dragged, Cmd+↑ or ↓ to an end, a reveal) reads by index or
  around a row, and windows far from the view and from every pin go.
- **`RowWindow` counts the list's length.** An index no window holds stands
  at a row's estimated height (24 px, measured heights kept) with nothing
  in it until its rows land. The virtualizer keeps its element as the
  count changes, so a long list never remounts its window.
- **`DataVersion` holds windows.** `shownRows` keeps each list's windows and
  length. A change set that names a list reads its windows again, each
  asked for by its first row, so rows inserted above it leave it as it was.
  A row named alone is read alone, as today. The edit log brings a read
  from before an edit up to it (P4's `reapply`) over windows.
- **P4's edits at the key over windows**, as its §9 put it ("§1's lists are
  read and changed through one interface, which EA10 implements over
  windows"). A rule sees the window holding its row, and whether that
  window reaches the list's start and end. An insert or a removal beyond
  every window moves the length, and the indexes after it. A rule whose
  row sits at a window's edge, with the list going on past it, returns
  null, and the gesture goes the main process's way, as one in a list a
  view orders does now.
- **The visible-rows model** (`RowsModel`): a list registers its windows'
  keys, where each starts, and its length. `known()`, `listedAfter` and
  `listedUnder` answer by position. A windowed page gives the row facts of
  its windows' rows (`entryRowFacts`). Today it gives every row's.
- **The window's check** (`useShownCheck`, under `ALEPH_VERIFY_CHANGES`)
  reads each window on screen again and compares it.

## 4. What reaches past the windows

- **The arrows.** The view's window reads ahead of the rows mounted, so ↑
  and ↓ always find their row. Held down, they read as the view moves.
- **Select All** on a long list holds "every row of this list" as its
  range, and rows show selected as they mount (D32). An action on it
  (delete, Move to…, copy, cut, Duplicate, the task cycle, indent, outdent)
  asks the main process for the range's rows in one call, then runs as it
  does now.
- **A drop.** Its targets are rows on screen. The row after its anchor comes
  from the view's window. Today it comes from the whole list's keys
  (`VisibleRow.listKeys`).
- **A reveal** (a link's place, Cmd+F, Go to, the caret after a move,
  `aleph:row-wanted`): the main process answers the row's index in its
  list. The window reads around it and scrolls there.
- **Tab under a closed row with a long list.** P4's read ahead stops at 500
  rows today (`READ_AHEAD_CAP`), and Tab there goes the main process's way.
  The read ahead brings that list's length, its last row, and whether the
  node is in it already, so the row lands last, at the key.

## 5. Where a list sits

- **At a page's level** (the page's rows, a tag's rows, References at a
  page's foot, the named sections under its title, the Trash): through a
  window, each list its own, as the page's rows are since VZ1. References'
  "Show more…" goes there: their entries scroll.
- **Inside an open row** (a row's own long list, References and named
  sections under a row, a day's References in the continuous calendar):
  its first 500 rows, then "Show 500 more" (Decide first 2, answered);
  References keep their "Show more…" of 20. VZ3 windows these lists later.
  A window there is VZ3's nested window, whose attempt stopped on a scroll
  that jumps to the top ([`virtualization.md`](./virtualization.md), VZ3's
  attempt).

## What you see

Every state, with its motion (`design-system.md`, Motion):

- **A long list opens** with the rows in view, and its scrollbar is the
  whole list's from the first frame. The view cross-fades in once they
  land, as every view does (D45, motion rule 2).
- **Scrolling** shows rows as their windows land, mostly before they reach
  the screen. A fast drag of the scrollbar can show the space blank for a
  frame or two; the rows then appear in place with no motion (rule 2: a
  list arriving puts its rows in place). A designed loading state comes
  only where EA15's budgets find a wait (your answer of 2026-10-24, the
  refactor plan's EA15).
- **A tag's page** lists every row carrying the tag, and its count is the
  whole count.
- **References at a page's foot** scroll through all their entries. Under a
  row, "Show more…" stays as it is.
- **The Trash** scrolls through every entry.
- **A selection** on rows that mount shows at once (D32), as on a windowed
  page now.
- **A long list open inside a row** (Decide first 2): lists of up to 500
  rows open as today. Past 500, the list's first 500 rows, then "Show 500
  more" at its end: References'
  "Show more…" button (`.references-load-more`), at the rows' indent, its
  hover's tint at once (rule 6). Pressed, the next rows appear under the
  last in place with no motion (rule 2) and the button sits at the new
  end; it goes once the list is whole. It is a stop for the arrows, and
  Enter or Space presses it.

## Tests

- **`list-window.test.ts`**: over the writer's walk (`org-writer.test.ts`'s
  workspaces), views set as it goes, every kind of list read by random
  windows (an index, a row and a side, a row to centre on) equals the same
  slice of its whole read, row for row with facts, and the same length.
  The orders a view keeps (Decide first 1) equal `placeInView`'s after
  every write. The Library's kept orphans equal `libraryOrphans`.
- **`statement-scans.test.ts`**: a window read scans no table whole; the
  length and a row's index read the list's own index range.
- **The limit**: a list of 33,000 rows opens; a tag on 33,000 rows is
  deleted.
- **A count**: opening the Library of the grown 100k workspace reads rows
  independent of its length, and scrolling to its end reads the windows it
  shows (the refactor plan's test), by the counters.
- **The window**: `held-list.test.ts` (windows: an edit inside one, before
  and after them, beyond them; a window read again by its first row with
  rows inserted above), `visible-rows.test.ts` (a length past the windows:
  `known()`, `listedAfter`), `row-window.test.ts`; P4's prediction
  (`outline-edit.test.ts`) walks a long list with a window over it.
- **e2e**: `windowed-outline.spec.ts` grows to a page of 40,000 rows, past
  the old limit: it opens; the scroll reaches its end; ↓ walks past a
  window's edge; Select All then Delete takes every row, and one undo brings
  them back; a drop lands; a reveal of a row far down scrolls to it; Enter
  on the last row answers at the key. A tag on 1,000 rows lists all of
  them; the Trash scrolls 600 entries; a long list open inside a row (Decide
  first 2). The window's check runs through all of it.
- **The probe** at the four sizes: the Library, a tag's page, a day, the
  Trash.

## Order

One PR, commits on main:

1. The plan, and the ledger's E18.
2. A statement takes its ids as one parameter (§1), with the limit's tests.
3. The main process's reads by window (§2), with `list-window.test.ts`; the
   facts' cap goes.
4. The order a view keeps, by Decide first 1.
5. The window's lists as windows (§3): `useList`, `DataVersion`,
   `RowWindow`, the model, P4's rules over windows.
6. What reaches past the windows (§4).
7. The lists at a page's level through windows, and the lists inside a row
   by Decide first 2 (§5).
8. The probe at the four sizes; the ledger (E18, E9's cap, the day's To
   check), the roadmap, the refactor plan's As built, the spec (a tag's
   page, References' paging), CLAUDE.md's paragraph on a list's rows, the
   backlog.

## Risks

- **A window differs from its slice of the whole list**: an order, a filter
  or a mark read another way. `list-window.test.ts` holds every kind over
  random walks, and the window's check compares each window on screen with
  a fresh read in every e2e run.
- **A window read again after an insert lands shifted**, and its rows seem
  to come and go. Windows are read again by their first row, so an insert
  above one shifts nothing in it, and the e2e spec inserts above the view.
- **The scroll jumps** as windows land (VZ3's finding: the virtualizer
  scrolls to its first offset when it attaches). The page's window keeps
  its virtualizer through every change of count, and the e2e spec drags
  the scrollbar.
- **An edit at the key lands out of place** at a window's edge. The rules
  return null where a neighbour is unknown, and P4's prediction walks a
  long list.
- **A copy of a whole long list** is large: the Library's 280,000 rows at a
  million blocks are tens of MB of text on the clipboard, read in one call.
  Measured in the stage.

## Decide first

Scales: a screen frame is 16 ms. A delay starts to feel slow around 100 ms.
Aleph's target is every gesture in a quarter of a second (250 ms) or less
at a million blocks.

### 1. A long list you've sorted or grouped

**What's decided.** How Aleph keeps the order of a long list that a view
sorts or groups (by name, by a field, by a time; done tasks hidden) once it
reads only the rows on screen. A window needs the whole list's order to know
which rows fall in it, and a sort reads every row.

**What you see.** Nothing changes until a sorted list is long. Evalspace's
Library holds 1,447 nodes, which sort by name in a few milliseconds. At 100k
blocks the Library holds 27,000 nodes, sorted by name in 0.14 s. At a
million blocks it holds about 280,000, sorted by name in 1.4 s. Below about
50,000 rows the two options look the same.

**A scenario.** At a million blocks you sort the Library by name and keep it
open beside a page you work on. Each row you tag is filed into the Library,
and the sorted list on screen changes.

| | Move just the rows that changed | Sort the list again |
|---|---|---|
| Opening the sorted Library at a million blocks | 1.4 s | 1.4 s |
| Scrolling it | a few ms for each 100 rows | the same |
| A change to it (a row filed, a rename) | shows in the same frame as today; under 1 ms of work | shows 1.4 s later, after every row is sorted again |
| Build | a keeper like the search nodes' since EA8: each write's change set moves the rows it changed, and a test holds the order to a fresh sort after every write of a random walk. About half a day. | the order held until a change touches the list. About an hour. |
| New ways to break | a write that changes a row's sort key without its change set naming it leaves the row out of place until the list is read again. The walk test and the window's check catch it. | the same, smaller |

Either way, opening a sorted list of 280,000 rows by name takes 1.4 s, past
the quarter second, on the search thread, so typing doesn't wait for it.
EA15's budgets give that wait a loading state if it stays.

**Recommended: move just the rows that changed.** With the other, each row
filed into a sorted Library at a million blocks takes over a second to
show, and sorts 280,000 rows again to get there. It also makes a sortable
table view cheap later (T8, parked), where sorting again would carry the
same wait into it.

**Your answer, 2026-10-27: move just the rows that changed.**

### 2. A long list open inside a row, until VZ3

**What's decided.** What a long list does when you open it in place under a
row, until VZ3. VZ3 is the stage that gives lists inside rows their own
scrolling window; the queue puts it after the phone's M6 and M7.

**What you see today.** A row opened in place draws every row under it.
500 rows take about a quarter of a second to open; 2,000 rows take 0.8 s
and 386 MB of memory; 5,000 rows take 2.1 s and 1 GB (VZ1's measures).
Past 32,764 rows the list doesn't open (§1). On its own page, the same list
draws only what's in view, at any length.

**A scenario.** ✅ Tasks › Done gains a dated row at each filing: 47 today.
At this pace it holds about 400 in a year and 2,000 in five. Opened in place
under ✅ Tasks, it draws them all.

| | Its first 500, then "Show 500 more" | VZ3 right after EA10 | Whole until VZ3 |
|---|---|---|---|
| Done at 2,000 rows, opened in place | 0.25 s, then a press for each 500 more | 0.1 s, and it scrolls | 0.8 s, 386 MB |
| A list of 33,000 rows inside a row | the same | the same | fails to open today; after §1 it opens, in a time that grows with its rows |
| Lists of up to 500 rows | as today | as today | as today |
| Build | a few hours: the button, and reads by window | VZ3's stage, starting with its open fault, the scroll that jumps to the top; lists inside rows stay whole until it lands | none |
| The queue | as it stands | VZ3 moves ahead of the phone's M6 and M7 | as it stands |

**Recommended: its first 500, then "Show 500 more".** It meets the target
now and keeps the queue's order. The button shows only on lists longer than
any in evalspace today, and VZ3 later gives them a window. It is the paging
you called acceptable on 2026-10-22 where nothing else can be had yet.

How each can break, and what each leaves for later: the button, where a
selection or a drag reaches past the rows shown (Select All covers the
rest, as on a long page; the e2e spec holds both), and VZ3 later removes
only the button, building on its reads by window. VZ3 first, by the scroll
jump that stopped it (a list scrolling inside a page that scrolls), which
the continuous calendar's probes catch, and the phone's stages start later.
Drawing them all adds no new fault, and leaves a list of 5,000 rows inside
a row at 2.1 s and 1 GB until VZ3.

**Your answer, 2026-10-27: its first 500, then "Show 500 more".**

## What it changes elsewhere

- `docs/efficiency-audit.md`: E18, a list past 32,764 rows, now; at the
  stage's end, E9's cap taken out and the day's To check answered.
- `docs/roadmap.md`: EA10 shipped, at the stage's end.
- `docs/spec.md`: a tag's page lists every row; References at a page's foot
  scroll; a long list inside a row, by the answer.
- `CLAUDE.md`: the write path's paragraph on a list's rows ("A list's rows
  bring what they draw") gains windows.

## As built (2026-10-27)

- **The ids as one parameter** (6ef3132b, §1). `batchUnlistedPlacements`,
  `batchTaggedCounts` and `batchPlaceCounts` take a list's ids as one JSON
  parameter (`json_each`), and `deleteTag` files its carriers as one array
  (`reconcileLibraryFilingOf`). `long-lists.test.ts` opens a list of 33,000
  rows and deletes a tag on 33,000; both failed before.
- **A node's rows by window** (33e6fc3f, §2). `read_children_windows`
  (`services/list-window.ts`) answers a list's length and a window of its
  rows, each finished as a whole read's rows are, every one with its facts.
  In your order a step past a row seeks to it on (parent, position, rowid),
  a reveal seeks both ways, and a jump counts its way in. The Library's
  orphan mark is asked of the window's rows.
- **The window holds a long list as its length and its runs** (e3bd8db0,
  §3 and §4). A list reads its first 500 rows (`LIST_FIRST_WINDOW`), and one
  that fits comes whole. A longer one is held as runs of rows
  (`lib/held-list.ts`): `RowWindow` counts its length, a row not yet read a
  24 px gap; the scroll reads 100 rows past the view (`READ_PAST_VIEW`) and
  lets go of rows 600 past it and the pinned rows (`HOLD_PAST_VIEW`). A
  landing reads each run again from its first row. An edit at the key lands
  in a run where its rows place it (`fitEdit`), and anywhere else goes the
  main process's way. Select All reads the rest first
  (`RowsModel.unfilled`). A long list open inside a row shows its first 500
  rows, then "Show 500 more" (`ShowMoreRows`, Decide first 2). A title's
  task count and the Library's orphan count are reads of their own. The
  window keeps its list's whole height, which stopped a jump to a long
  list's end landing a screen short, as VZ1's window did before its rows
  were measured.
- **A long sorted list's order kept** (daf2e2f4, Decide first 1).
  `services/list-kept.ts` sorts a list past its first window once, on the
  search thread (`sortWhole`, `search-runs.ts`), and keeps each row's
  placement, block and place in your order, its sort key read the first
  time a comparison needs it. Each change set moves the rows it changed: a
  row whose text, times, task, tags, fields or places changed, or that holds
  a value naming a node whose place or holders changed, leaves its place and
  goes back by a binary search; past 2,000 rows the change set lets the
  order go. A change to the view, to its fields' definitions or to their
  options lets it go too, and the next read sorts again. A call waits for
  the sorts it needs, then cuts all its windows at once
  (`readListWindows`). The Library's orphans are kept the same way. A
  window's rows are read by their placements' ids, and the rows a write
  changed by their blocks, on (block, parent): neither walks the list.
- **Lists of entries by window** (a8afc9a3, §2). `read_entries_windows`
  answers a tag's rows, Mentioned in, Appears as a field, a named section
  and Unlinked mentions, and `read_trash_windows` the Trash, each list read
  once for all the windows a call asks of it. Mentioned in pages in SQL. Appears as, the named sections and Unlinked mentions read
  their entries' places lightly and build rows for the window alone
  (`entryRows`). The Trash decides its entries lightly from every trashed
  block, since whether one is an entry reads the others, and builds the
  window's. The whole reads are built on the same reads, and a named
  section gives its first 500 entries with its total.
- **At a page's level, every entry** (574a095a, §5). A list of entries
  longer than its section's first page scrolls through a window
  (`useListWindow`, `EntriesWindow`): a tag's rows, with the whole count,
  Mentioned in, Appears as, Unlinked mentions, the named sections and the
  Trash. Under a row "Show more…" stays, and a tag's rows and the named
  sections gain it. The whole reads of a tag's rows and of the Trash went,
  their channels with them.
- **What reaches past the windows** (574a095a, 65b588b2, §4). A row wanted
  on screen that no window holds is read around and scrolled to
  (`readAround`); when the list changed while it was read, the list's own
  landing brings it, and the row is asked for again, three times at most. A
  closed row's list past 500 rows is read ahead as its first rows, its last,
  and whether the caret's row is in it already (`readLongAhead`): a Tab
  under it lands at the key in the first frame, the row last, and the list
  opens on its first rows, "Show more" for the rows between, and its end.
- **Found on the way** (4cbcddf0). `addTag` and the trash's writes replace a
  row (`INSERT OR REPLACE`), and SQLite fires the replaced row's delete
  triggers only with recursive triggers on: the kept counts (EA8) counted a
  row tagged again twice, and a tag's list showed an empty row past its
  last. Every connection that writes the index turns them on. The window
  walk found it under other seeds; `kept-counts.test.ts` holds both writes.
- **The tests**. `list-window.test.ts` holds every window of every kind of
  list to its slice of the whole read over the writer's walk, views set as
  it goes. `list-kept.test.ts` holds every kept order to the list sorted
  whole after each write of the walk, each sort answered late as the thread
  answers. `statement-scans.test.ts` holds the window reads and the
  keeper's to the rows they need, none walking the list. `held-list.test.ts`
  holds the runs' arithmetic, and `DataVersion.test.tsx` the landing and
  the long read ahead. `e2e/windowed-outline.spec.ts` runs at 400 and 1,200
  rows; `e2e/long-lists.spec.ts` lists a tag on 1,000 rows, scrolls the
  Trash's 600 entries, reveals a row far down a long page, shows a list of
  1,200 inside a row 500 at a time, and holds a Tab under a closed row of
  600 to its first frame.
- **Left for later**: VZ3 gives a list inside a row its own window, and
  takes the button. A sorted list's first sort, 1.4 s at 280,000 rows by
  text (Measured while planning), runs on the search thread, and the list
  shows once it lands; EA15's budgets decide whether that wait gets a
  loading state.

## Measured (2026-10-27)

The probe at the four sizes (`<size>-ea10` in `audit/results/`), run from
18:04 on a build kept apart from main as it stood after EA10, before S5: a
fresh copy of evalspace (5,909 blocks), and P4's grown workspaces (25,848,
51,358 and 102,418 blocks), with no History and no trash this time. It is
compared with P4's run of 2026-10-26 (`<size>-p4`), the last at every
gesture. EA8, EA9 and P5 shipped between the two runs, so a gesture this
stage didn't touch moved by theirs, and their plans give those numbers.
Counts are exact. Times move with the machine, and this run's reads are
cold, after a launch.

**The Library**:

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Felt | 404 → 415 ms | 527 → 448 ms | 743 → 442 ms | 851 → 594 ms |
| Rows read | 6,386 → 3,818 | 24,936 → 3,808 | 48,229 → 3,968 | 94,573 → 4,047 |
| Sent to the window | 980 → 432 KB | 4.7 MB → 446 KB | 9.4 MB → 451 KB | 18.8 MB → 466 KB |
| The main process's CPU | 57 → 56 ms | 225 → 74 ms | 442 → 102 ms | 844 → 162 ms |

- It reads its first 500 rows and its length at every size, each row with
  its facts. EA6's cap on a long list's facts is gone.
- **What still grows is its view's order.** The grown Library is sorted by
  date made, and its first read waits for a sort of every row on the search
  thread. The call takes 29 / 63 / 60 / 210 ms. At 100k its statements are
  47 ms of it, and the rest is mostly that sort, cold: the same sort of
  27,820 rows takes 43 ms in a script on a grown 100k workspace, warm. In
  proportion it takes about 0.4 s at a million blocks' 280,000 rows by a
  time, and 1.4 s by text (Measured while planning), off the main process.
- Its length, counted with the trash left out, takes 3 ms warm at 100k
  (31 ms in the probe, cold).

**A tag's page** (the grown workspaces' busiest tag):

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Felt | 346 → 276 ms | 312 → 270 ms | 455 → 268 ms | 386 → 311 ms |
| Components rendered | 12,472 → 2,581 | 11,813 → 2,493 | 11,743 → 2,697 | 11,739 → 2,685 |
| The window's CPU | 606 → 151 ms | 555 → 126 ms | 559 → 171 ms | 457 → 197 ms |
| Long tasks | 195 → 0 ms | 133 → 0 ms | 152 → 0 ms | 126 → 0 ms |
| Its rows' reads, in the main process | 12 → 31 ms | 38 → 78 ms | 146 → 101 ms | 105 → 238 ms |

- The page drew its first 200 rows and stopped there. It draws the rows on
  screen now, and every carrier can be reached.
- **Found: each window built every carrier.** A window's statement read
  every carrier's placement and two counts, then sorted them all to keep
  100 or 200: 8 µs a carrier, 35 ms a window of #bug's 4,522 rows at 100k
  in a script, and the page's open reads four windows. Fixed after the run
  (d4f38107), as §2 had it: the window's ids are ordered first and its rows
  alone are built, 18 to 23 ms a window there. The rest is the window's own
  rows, and no longer grows with the tag. The planner takes the carriers'
  kept count where it counted them again.
- **Left**: one open reads the first rows three times. The section reads
  its first 200 (`useBlocksByTag`), then its window reads the first 100
  twice and the next 100 once. Each read is about 20 ms at 100k since the
  fix, at any size of tag.

**A day** (the probe's day, the one holding the most rows): 33 calls at
every size, where 34. Its statements take 4 / 6 / 10 / 24 ms, and its
Unlinked mentions 1 ms at 100k. Its renders are as before: 642 / 833 /
1,078 / 1,584 components. What still grows:

- **Its rows.** The rows whose fields name the day are copied into every
  grown year, so its Appears as a field section lists 1, 5, 10 and 20 of
  them at the four sizes, each with its path. What the page draws grows
  with them. A real workspace has no such copies.
- **Its date values.** Appears as a field finds the date ranges that cover
  the day by testing every date value in the workspace: 3,287 at 100k, 2 to
  6 ms warm in a script. In the probe it took 16 ms on the day's open, and
  114 to 123 ms after a Tab or a paste on the day, cold, the statement run
  twice. It grows with the dates a workspace holds. Filed under
  Performance.

**The Trash**, at 6k alone: the grown workspaces had no trash in this run.

| 6k | Felt | Calls | Statements | Sent to the window | Components rendered |
|---|---|---|---|---|---|
| P4 → EA10 | 336 → 360 ms | 108 → 108 | 771 → 482 | 129 → 28 KB | 712 → 1,485 |

- Its 13 entries still read for themselves as they mount, eight calls
  each, as before EA10 (E9's Left).
- **What grew**: each entry renders about twice what it did (14 commits
  where 10, each entry's path three times where once), in the same felt
  time. The cause is to find (the ledger's To check).

**A list past 32,764 rows** (E18) is held by `long-lists.test.ts`. The
probe's lists stay far below it.
