# EA11 — A reload that takes what changed

The efficiency refactor's eleventh stage, after S5
([`efficiency-refactor.md`](./efficiency-refactor.md), EA11). It takes E8,
a change from outside rebuilds the whole index, and E14, a new build
rebuilds the whole index (`docs/efficiency-audit.md`), with what EA6 left
for it: the reload's refresh of everything (E11, "a live reload's kept until
EA11"). EA12 reloads the folder's changed files by the path this stage
builds, and EA13 applies another device's operations through it. Size L.
No migration.

**Status: planned 2026-10-28. Decide first answered the same day, as
recommended** (at the end): a load version decides whether a new build
rebuilds, and the rebuild it calls for runs in the background.

## The problem

**An edit from outside rebuilds the whole index.** A watch on the folder
notices the file changed (LR1), and `reloadFromFile`
(`workspace-session.ts`) closes the index and builds a new one from the
whole text, beside it (`openWorkspaceIndex` with `rebuild`). Then every
window reads everything it shows (`sendEverything`). The probe's one-word
edit to a page's heading (`<size>-ea10`, 2026-10-27):

| A live reload | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Felt | 4.4 s | 8.2 s | 12.6 s | 22.5 s |
| Main process busy | 4.4 s | 15.8 s | 21.2 s | 22.5 s |

At 6k the rebuild itself takes 749 ms; the rest is the windows reading
everything again, Related's three reads alone 1.6 s. Every `pnpm backlog
apply` is such an edit, and so is a change iCloud brings from another Mac,
a `git pull`, and Emacs.

**A file changed while Aleph was closed rebuilds too**, at the launch
(`openWorkspaceIndex`, the record's hash differs).

**A new build rebuilds the whole index.** The record names the build that
loaded the index, as the hash of the main process's bundle
(`buildStamp`); any change to it rebuilds every workspace at its next open:

| The first open after a new build, busy | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Rebuilt (`<size>-ea10`) | 5.1 s | 4.7 s | 8.5 s | 17.3 s |
| Kept (E14, 2026-10-22) | 2.2 s | 2.8 s | 3.2 s | 5.5 s |

About three minutes at a million blocks. Last month, 288 commits changed
the main process; 57 of them touched the loader.

## The target

- **An edit from outside of one heading** runs statements in proportion to
  the headings it changed, with no statement that reads a whole table, and
  every window reads only what the change set names. Until EA12, the file
  is still read and scanned whole, in JavaScript: measured at the four
  sizes, and bounded by EA12's files.
- **A new build** opens the kept index as a launch with no new build does.
  A build that changes what a load builds opens it too, and rebuilds behind
  the window.

## 1. The reload by heading

### What changed

The reload compares two texts by heading: the one the index holds, and the
one it is to hold. `changedSections(scanSections(before),
scanSections(after))` (`packages/org/src/sections.ts`, H1) names each block
whose own lines (its heading, drawer and note) or list of children changed,
came or went.

- **Before** is the text Aleph last wrote (`lastWritten`) when nothing is
  pending, and a full render of the index when Aleph holds an unsaved edit
  (the merge's `ours`). At a launch it is a full render of the kept index
  (1.3 s at 100k, E1, where the rebuild takes 17 s).
- **After** is the file, or LR1's merge of it with the unsaved edit, as
  today.
- **The trash file** is compared the same way, entry by entry.

### One walk, written two ways

The loader reads the parsed text in three walks: the definitions under
Properties, the tags' bindings under Tags, and the tree
(`org-sync/load.ts`). Each heading's rows come out of one place in them:
its block, tags, fields and values, hidden fields, view, query or trail,
its tag settings, and its placement under its parent at its position.

The walks gain a filter. A full load writes every heading's rows, as
today. A reload walks the whole parsed text in memory, as a load does,
keeping the parent stack, the positions, the calendar's dates and the ids
already seen. It writes:

- **a block's own rows** when its own lines changed or it is new, after
  deleting the ones it had;
- **the placements under a parent** when its list of children changed, all
  of them, at the positions a load gives, each keeping its id when the same
  block sat under the same parent (the windows key rows by it, as the
  rebuild keeps them, LR1);
- **nothing for a block that went** but the deletion of its rows and
  places.

One loader reads a heading for both, so the reload can't read a heading
differently from a load (rule §10, at the data layer). A heading with no
id, or a copy of one already read, gets a fresh id in both, by the same
order.

**A change to the schema** reaches further, as the same change made in
Aleph does. A definition renamed, added or gone reloads the blocks whose
drawer keys name the old or the new name, since a key resolves by name. A
tag renamed or given new bindings reloads the bindings of that tag, and its
carriers take the passes below. The cost follows the field's holders or the
tag's carriers, as `renameTag` and `addTagProperty` pay.

### The passes, over what the walk touched

A load runs its repair passes over the whole index
(`runRepairPasses`). The reload runs each over what it touched: the blocks
it wrote, the parents whose lists it wrote, the blocks that went, and the
blocks their texts and values link to. Most passes have a per-block form
already, the one a service runs after its own write:

| Pass | Over |
|---|---|
| 1, a heading back from the trash | the blocks written |
| 1a–1b, extends, child tag, task setting; 3b, containers; 3b', colours | the tags whose heading or containers changed |
| 2–3, template copies with no source, empty ones | the blocks written |
| 4, the template broadcast | a tag whose Template changed, to its carriers; a block that gained a tag, its own copies (`seedLineageTemplates`, as `addTag`) |
| 5–6, link targets with no heading | the targets of the texts and values written, and the blocks that went |
| 8, each field row's source; 8b, task fields | the blocks written, and the carriers of a tag whose bindings or task setting changed |
| 10, a block twice under one parent | the lists written |
| 12–13, schema and calendar blocks out of the Library | the blocks written |
| 13b, the calendar in date order | the calendar's lists written |
| 13c, the clone repairs | the blocks and lists written |
| 14a, date values | the values written |
| 15, the Library's filing | `reconcileLibraryFilingOf` over the blocks written, their children before and after, and the blocks that went |
| 16, what the trash holds | from the entries the reload touched |

The links, the kept counts and the full-text index follow by their
triggers, as for any write.

### Through the session's triggers

The reload writes the open index in one transaction, with every trigger
the session installs on: the writer's, the change sets', the links', the
counts' and the full-text index's. So:

- **The windows hear a change set** naming what the reload changed, and
  land it like any write (EA6): `sendEverything` goes from the reload.
  `aleph:workspace-reloaded` stays, for the editors, the undo steps and the
  toast (LR1).
- **The search nodes, the long lists and the semantic index** keep up
  from the same change set (EA8, EA10, EA9), and their caches stay. The
  workers' connections see the commit; nothing reopens.
- **The next save writes back what the passes changed** (an id for a new
  heading, a tag's colour), as the rebuild's write did. A save with
  nothing to change writes nothing (EA3).
- **No index is closed or opened.** An index that can't take the text (a
  parse that throws) is left as it was, as today.

### When it rebuilds

A text the reload can't make exactly rebuilds, as today, in front: the
reason goes to the log, and the property test (Tests) names each case. The
cases expected: an anchor's heading gone, and a trash file another writer
changed in a way its entries can't say (EA13's case). The plan is that a
rebuild after an edit from outside is rare enough to stay in front: in the
background, the window's saves would meet a file holding an edit the index
lacks.

## 2. A new build keeps the index

Your answer of 2026-10-28 (Decide first).

### The load version

`LOAD_VERSION` (`org-sync/load-version.ts`), a number raised by the commit
that changes what a load builds from a given file: a pass added or fixed, a
parser change, a migration that adds what the load fills. The record keeps
the version that built the index where it kept the build (`build`, as
`load:<n>`), and an open compares it: the same, the kept index stands; a
different one, the background rebuild below. History's commits keep naming
the build.

**The guard**, `load-version.test.ts`: it loads a fixed set of files (the
loader tests' sources, every kind of heading in them) into a fresh index,
and compares a digest of every table, ids and times a load mints left out,
with the one written beside the version. A change to what they load into,
with the version unraised, fails and names both. Raising the version
records the new digest.

A migration now carries the index's rows forward, or raises the version
(the spec's §18.2 says a new build rebuilds every index, so a migration
never had to): the guard catches one whose rows differ from a load's.

### The rebuild in the background

When the version differs, the window opens on the kept index, migrated, as
any open does, and:

1. **A worker thread builds a fresh index** from the file as it reads now,
   into `index.db.new`, with what a load can't rebuild read from the kept
   index first (positions, widths, placement ids, the calendar's own
   days), as the rebuild does in front today.
2. **The session goes on** on the kept index: edits save, and an edit from
   outside reloads by heading, as above.
3. **When the worker is done**, the main process saves what is pending,
   then brings the fresh index from the text it loaded to the file now, by
   the reload by heading, with the positions, widths and placement ids made
   meanwhile.
4. **The swap**: the kept index closes, the fresh one takes its name and
   opens, the session's triggers and caches start again (the path a reload
   takes today), every window hears one change set naming everything, and
   what the new rules changed is written to the file.

A quit before the swap leaves the kept index, and the next open starts the
build again. Two indexes are on disk while the worker runs.

## What you see

- **An edit from outside**: the rows it changed take their new text in
  place, within the 300 ms of quiet the watch waits for, with no stall
  after it. The toast says so, as today. No motion is new: a row whose text
  changes takes none, and a row added or gone arrives or leaves as a row
  moved by another tab does (LR1, design system Motion).
- **A new build**: the window opens as fast as a launch with no new build.
  When the load's rules changed, a core works behind it for the rebuild's
  length (seconds at evalspace's size, about three minutes at a million
  blocks), and what the new rules repair appears once it is done, as an
  edit from outside does. Nothing on screen says it runs: the work has no
  effect you wait for. The log says when it started and swapped.

## Tests

- **`kept-index.test.ts` gains the reload's property**: over random edits
  from outside, a reload by heading leaves the index equal to a full load
  of the new text (the snapshot it compares already, and a full render),
  across seeds. The edits: a heading's text, a note, a heading added with
  an id and without one, one deleted, a subtree moved, one copied with its
  ids, a tag added, taken off, renamed, a field's value changed, a
  definition renamed, a tag's Fields and Template changed, a day typed in
  Emacs, a link line added and taken off, a heading put back from the
  trash. And each again with an unsaved edit in the session, through the
  merge.
- **Statements**: a one-word edit on a grown workspace runs statements
  independent of its size, and none reads a whole table
  (`statement-scans.test.ts`'s rule).
- **The windows**: `ALEPH_VERIFY_CHANGES` holds the reload's change set to
  what a window shows, as it holds every write's.
- **A check in the e2e harness**: `ALEPH_VERIFY_RELOAD` builds a fresh index
  from the file after each reload and logs any difference, as
  `ALEPH_VERIFY_ORG_WRITES` does for the saves.
- **The guard** (above).
- **The background rebuild**: edits made while the worker builds survive
  the swap, an edit from outside during it too; a quit before the swap
  leaves the kept index; the swapped index equals a rebuild.
- **`live-reload.spec.ts`** as it is: the caret stays, the toast shows, an
  undo never reverts an edit made outside.
- **The probe**, `<size>-ea11` at the four sizes: a live reload, and a new
  open after a build that kept the load version and one that raised it.

## Order

1. **The load version, the guard, and the open that keeps the index.** A
   raised version rebuilds in front until step 5.
2. **One walk, written two ways**: the filter in the loader's walks, with
   no change to a full load (every loader test passes as it is).
3. **The reload by heading**, its passes over what it touched, the
   property test, and the launch's file changed while Aleph was closed.
4. **Through the session's triggers**: the change set, and
   `sendEverything` gone from the reload; `ALEPH_VERIFY_RELOAD`.
5. **The background rebuild** for a raised version.
6. **The probe, and the docs.**

## Risks

- **The reload drifts from a load.** Held by the property test over random
  edits, and by the e2e harness's check after every reload.
- **A loader change ships without its version raised**, in a case the
  guard's files don't hold: the kept index differs from a rebuild until the
  next raise, or File › Rebuild Index. The guard's files grow with the
  loader's tests.
- **The swap loses an edit made during the background build.** The catch-up
  saves first and applies the text since; a test edits during the build.
- **A pass's per-block form drifts from its whole one.** Both run in the
  property test: the whole one in the full load, the per-block one in the
  reload.
- **The whole file is still read and scanned at each reload**, until EA12:
  measured.

## What it changes elsewhere

- `CLAUDE.md`, the write path: "a new build rebuilds the index from the
  file" and "a watch on the folder reloads it in place" say what this stage
  does.
- `docs/spec.md` §3 (what the index knows about the file, live reload) and
  §18.2 (a migration carries the index's rows forward, or raises the load
  version).
- `docs/efficiency-audit.md`: E8 and E14 marked, E11's reload left.
- `docs/roadmap.md` and `efficiency-refactor.md`: EA11 shipped, its
  write-up to `docs/archive/roadmap-shipped.md`.

## Decide first

### 1. When a new build rebuilds the index

**What's decided.** When a new version of Aleph opens a workspace an older
version indexed, whether it rebuilds the index from the file, and whether
the window waits while it does. It reverses P1's answer of 2026-09-30 (a
new build rebuilds).

**What you see today.** The first open after each build rebuilds:
3.6 s busy at evalspace's size where a kept open takes 2.2 s, 17.4 s at 100k,
about three minutes at a million.

**A scenario.** A typo fixed in a Settings label, then a repair pass added
to the loader, each packaged.

- **A load version, the rebuild in front.** The typo's build opens the kept
  index; the loader's build rebuilds with the window waiting. A few hours'
  work; a loader change shipped without its version raised leaves the index
  behind until the next raise or Rebuild Index.
- **The rebuild in the background, every build.** No version: both open at
  once, and a core rebuilds behind the window after every build (minutes at
  a million). About a day more; an edit made during the build could be lost
  at the swap, which a test holds.
- **Both: a load version, and the rebuild it calls for in the background.**
  The typo's build opens at once with nothing behind; the loader's opens at
  once and rebuilds behind. Both kinds of work, both risks, the second less
  often.

**Recommended: both.** The only option where no cost grows with the
workspace: the first keeps a wait of minutes for a loader change at a
million blocks, the second minutes of a core after every build.

**Your answer, 2026-10-28: both.**

## As built (2026-10-28)

**Status: built 2026-10-28**, in five commits after the plan (4069809b,
485916bd, ab0c1af3, 9c4cabe0, 5aba07f9), from the answer above. Where the build went past the plan, it says so.

- **The load version** (`org-sync/load-version.ts`): the record's `build`
  column holds `load:<n>`, and History's commits keep naming the build.
  The guard's corpus (`org-sync/corpus/`) was made through the services,
  then given by hand the shapes an edit in Emacs leaves: headings with no
  id, a copied id, a wrapper with rows under it, a row that is one link, a
  day typed out of order and one filed in the Library, a loose drawer key,
  a template mark with no source and an empty copy, a task its field
  disagrees with, a tag typed under Tags with no colour or Fields, a field
  bound through a tag another extends, and a trashed tagged row with its
  template copy. Turning off any one repair pass changes its digest but
  the colours' pass, whose work the template broadcast does as well. The
  version is 2 at the end of the stage (below).
- **One load** (`org-sync/load-files.ts`) for the session, the backlog
  script, the guard, the reload and the worker.
- **The walks read whole, then write** (`load.ts`): `readDefinitions`,
  `readBindings` and `readTree` touch no table; `writeDefinitions`,
  `writeBindings` and `writeTree` write in the order the walks did, through
  a `TreeScope`: a heading's own rows, the key of the `slot`th place under
  a parent, and each place's id.
- **The reload compares what the walks read.** The texts' lines decide
  nothing: a heading's own rows read differently when its fields do, or its context
  (a value's heading, under Tags, the calendar's dates above it); a list
  when its entries do. Past the plan:
  - **A list writes its middle.** The places at its start and end that
    read alike stay, each found by its block; the ones between are written
    at keys between their neighbours. A list the index holds otherwise is
    written whole. So a row added to the Library writes one place, at any
    length.
  - **A block in several places keeps them in the file's order.** The
    writer writes such a block in full where it was placed first
    (`setCanonical`), which after a load is the first place in the file:
    a reload that wrote one of its places, or moved the order, writes them
    again in that order.
  - **What a rename reaches.** A field renamed, come or gone reads anew
    every heading whose drawer keys, hidden fields or view name another
    field now; a tag renamed or gone, every tag whose `:EXTENDS:` or
    `:CHILDREN:` names it.
  - **The passes take `among`.** Each repair pass has its whole form, the
    load's, and runs in the reload over what the writes touched, in the
    order a load makes its rows: its blocks, the lists' blocks before and
    after, what they linked to before, the carriers of a tag whose
    bindings or Template changed. The trash's held rows are settled before
    the passes and after, as a load does, when the reload wrote where the
    trash is.
  - **A heading gone keeps the places a list still names.** A load leaves
    such a place with no row, and the writer writes it as an empty
    heading; the reload does the same.
  - **It refuses** a text the index holds with a heading that has no id,
    and an anchor's heading gone; the session builds the index again then.
- **In the session**: the reload runs in the live index with every
  trigger on, saves at once, and the windows hear its change set;
  `aleph:workspace-reloaded` stays for the editors, the undo steps and the
  toast. The e2e harness loads the files afresh after every reload
  (`ALEPH_VERIFY_RELOAD`, `reload-divergence.log`).
- **At an open**, a file changed while Aleph was closed is taken by
  heading from a render of the kept index, when the index holds no edit
  the file lacks: the open's path is `reloaded`, and the semantic index
  checks each vector, as after a rebuild.
- **The rebuild behind the window** (`rebuild-behind.ts`,
  `rebuild-worker.ts`): an index another load built opens and serves, and
  its saves record that load's version until the swap, so a quit before it
  leaves the next open to start again. The catch-up takes each place's id
  from the live index, and `carryLocalState` brings positions, widths, the
  folder files' record and the calendar's own days.
- **Found on the way, in the load**, so its version went to 2:
  - **A trashed tagged row's template copies were made again at every
    load**, and at every change to the template in a session: the
    broadcast reads a block's children leaving the trash out, and the
    trash holds them. Each full load added one copy per row of the
    template, kept in `.aleph/trash.org`; every live reload was a full
    load until this stage. The broadcast now leaves a trashed row alone.
    Evalspace's trash held none.
  - **The Library filed new rows in id order**; it files them in the
    file's order, which a reload can follow.
- **Tests**: `reload.test.ts` (each of 20 edits on six seeds, the corpus
  as typed, and 60 random seeds of up to four edits; 2,000 seeds of up to
  eight edits pass by hand, `RELOAD_SEEDS`, `RELOAD_EDITS`);
  `statement-scans.test.ts` (four reloads read no table whole, and run as
  many statements at 4,000 rows as at 400); `open-workspace.test.ts` (the
  launch); `rebuild-behind.test.ts` (an edit in Aleph and one outside it
  during the build survive the swap; a quit before it leaves the old
  version); `kept-index.test.ts` (one template copy across three loads).
- **Not built**: the reload refuses nothing else today, so the plan's
  rebuild in front after an edit from outside is the fallback for a broken
  text alone.

## Measured (2026-10-28)

A scratch probe of this stage's gestures (`<size>-ea11` in
`audit/results/`), from a build kept apart at 9c4cabe0, on a copy of
evalspace (5,927 blocks) and on workspaces grown from it to 28,015 and
50,103 blocks; against EA10's run of 2026-10-27 (`<size>-ea10`: 5,909,
25,848 and 51,358 blocks). The build predates two later savings: the
session no longer scans both texts again for the toast (5015c5a2, about a
fifth of a reload's time), and a rebuild behind the window that nothing
wrote to while it built catches up without reading the files (74ce437e).

**100,000 blocks was not measured.** The run's window closed during the
semantic index's first build, before any reload, with the Mac short of
memory (76 MB free, the machine in use); a 100k run wants the machine
quiet. From the three sizes, a reload grows with the file at about 80 ms
a megabyte of Org: about 3 s at 100k's 39 MB, a fifth less since
5015c5a2.

**An edit from outside**, one word in a page's heading:

| | 6k | 25k | 50k |
|---|---|---|---|
| The window shows it, from the write | 1.15 → 0.74 s | 4.89 → 2.27 s | 17.9 → 2.24 s |
| The reload itself (the log's line) | 0.23 s | 0.83 s | 1.59 s |
| Its statements | 94,122 → 964 | 328,307 → 1,695 | 632,177 → 2,407 |
| The window's calls | 187 → 2 | 187 → 2 | 187 → 2 |
| The main process's CPU | 1.4 → 0.73 s | 5.1 → 1.76 s | 10.6 → 2.43 s |

The probe's "felt" time is the toast's last frame, 3.3 s after it shows,
at every size, and says nothing of the reload. The first reload's
statements grow with the workspace because it carries the session's first
save, a full render that checks every block the file leaves out (2,004 at
50k), as any session's first save does. A row added afterwards: 194
statements at every size; a tag added, 617 or 618, with 17 calls and 93
renders, its tag block, colour and Fields made. The SQL is 5 to 96 ms of
each; the rest is the two texts read in JavaScript, which EA12's files
bound.

**The open after another version of the load built the index**:

| | 6k | 25k | 50k |
|---|---|---|---|
| E14's rebuild in front, busy (EA10's open, index built) | 5.1 s | 4.7 s | 8.5 s |
| The open, the kept index serving, busy | 2.1 s | 5.4 s | 1.5 s |
| The build behind, on the worker | 0.6 s | 3.0 s | 5.8 s |
| The catch-up and swap, on the main process | 0.2 s | 0.8 s | 1.3 s |

At 6k and 25k the swap landed inside the open's measure, so its busy
time holds the swap and the windows reading everything after it; at 50k
it came after, and the open cost what a kept open does. The worker's CPU
is the main process's in the probe's count, as it runs in a thread of it.
Since 74ce437e, a swap with nothing written during the build reads no
text; what is left of its 0.2 to 1.3 s is the session's first save,
which renders the whole file.

**A file changed while Aleph was closed** opened by heading in the e2e
spec (`reloaded`); the probe didn't measure it. It renders the kept index
(1.3 s at 100k, E1) and reads both texts, where it built the index again.
