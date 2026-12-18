# EA6 — Every write says what it changed

The efficiency refactor's fourth stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA6), taking E11,
E9, E10 and E2's whole lists of the ledger
([`docs/efficiency-audit.md`](../efficiency-audit.md)). Planned 2026-10-23,
from the probe's EA4 runs, a reading of the code and a spike of the
triggers.

## What the probe says

Calls and renders stay the same at every size; each call costs more as the
workspace grows, which EA5 takes. EA4's runs (2026-10-23), at 6k and 100k:

| Gesture | Calls | Round trips | Renders | Felt, 6k | Felt, 100k |
|---|---|---|---|---|---|
| A page (67 rows) | 507 | 22 | 3,676 | 0.36 s | 2.8 s |
| A tag's page (202 rows) | 1,645 | 223 | 13,100 to 14,500 | 0.74 s | 8.0 s |
| Cmd+Opt+→ | 2,401 | 364 | 17,600 | 1.0 s | 7.0 s |
| Cmd+Opt+← | 0 | 0 | 6,500 | 0.28 s | 0.28 s |
| Opening or closing one row | 0 | 0 | 1,257 | | |
| Undo | 218 / 362 | 71 / 101 | 2,069 / 6,070 | 0.83 s | 3.9 s |
| Restore | 148 / 159 | 44 / 55 | 1,668 / 1,743 | 1.0 s | 4.3 s |

- **A row reads for itself as it mounts** (E9). A page of 67 rows asks for
  each row's children (70 calls), reference count (67), fields (69, 144 KB),
  clone mark (67), places (67) and block (79), though its list brought the
  block, the counts and the clone mark already. A tag's page reads 996 KB of
  fields for 202 rows, most of them closed.
- **One row's change renders the whole page** (E10): every row reads the
  collapse context, and a collapse makes it new.
- **Refreshes of everything** (E11): an undo, a restore and a filed phone
  capture each read every list on screen again, 1.7 MB at 6k, and render
  every row that subscribes to anything.
- **Whole lists at every write** (E2): the tagged blocks for the links'
  tints, the file nodes, the clippings and the calendar's days, each read
  again 400 ms after every run of writes, whatever it changed.

Tonight's EA5 runs move the SQL times. The calls and renders above are
EA6's, and stay as they are until it lands.

## What changes

1. **Change sets**: each write names what it changed, recorded by
   temporary triggers in the main process, and every window hears it.
2. **The window lands change sets**: `DataVersion` maps them onto the
   topics it refreshes, in one place. The refreshes of everything go, and a
   caller says only how its edit lands.
3. **One read per list**: rows arrive with everything they draw, the open
   rows' own lists with them, and a row reads nothing as it mounts.
4. **A collapse renders its row**: the collapse state as a store each row
   subscribes to by its key.
5. **Counts kept by what changed**: a tag's carriers and a block's places.
6. **The checks**: `ALEPH_VERIFY_CHANGES`, in the main process and in the
   window.

Nothing the user sees changes, but for two things: a write made in another
window shows sooner, and rows paint with their counts and marks in their
first frame.

## 1. Change sets

The shared type comes first (`packages/shared`, rule §3), with `RowFacts`
and `LinkFacts` (§3):

```ts
/** What one or more writes changed (EA6). Ids by kind; readers read the rows by id. */
interface ChangeSet {
  seq: number              // one more for each change set the main process sends
  from: number[]           // the windows whose calls wrote; empty for the main process's own
  blocks: string[]         // a block's own row: text, kind, task, note, times
  lists: (string | null)[] // parents whose child lists or views changed
  places: string[]         // blocks whose places changed: a placement, a stand-in's rows
  tags: string[]           // blocks whose tags changed
  tagNames: string[]       // the tags they took or lost
  fields: string[]         // holders whose fields changed: a value, a binding, a hidden field
  refs: string[]           // blocks whose references changed: a link to them, a value naming them
  queries: string[]        // search nodes whose query changed
  globals: Array<'trash' | 'definitions' | 'tag-settings'>
  all?: true               // the index was built again: read everything
}
```

- **Recorded by temporary triggers**, as the org writer's are
  (`org-sync/org-writer.ts`, `WATCHED`): the same tables, with `block_links`
  (EA5) and `trash`, into `temp.change_set (kind, id)`. They name what a
  row's own columns can't: a stand-in's target when the stand-in's rows
  change (its `sole` link), a trashed block's parents (its placements), a
  value's holder. An update that changes no column names nothing (EA3).
- **Drained** at the end of every call that wrote (`invokeChannel`,
  `ipc/index.ts`), and in `notifyGraphChanged`'s microtask for writes made
  outside a call: a filed capture, History's restore, the writer's own.
  Each drain takes the next `seq`. `graph-changed` carries the change set to
  every window, and a call's answer carries `upTo`, the last `seq` its writes
  went out in, so the window lands its own edit with every change set up to
  it, whichever of the two messages arrives first.
- **The spike** (2026-10-23, a scratch script on the probe's sources, the
  writer's triggers on as in the app): the change-set triggers and a drain
  after every write add 4 to 25 µs to a write, at 6k, 25k and 100k alike,
  for a text, a link, a tag on and off, a move and a value, where the writes
  take 20 to 210 µs. A transaction writing 2,000 texts names 3,355 rows, and
  drains them with the writes in 0.3 s. A lookup in a trigger must use an
  index: the stand-in lookup left `block_links`' leading column out at
  first, and cost 294 µs a move at 25k.
- **A load names everything** (`all`): the open, the reload (LR1) and a
  rebuild build the index whole. EA11's reload applies the changed headings
  through the services, and the same triggers then name what it changed
  (Questions).

## 2. The window lands change sets

- **One map.** `DataVersion` keeps the change sets it hears, in `seq` order,
  and maps each kind onto its topics:

  | Kind | Lands as |
  |---|---|
  | `blocks` | `block:<id>`, and the rows on screen that show the block, read alone |
  | `lists` | `children:<id>`, read if on screen |
  | `places`, `refs` | the row facts (§3) of the blocks named; `references:<id>` |
  | `tags`, `tagNames` | `tags:<id>`, `properties:<id>`, `blocks-by-tag:<tag>` up the lineage, the row facts |
  | `fields` | `properties:<id>`, and the lists whose view shows a field of the holder |
  | `queries` | `search:<id>` |
  | `trash`, `definitions`, `tag-settings` | `trash`, `property-definitions`, the tag colours and lineage |
  | `all` | everything on screen, as a refresh of everything does today |

- **Landing.** The lists on screen that a landing names are read in one
  call per level (`getChildrenOf`), and every topic is notified in one
  commit, as U3a's bump does now. A row a change names is read alone and
  put into each list on screen that shows it; a list whose view sorts,
  filters or groups is read whole, since the change may move the row in it.
  Typing's save names its block, so its row and every other row showing
  the block read that one row, where each save read the parent's whole list.
- **Who lands.** The window's own edit lands in its caller's commit: the
  caller's `bump` takes every change set up to its call's `upTo`, with how
  its edit lands (the lists it opens, `still`, `swapped`, `travel`, and the
  caret's `afterNotify`). A change set no caller takes lands by itself once
  the window's writes pause for 100 ms, so a write fired with no bump still
  reaches the screen. Another window's change sets land once its writes
  pause for 50 ms, where today this window read everything again after
  300 ms; the editors not being typed in take the new text of the blocks
  named. A window showing a version in History keeps no change set: closing
  the version reads everything.
- **The refreshes of everything go**, site by site, about 55: undo and
  redo (`history-store.ts`, `land`, which lands its replay's change sets
  with the caret); `record.ts`'s eight (a trail's new path, dissolving a
  Library node, deleting, replacing and extending a tag, a field's default,
  promoting an ad-hoc key, adding to a tag's fields);
  some 25 field and property edits (`PropertyValueOutlineItem` 13,
  `usePropertyDefinitions` 4, `useTagProperties` 3, `PropertyField` 2,
  `DatePropertyValue`, `BindingRequiredWord`); a tag's task setting and its
  undo; another window's write; restore, delete for good and Empty trash;
  `OutlineItem`'s five, `canvasHooks`' two, `ConnectTool`, the tag title,
  other names, a delete, a paste's collapse states. History opened and
  closed keeps its refresh of everything, its reason written beside it:
  every list reads from the version.
- **Callers stop naming what changed.** 82 bumps in 32 files name it by
  hand: `touchesLibrary`, `touchesTags`, `touchesDefinitions`, typing's
  `block:` and `children:`, and the rest. The change set names it from the
  writes, so a caller keeps only how its edit lands. The class of bug the
  hand lists made goes with them: `useTags` "bumped only its own
  neighbours, so another rendering kept a removed tag"
  (`local-data-service.ts`, `touchesTags`).
- **The listeners of every write** (`GRAPH_CHANGED_TOPIC`, thirteen with
  `GRAPH_SETTLED_TOPIC`) take the kinds they show: the tag colours and
  lineage take `tag-settings` and tag blocks; the link tints, day years,
  file nodes and clippings become link facts (§3); the calendar's days take
  the lists under the calendar; the recent nodes take the blocks they list;
  Settings' default tag takes tag blocks and its storage takes file links;
  the inverse relations take their block's `refs`; the Graph takes `lists`,
  `refs` and `tags`. The search nodes on screen keep running at every
  change set until EA8, and Related at every pause until EA9.

## 3. One read per list

- **A list's rows bring what they draw** (`RowFacts`, a shared type): the
  reference count, the renderings, the places outside the Library and the
  clone mark (all there today), the child count, whether the row has fields
  and whether one holds a value, whether it can be ticked, its tags and its
  view's details (both there today). The reads that list rows bring them:
  a node's children, a search node's results, References' sections, a tag's
  page, the Library, a field's values.
- **The open rows come in the same read.** The read takes the rows the view
  holds open, and returns their lists and their fields with it, a level per
  statement, so a page and its open rows arrive in one call. A row that
  opens reads its list and fields in one call; Cmd+Opt+→ reads each level
  in one. A closed row reads neither: its child count and fields mark draw
  its bullet.
- **Link facts** (`LinkFacts`). What a link draws from its target (the tag
  that tints it, a file node's file, a clipping's quote mark, a day's year) comes with
  the list's read for the targets its rows link to, into one map the
  editors read. The tints' stylesheet draws from it, a rule for each target
  on screen. The four whole lists read after every write go: the tagged
  blocks, the file nodes, the clippings and the calendar's days. A pick in
  the @ menu adds its target's facts to the map, so a link made there draws
  its tint at once.
- **A row with no list reads for itself**, in one call: the hoisted title
  (R12 in the architecture audit), the pinned tree (R4), a preview.
- **Rule §10 holds**: one primitive reads its facts from its list wherever
  it renders; `row-consistency.spec.ts` keeps a row from a list and one
  that reads for itself alike.

## 4. A collapse renders its row

`CollapseContext` keeps its set and its commands, and adds a subscription
by key (`useSyncExternalStore`): a row reads `useCollapsed(key)`, and a
change notifies the keys it changed. The commands (toggle, `ensureExpanded`,
`setManyCollapsed`, `openKeys`) keep one identity, and no row renders when
another row opens. Opening a row renders it and the rows it shows; Cmd+Opt+←
renders the rows that close.

## 5. Counts kept by what changed

- **A tag's carriers**: `tag_carriers (tag_id, count)`, the live and placed
  blocks carrying the tag or a tag extending it. A change set's `tags`,
  `trash` and `places` adjust it up the lineage, a block with two tags of
  one lineage counted once; a change to the lineage counts its tags again.
  `batchTaggedCounts` reads it, where it counted every carrier at every list
  read (69 of a page's 132 SQL ms at 6k).
- **A block's places**: `block_places (block_id, places, filed)`, kept for
  the blocks a change set names in `places`, with an index on `places`, so
  the search's "in more than one place" reads a range of it, where it walks.
- **Both are the index's own**: a load fills them in one statement each, and
  `kept-index.test.ts` holds them equal to a rebuild's. Two migrations.

## 6. The checks

- **The main process**, with `ALEPH_VERIFY_CHANGES=1`, which the e2e
  harness sets beside `ALEPH_VERIFY_ORG_WRITES`: each call's change set is
  compared with a diff of the watched tables taken around it, mapped to
  kinds by plain code kept apart from the triggers. A row the change set
  misses is logged, and fails the spec.
- **The window**, with the same switch: once a landing settles, every list
  and row on screen is read again and compared with what it shows. A
  difference names the change set, and fails the spec. This holds the
  map's whole promise: a narrowed refresh shows what a refresh of
  everything would.

## Tests

- **`electron/main/change-sets.test.ts`**: the writer's random walk
  (`org-writer.test.ts`), each write's change set checked against a table
  diff; a write that changes nothing names nothing.
- **`src/contexts/DataVersion.test.tsx`**: a change set lands its lists and
  rows in one commit, with the caller's options; one no caller takes lands
  once the writes pause; another window's lands.
- **`e2e/reads-per-list.spec.ts`**, the stage's test, through the counters:
  a page of 10 rows and one of 100 make the same calls; an undo makes calls
  in proportion to what it changed; opening a row renders it and the rows
  it shows.
- **The counts**: a property test holds `tag_carriers` and `block_places`
  equal to the reads they replace over random writes.
- **The e2e suite with both checks on.** The window's check reads every list
  on screen again after each landing; on the suite's small workspaces that
  should add a few minutes to its 40, measured on its first run.

## Measured

The probe again at 6k, 25k, 50k and 100k, written into the ledger under
E9, E10, E11 and E2. The targets: a page and a tag's page in a handful of
calls, where they make 507 and 1,645; Cmd+Opt+→ in a few calls a level,
where it makes 2,401 in 364 round trips; opening a row renders it and its
rows, where it renders 1,257; an undo, a restore and a filed capture read
what they changed, where each reads every list on screen; typing reads no
list.

**Measured 2026-10-24**, the probe at 732d2c90 on EA4's four workspaces,
against EA5's runs (the ledger has the tables, under E9, E10 and E11):

- **A page** in 38 calls at every size, where it made 507, felt in 0.33 s
  at 100k where it took 1.71 s; **Home** in 35 where it made 166, 0.80 s
  where 2.66 s; **Tags** in 53 where 323. A tag's page still makes 1,641:
  its rows read for themselves.
- **Cmd+Opt+→** in 984 calls where it made 2,401, still in 363 round trips:
  the open rows' lists in the page's read are left.
- **Opening a row** renders 22 components where it rendered 1,257, closing
  one 11; Cmd+Opt+← 1,763 where 6,500.
- **An undo** in 31 calls at every size, where it made 218 to 362, felt in
  0.64 s at 100k where it took 2.98 s; a restore in 15 where 159, 0.81 s
  where 3.31 s; a filed capture in 9 calls and 22 renders, where it made
  597 and 5,698.
- **Typing** reads again the lists showing the typed row, whose rows carry
  their block now (4 list reads in a word): 13 calls where it made 22, and
  none of the whole lists the links draw from, 2.9 MB of them at 100k
  before. "Typing reads no list" is left: a row's block read alone would
  take it.
- **What grew**: the Library, whose read brings every row's facts, 0.82 to
  1.08 s at 100k (Question 4); and the write gestures' renders on the
  day, each write reading its References and Related again as new objects
  (2d5f845c, below).

**Measured again 2026-10-24**, with the questions' answers built (As built
§8), the probe at 4080f5cc on the same four workspaces (`<size>-ea6d`,
against the first run's; the ledger has them, under E9, E11 and E2):

- **A tag's page** in 39 calls and 18 round trips where it made 1,639 in
  223, 0.42 s at 100k where 0.65 s. **A day** in 34 calls at every size,
  where its References' entries made it 42 / 74 / 114 / 194 as the years
  grew.
- **Cmd+Opt+→** in 5 round trips where it took 363, its 976 calls the
  same; it renders 17,487 components where 13,474, its felt time the same.
  The ledger asks why.
- **A row's gestures** render a third to a half of what they rendered: at
  100k a new row 535 where 1,418, Tab 888 where 1,805, a typed word 84
  where 367, an undo 699 where 1,868. Tab and Shift+Tab are felt in their
  travel's half second at every size again, where the first build of §8
  took 1.1 s at 6k and 25k.
- **The Library** in 0.85 s at 100k where 1.06 s, its facts capped.
- **Found beside**: the graph's membership, read whole 400 ms after the
  caret settles in any row, 158 to 248 ms of the main process at 100k
  (the ledger's E16); and Tab moving its row only after three calls in
  turn, its first commit 55 ms after the counters' reset at 100k where 15
  at 6k (the ledger's To check). Neither is EA6's.

## Order

Seven commits, each with its tests, and the e2e suite after each from the
second, through a build kept apart (`E2E_APP`):

1. Change sets in the main process, with the main check.
2. The window lands them; the refreshes of everything go; the window's
   check.
3. Callers stop naming what changed.
4. One read per list, and link facts.
5. The collapse store.
6. The kept counts.
7. The probe, the ledger, the roadmap, the refactor plan's As built, the
   backlog.

## Limits

- A reload reads everything until EA11 (Questions).
- Search nodes on screen run at every change set until EA8, Related at
  every pause until EA9.
- Lists aren't windowed until EA10: the Library's rows come in one read,
  each with its facts.
- A connection that writes the index outside the session (the backlog
  script, History's version indexes) records no change sets, and needs
  none: the session reloads the backlog script's file (LR1), and a version
  is read-only.

## Questions

1. **The live reload's refresh.** The refactor plan lists the live reload
   among the refreshes of everything that go in EA6. Its index is built
   whole, so its change set can only name everything (`all`) until EA11
   applies the changed headings in place, when the same triggers name them.
   At 100k a reload spends 15.4 s building the index, then about 3 s and
   26,200 renders reading the screen again (EA4's run; EA5's statements and
   §3's reads cut the second). Recommended: keep the refresh of
   everything for the reload until EA11, its reason written beside it. The
   other way names the headings LR1's scan finds changed (`changedSections`)
   now, and leaves out what the load itself writes (the Library's filing,
   clone repairs), which the window's check would flag as misses.

   Your answer, 2026-10-23: kept until EA11. The reload's refresh of
   everything stays, its reason written beside it, and EA11's reload by
   heading names what it changed through the same triggers.

2. **The kept counts (§5), after EA5's follow-up.** §5 was for a tag's
   count of its carriers, run at every list read: 69 of a page's 132 SQL ms
   at 6k when it was planned. EA5's follow-up (f5069a30) took most of it: a
   list with no tag counts nothing now, and the Tags page's list counts in
   42 ms at 100k where it took 1.4 s. What §5 would still take is those
   42 ms on the Tags page, and the search's "in more than one place", which
   walks (EA8's). Its cost: two tables and the triggers that keep them,
   rested in a load and filled after it as the links' are, held to a
   rebuild by `kept-index.test.ts`. Recommended: leave §5 out of EA6, and
   weigh it again in EA8, where the search reads places, with EA6's probe
   numbers for the Tags page. The other way builds both tables as planned.

   Your answer, 2026-10-24: both tables in EA8, and EA6 closes without §5.
   EA8's search reads them: the places for "in more than one place", and a
   tag's count when it picks the clause to start from, which it counts up
   to a cap today. EA8 builds them: the Tags page's count would take about
   0.4 s at a million blocks by a straight line from its 42 ms at 100k,
   past the target.

3. **What a link draws from its target, at first paint.** A link draws its
   target's tint (its tags), a file node's chip, a clipping's quote mark
   and a day's year. This stage reads the four whole lists behind them only
   when a change set says they changed; the plan had each list's read
   bring its links' facts, so none is read whole. A chip, though, has to
   be one at the first paint of every surface that draws text with links:
   a node's rows, References, a search's results, a hoisted title, a
   field's values, Recent, quick capture, the pinned tree. Either every
   read that brings text brings its links' facts (some eleven reads), or the
   window keeps the small lists whole (the file nodes and the clippings,
   which hold files and quotes) and takes the tints from the reads, since a
   tint is a rule for each target on screen and the tagged blocks are the
   list that grows with the workspace (at a million blocks, a stylesheet of
   every tagged block). Recommended: the second, with a tint that comes a
   frame late on the few surfaces whose read brings none.

   Your answer, 2026-10-24: the tints from the reads. Each list's read
   brings the tints of its rows' links, the stylesheet holds a rule for
   each target on screen, and the whole list of tagged blocks goes. The
   file nodes, the clippings and the calendar's days stay whole lists, read
   when a change set names them: they grow with use and with time, and a
   chip, a quote mark and a year change a line's layout, so they draw at
   the first paint of every surface. A surface whose read brings no tints
   (a hoisted title, Recent) shows its tint a moment late.

4. **A long list's facts, until EA10.** A list's read brings the facts of
   every row it lists, and the Library lists 27,891 at 100k, where the
   window draws about 36: its read takes 180 ms more SQL, and the Library
   shows in 1.08 s where it took 0.82 s (0.74 where 0.64 s at 50k, alike
   at 6k). EA10 reads the rows in view, which ends it. Meanwhile, either
   the cost stays, written in the ledger, or a list's read brings the facts
   of its first rows only (a few hundred, more than a window shows), and a
   row past them reads its own as it mounts, as every row did before EA6.
   Recommended: the second, with the number measured; it keeps a page's
   gains and gives the Library back its 0.26 s.

   Your answer, 2026-10-24: the cap. A list's read brings the facts of its
   first rows, their number measured, and a row past them reads its own as
   it mounts; EA10's windows take the cap out.

5. **The open rows' reads** (asked 2026-10-24, while building §3's rest).
   Cmd+Opt+→ at 100k made 984 calls in 363 round trips, 0.92 s felt: the
   rows it opens read for themselves, a block 209 times, a list 173, whether
   one can be ticked 122, fields 106, tags 106, inverse relations 66, a
   tag's fields 61. §3 had the page's read take the rows the view holds open
   and bring their lists and fields, a level per statement. The other way
   batches the reads a commit's rows make into one message, for every read
   a row makes.

   Your answer, 2026-10-24: batch each turn's reads. The batch was there
   already (`aleph:invoke_many`, 2026-10-16) for a row's block, fields,
   counts and lists; an open row's own reads join it: its tags, whether it
   can be ticked, its inverse relations, its tags' fields, whether it is in
   the trash.

## As built

### 1. Change sets in the main process (2026-10-23)

- **Recorded by row, named at the drain** (`electron/main/change-sets.ts`).
  The triggers record what each written row names by its own columns, old
  and new, and two facts only the moment of the write knows: a block's
  first place or its last, and a tag block's name before a rename. The
  drain names what changed with them, from the index as the writes left
  it, one statement a kind: a value's holder; a trashed or restored block's
  parents, children, links, values and tags; a stand-in's target; what a
  block placed mentions; the rows holding a clipping's PDF; a tag's
  carriers, and those of every tag extending it, when its fields, lineage,
  name or task setting change; the lists whose view sorts, groups or shows
  by a definition that changed. The plan had the triggers look these up.
  At the drain the check holds the record against a diff row by row,
  exactly, and a trigger looks nothing up but the two facts.
- **The kinds**, beside the plan's: `refs` also names a file link's source,
  whose References list the PDF's clippings, and a binding's definition,
  whose References list its tags; `definitions` comes with a binding, since
  each definition carries its tags, and with a change to a search its
  values come from.
- **What a window shows**, read through the services the window calls,
  after each step of the writer's 19 cases and a 600-step walk, the
  writer's operations with the trash, lineage, task settings, queries,
  views, value removal and tag renames added (`change-sets.test.ts`;
  `ALEPH_WALK_STEPS` walks further, and 2,000 steps passed on two seeds):
  every difference is named by a kind that lands it. Four rules for the
  window's map came out of it, for the second commit: an entry
  (References, a tag's page, the Trash, inverse relations) shows its block
  by the block's own place and row, so an entry's `places` and `blocks`
  read its list again; a list whose view sorts, filters or groups is read
  whole when one of its rows is named; a list landing brings its open
  rows' lists, so what a row has from where it is (a day under the
  Calendar can't be ticked) comes with a list named above it; and a tag's
  task setting is read again on `definitions`, or a change to its fields'
  and options' rows.
- **`upTo`** on a call's answer waits for the second commit, where the
  window reads it.
- **The check** (`change-set-check.ts`) runs at every drain under
  `ALEPH_VERIFY_CHANGES=1`, against the tables as the drain before left
  them, so a write made outside a call is checked as one made in it. The
  e2e harness sets it and fails a spec on its log: the suite passed, 704
  specs, with it on, in 42.8 minutes.
- **A trigger's condition** holding an OR was spliced in unparenthesized:
  a block's kind changed twice before a drain recorded twice, and the
  second write failed on the table's key. Each condition is parenthesized,
  and the test changes a kind twice.

### 2. The window lands them (2026-10-24)

- **One map** (`src/lib/land-changes.ts`), a pure function `DataVersion`
  asks with what it shows: each list on screen with the blocks of its rows,
  each list of entries with the blocks it shows and the lists it read
  (`useShowBlocks`: References, a tag's page, inverse relations, the Trash,
  the pinned rows, Recent, a field's options, a tag's task rows, the kept
  trails), and every topic subscribed. Its rules are the change-set test's:
  a list on screen holding a row whose block a change set names, by any
  kind a row shows (`blocks`, `tags`, `places`, `refs`, `fields`), is read
  again, with `block:<id>` for the row's own reads; `tags:`, `properties:`,
  `references:`, `inverse:`, `blocks-by-tag:`, `search:` by their kinds;
  every row's fields, ticks and named sections on a definition or a tag
  setting; `trash`, `property-definitions`, `tag-settings` and `file-links`
  (a `refs` entry that is no id is a file link's path) for the rest. The
  rows on screen under a block whose places changed ask again whether they
  can be ticked (`can-tick:<id>`, a day can't be): the test's "a list
  landing brings its open rows' lists" in the form a window reads it now,
  since a row reads its tick for itself until §3.
- **The lineage in the main process.** The drain names the tags a tag whose
  carriers changed extends, and each one's tag block in `refs`, so a window
  lands a tag's page, row and References with no lineage of its own. The
  change-set test lost its carriers exemptions to hold it.
- **`upTo`.** Every answer is `{ value, upTo }`, `upTo` the last change set
  sent while its call ran, or null (`ipc/index.ts`). The preload's `invoke`
  keeps the bare value, for the specs and the probe; `lib/ipc.ts` reads the
  answer through `invokeAnswer` and keeps the highest `upTo` heard
  (`answeredUpTo`). A bump lands every change set heard, once the window has
  heard every one up to that (`whenHeard`, a second at most). Taking every
  change set heard, past the bump's own, lands them no later than they
  would, and needs no answer per call.
- **Who lands.** A bump lands the change sets with its own topics, its
  lists read in the same call, its caret after the notification. Two kinds
  of bump leave them: a side effect named by the service layer
  (`touchesLibrary`, `touchesTags`, `touchesDefinitions`, a task box's
  topics: `bridgeRefresh`, `alongside`), and a bump made inside an open
  history step (`historyStore.isBatching()`): `one-commit-edits.spec.ts`
  found a selection's delete painting its first row's removal a frame
  early, through `recordDeleteRendering`'s bump inside the step, and a
  merge through `maybeCollapseWrapper`'s. The step's closing bump lands
  them all. One no bump takes lands once this window's writes pause for
  100 ms; another window's once its pause for 50 ms, where a refresh of
  everything waited 300; neither while a step is open. The editors not
  being typed in take the text of the blocks another window's change sets
  name, where every editor took its text again.
- **A list's stash takes the version its notification leaves.** The map
  notifies the list of every parent a change set names, on screen or not;
  a list off screen read in the same landing as a new row's (Bravo one,
  back from the trash with its children) moved a version past its stash
  and read its rows a frame late (the merge's undo in
  `one-commit-edits.spec.ts`).
- **The refreshes of everything go.** `bump()` with no topics lands the
  change sets, where it read everything: undo and redo, `record.ts`'s
  eight, the field and property edits, a tag's task setting, restore,
  delete for good, Empty trash, the paste's collapse states, the rest of
  the 55 sites. `refreshEverything` is asked for by name where every list
  reads elsewhere: History opened and closed. A reload's change set names
  everything (question 1), so the reload's message no longer bumps.
- **The listeners of every write** take what they show: the tag colours,
  lineage, a tag's child tag, task rows and inherited fields
  (`useWriteFresh`) take the tags' settings and the definitions; Settings'
  default tag the tags' settings, and Storage the file links; Recent the
  blocks it lists; the inverse relations `inverse:<id>`, and the
  definitions for whether any section is named; the Trash, the field
  picker, the tag schemas and a tag's fields, the definitions, a field's
  options, the kept trails (`trails`, any question written) and a trail
  their topics, where they read again at every refresh of everything. Left
  for §3 at every write: the link tints, the file nodes, the day years and
  the calendar's days, which link facts replace (the days' read names no
  year, so a month made in a year shown names no list it holds). The Graph
  keeps its pause (EA14), the search nodes every change set (EA8), Related
  every pause (EA9); unlinked mentions, a search of every text that the
  refreshes of everything kept current, read again at every pause too.
- **Rows named are read with their lists** in this commit: a row read alone
  needs its whole row (the Library's orphan mark, its place in a view),
  which §3's row facts bring. Typing's save reads its list, as it did.
- **The window's check** (`lib/shown-check.ts`), under the same switch: the
  hooks register what they show with the read that shows it fresh (lists,
  a row's counts, a block, its tags, fields and tick, References, a tag's
  page, inverse relations, the Trash, the pinned rows, the definitions, the
  tag colours and settings, a field's options, trails, a row under its
  parent). Once a landing has notified, no call is out and 300 ms pass, it
  reads them all; a difference that holds through a second quiet moment
  with nothing landed goes to `window-change-misses.log`, which fails the
  spec. Left out: Recent (its order is the walk log's), search results,
  Related, unlinked mentions, the Graph. Proven on a broken map (the rows'
  own topics left out): a link written with no bump of its own was named
  at once, the target's reference count and the edited block. Callers
  still name their topics until the third commit, so until then the check
  sees a gap of the map only where no caller names what it needs.

### 3. Callers stop naming what changed (2026-10-24)

- **91 bumps in 36 files named topics by hand; 10 do now**, each a list a
  row opens in the same commit, which no change set can know is about to
  mount (with the Graph's own topic and the travel topic besides): Enter
  into a closed row, a search turned plain, Tab under a tag's
  template, a selection's indent targets, a drop's host, a first child, a
  tag's new container, a new day and its month, the PDF host a clipping
  opens. A caller keeps how its edit lands: those lists, `still`,
  `swapped`, `travel` and its caret.
- **A bump inside an open history step lands when the step closes**,
  merged with every other made in it (its lists, `still`, `swapped`, its
  caret), where the second commit had it refresh only what it named: the
  split's `still`, the paste's rows, each row of a selection's delete,
  `maybeCollapseWrapper`'s swap all lived inside their steps, and with
  their topics gone they would have waited for the pause. The history
  store says when a step closes (`onStepClosed`), and `DataVersion` holds
  the step's bumps until then.
- **The service layer names nothing**: `touchesLibrary`, `touchesTags` and
  `touchesDefinitions` go, with the task box's, the trash's and the record
  helpers' topic bumps (a delete's, a pin's, a convert to clone's, the
  recorded placement's), and `bridgeRefresh`. Those helpers' bumps had
  landed the change sets before their callers' own bumps in the second
  commit: a wrapper turning into a clone swapped without its `swapped`, so
  its row would have faded out and in. The edits whose callers bumped
  nothing land at their end now: a tick (`useTaskActions`), a selection's
  ticks, a tag's task setting, an attachment's rename.
- **Quick capture's draft names its own writes**: its answers never reach
  the main process, so no change set comes for them.
- **What went with them**: the pinned topic and the tag colours' topic,
  whose landings come from their change sets; the parents threaded through
  only for the bumps (the editor's, the pills' auto-rename, the View panel,
  chip and page button, the block menu, the link label), and a delete's
  tags.

### 4. One read per list: the row facts, and the whole lists by kind (2026-10-24)

The first part of §3; what is left of it closes this section.

- **Row facts** (`RowFacts`, `electron/main/services/row-facts.ts`): the
  places an edit reaches and the fields, `none`, `shown` or `held`, on
  every row `finishRows` gives (a node's children, a row under its parent,
  References' sections, inverse relations, unlinked mentions, the pinned
  rows), held to `getPlaceCount` and to what a bullet reads of
  `getBlockProperties` by `row-facts.test.ts`, over the writer's cases and
  300 walk steps. References' sections and unlinked mentions count them and
  drop them as they assemble their entries, with the clone mark and the
  whole block a row would need with them, so their entries read for
  themselves (the probe, below). A row that carries them reads none of its
  four counts and none of its fields as it mounts: five calls a row fewer,
  and the fields' bytes (144 KB for a page of 67 rows in EA4's run). The landing reads the
  list again when they change, since every kind they follow is a row's
  (`lib/land-changes.ts`). Rows built elsewhere (a search's results, a tag's
  page) read for themselves, as before.
- **The four whole lists the links draw from** are read again only when a
  change set says they changed, where they were read after every run of
  writes: the tagged blocks by a tag taken or lost, or the trash; the file
  nodes by a file link, or one of them; the clippings by `clippings`, a new
  global of the drain (a quote made, placed, trashed or restored, whose id
  no window has yet), or one of them; the calendar's days by a list of the
  Calendar, its years and months, which the days' read names, or one of
  them. The change-set test holds each list to those rules, with what the
  window knew before the write. Typing reads none of them.
- **A closed row reads no list, and a listed row no block**: the facts
  carry its rows' count and its tasks' (done and in all, a view hiding done
  tasks counted as its list is), held to `getChildren` and `countTasks` by
  `row-facts.test.ts`. A closed row its list brought draws its bullet and
  its "2/5" from them, and from them while its rows load once it opens; a
  tag, its Fields and Template, a drawn Template and a search node read
  theirs as before. The merge and Shift+Enter, which use the rows, read
  them first when the row hasn't. A row its list brought reads its block
  from its list's copy (`useBlock`, off), which the landing keeps current.
  With the counts and fields above, a closed row of a page reads nothing
  as it mounts, where it made seven calls. A closed row an edit opens
  inside its step (each target of a selection's Tab) starts its list then:
  it waits for the step's landing, which reads it with the edit's other
  lists, and reads for itself only when no landing does
  (`selection.spec.ts` saw a row move a row's height when it read alone). The third commit's search missed
  three bumps whose topics were computed (Shift+Enter, Tab, an attachment
  from the menu): each names only the list it opens now.
- **What the facts made the landing name** (found by the window's check
  in the e2e suite, then held by the change-set test, whose rows now carry
  their facts): a row's facts count its own list, so a list named reads
  again the lists holding its row (a row added under a tag's Fields); a
  task's box names its parents' lists, whose rows count their tasks; a
  definition trashed or restored names its holders' fields and the tags
  binding it, whose carriers' fields followed it. And a list's row carries
  the whole block, as `getBlock` reads it (its other names, a clipping's
  place and PDF), since a row its list brought reads none of its own: a
  clipping's page mark had gone. The calendar's days come by a drain
  global, `days`, like the clippings: a month or a year with no day yet is
  in no read of the days, and 2,000 walk steps found one.
- **Left for the rest of §3**: whether a row can be ticked (read only by an
  open row's fields table), the open rows' lists in the page's read, and
  the link facts, which replace the four whole lists with the facts of the
  links on screen.

### 5. The collapse store (2026-10-24)

- **A row reads its own key** (`useCollapsed`, through `useBlockCollapse`),
  by `useSyncExternalStore` on a subscription per key, and a change
  notifies the keys it changed: a toggle its one, `setManyCollapsed` those
  it moved, `ensureExpanded` none when the key was open already. The
  provider's value keeps one identity for its life, where a new one at each
  change ran every row. A row's figures read their keys together
  (`useCollapsedKeys`); the pinned tree reads its own; the drag, the
  clipboard and the level keys read at the moment they act, which the
  stable commands serve. `CollapseContext.test.tsx` holds that opening one
  row renders it and no other, and that the commands keep their identity.

### 7. The probe, and what it found (2026-10-24)

- **The probe** ran at 732d2c90 on EA4's four workspaces (Measured, above;
  the ledger's E9, E10 and E11). Its one fault came from its script: zsh
  passed the four sizes as one folder's name, and the run was started
  again on the same build.
- **References and Related read again as they were render nothing**
  (2d5f845c). A write under a node reads its References and Related again,
  since both leave out what sits under the node, and each read came back
  as new objects: every entry and its path rendered, and the refresh's
  landing moved every row that travels. On the probe's day, whose
  References list 20 entries at 100k, a new row rendered 2,154 components
  where EA5 rendered 751. A read that finds the lists as they were keeps
  them now (`useBlockReferences.test.tsx`), and Related keeps its list the
  same way. Measured again at 100k on a build with it (`100k-ea6b`): a new
  row renders 1,418, three rows pasted 4,350, an undo 1,868 where 2,605.
- **What still renders**: the bumps that ask References and Related for
  their reads render each section's entries once, 20 at 100k, three or
  four times for a write under the day, once at the pause for a typed word
  (367 renders where EA5 rendered 106). Commit 2 had References follow the
  pause for its unlinked mentions, a search of every text that no change
  set can name. The felt times are EA5's.
- **Not done**: Question 4's cap on a long list's facts, the entries of
  References and unlinked mentions bringing theirs, the sections' entries
  rendering only when they change, the open rows' lists in the page's
  read, and Questions 2 and 3. EA6 stays open in the roadmap until they
  are answered or built.


### 8. The questions' answers, and the rest of §3 (2026-10-24)

- **The kept counts go to EA8** (Question 2): the refactor plan's EA8 holds
  both tables, and EA6 builds neither.
- **A long list's facts** (Question 4, bb7f014e): a list's read gives its
  facts to its first 500 rows in the order its view shows them
  (`ROW_FACTS_CAP`, by the ranks `placeInView` gives), and a row past them
  reads its own as it mounts. On the 100k workspace, by a script: the facts
  cost 0.37 ms for 100 rows, 1.7 ms for 500, 3.8 ms for 1,000 and 167 ms for
  the Library's 27,891, and the Library's read takes 333 ms where it took
  493.
- **An entry is a row** (ba2e1152): References' sections, inverse
  relations, unlinked mentions, Related and a tag's page make their rows
  what a node's own list makes them (`completeRows`): each block whole, its
  tags, renderings and placement mark, then the counts, clone mark and
  facts, in one batch a list. A "Cloned in" entry carries its parent as
  such a row. A search clause's target keeps a row that reads its own,
  since nothing lands on it. `row-facts.test.ts` holds every entry to the
  reads its row would make, and `change-sets.test.ts` each entry's row to
  the kinds that land it.
- **A search's results read their own facts until EA8.** ba2e1152 completed
  them too, and the probe priced it (`<size>-ea6c`): every search node on
  screen runs again at every change set until EA8, a save while typing
  included, and listing up to 1,000 rows each (200 by default), it made
  each write cost every row it lists. The cost stood on what a real outline
  can put on screen, any number of search nodes at their limit, so the
  window's search went back to its rows reading their facts as they mount,
  once; EA8 lands a search's change in place, where its rows can come whole.
- **A link's tint comes with its row's read** (Question 3, 03daa5bc,
  1096d8ec). Each row's facts carry the nodes its text links to, with their
  tags (`RowFacts.links`), null for one in the trash or gone; each row holds
  them while it shows (`lib/link-tags.ts`), and the stylesheet names the
  nodes held. The map reads a list again, or a list of entries, whose rows
  link to a node retagged, trashed or restored (`relinkedBy`), and drops a
  read-ahead holding such a row. A link no row holds has its node's tags
  read once it shows (`LinkTints` watches the document, `get_link_tags`),
  and again when a change set names that node (`tags:<id>`, `trash`); a pick
  in the @ menu brings its node's own. `list_tagged_blocks` and the whole
  list's stylesheet went. The change-set test found the restore: a row's
  facts left out a target in the trash, so no window knew to read the row
  again when it came back. `e2e/link-tints.spec.ts` holds the first paint,
  a tag taken and lost, a trash and a restore, and a row past the first
  500; with the map's rule and the read for unheld links switched off,
  three of its four cases fail.
- **An open row's own reads join the batch** (Question 5, ea94771e): its
  tags, whether it can be ticked, its inverse relations, its tags' fields
  and whether it is in the trash, beside the block, fields, counts and
  lists the batch carried since 2026-10-16.
- **An entry renders again only when it changed** (f1bf6347): a list of
  entries read again keeps the object of every entry as it was
  (`keepUnchanged`, `keepUnchangedReferences`), in References, unlinked
  mentions, Related, a tag's page and inverse relations, and the entry
  components are memoized on it, their siblings compared by their places.
- **A row a change set names is read alone** (144d2562): the landing reads
  it (`getChildUnder`) and puts it into its list as shown, where no view
  orders the list, no block shows in it twice, and it is neither the roots
  nor the Library; typing's save reads no list. A list named, one a view
  orders, or one whose rows link to a node retagged, trashed or restored is
  read whole. A row its list brought without facts stays without them.
- **A row's gestures answer at once, and land once** (your rule of
  2026-10-24: "basic interaction with a row (tab, shift+tab, typing, etc.)
  MUST always feel instantaneous"). The probe found Tab and Shift+Tab felt
  in 1.1 s at 6k and 25k where they took 0.5 s: References, its entries now
  carrying their facts, read an entry changed by the edit and landed it with
  a second row travel, so every row measured and sprang again after the
  edit's own commit. References lands with travel only when an entry
  comes, goes or moves; an entry changed in place lands still. The probe
  now records each gesture's first and last commit beside its felt time,
  so a row's answer and anything landing after it show as numbers.
- **Not done**: whether a row can be ticked joining its facts, which
  Question 5's answer named. Its reads cross with the batch now, and as a
  fact it would need the landing to read a list again for a row's place
  and for the tags' task settings.
