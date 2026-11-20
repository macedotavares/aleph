# EA15: the budgets, and a run at a million blocks

The efficiency refactor's last stage ([`efficiency-refactor.md`](./efficiency-refactor.md),
EA15; the ledger is [`../efficiency-audit.md`](../efficiency-audit.md)). Planned
2026-11-13. In order:

1. **Measure** (EA15a). The probe runs every gesture again on today's build, at
   6k, 25k and 100k, and then once at a million blocks, two sessions sharing the
   folder. Nothing is fixed in this part.
2. **Fix** (EA15b). Every gesture that misses a quarter second at a million gets
   a fix and a test that counts, as EA3 to EA14 did.
3. **Hold** (EA15c). The counts the fixes reach become budgets,
   `pnpm test:budgets`, which fails when a later change reads or writes more.
4. **Wait well** (EA15d). A wait no fix can cut gets a designed state: the
   window at launch while a workspace opens (the backlog's 34929b34), and a
   computer's first join of a workspace another has seeded.

## Where things stand (2026-11-13)

**The probe last ran whole on 2026-10-29** (EA12b), at 6k, 25k and 50k. Since
then, each of these measured its own part, and none has run the whole
catalogue: the drawer trimmed (EA12c), History by month (EA12d), the document
your devices share (EA13; 2 to 4 ms added to a keystroke's later work), the
kept graph's triggers on every write (EA14b), the calendar picker's day counts
(v27), the page change (E23).

**Aleph has never opened a million blocks.** EA7 built its documents from an
index, and EA14 drew a million nodes from a graph made for its measure. So the
first open at that size, a second computer's join, the semantic index's first
build and the phone's snapshot there are projections from 100k.

**Known misses.** Each is past a quarter second at 100k already, and grows
with the workspace or with the size of a change:

| | What you'd meet | At 100k | At a million, projected |
|---|---|---|---|
| E22 | A word typed in a node many values name: Phase 1, named by 12,906 rows in the grown workspace | 1.4 s a save, the window waiting | about 14 s |
| E21 | Another device's large change arriving: a write of 34,543 rows, measured on a Reset layout (which since E24 no longer reaches the other devices); a tag deleted from the rows that carry it takes alike | 5.5 s, 0.16 ms a row | 16 s for a change of 100,000 rows |
| E25 | A second after a large write of your own, the document's log step | seconds | tens of seconds |
| Appears as a field | Tab or a paste on a day, cold: every Date value in the workspace tested (backlog b831dd94) | 114 to 123 ms | about 1.2 s |
| E27 | A run of the Graph's layout at a million nodes | none | 4 to 8 holds of 100 to 160 ms in 90 s |

E26 (SQLite's page cache at its default 2 MB) is to check: a write of 500,000
rows by id took 15.4 s, 8.2 s with 64 MB.

**The phone's snapshot is M6's.** `.aleph/snapshot.json` is 3.4 MB at
showoff's size and is written whole after every pause in writing: about 600 MB
at a million. M6, next in the queue, retires it. EA15 measures it and leaves it
out of the budgets.

## EA15a, measure

The catalogue (`audit/gestures.spec.ts`) gains what was built since
2026-10-29, and a case for each known miss:

- a word typed in the node the most values name (E22);
- a large write of your own: a tag deleted with its rows' values (E25), and a
  paste of 1,000 rows;
- a second session in the folder: its first open, which joins the document,
  then its takes of the first session's writes, the large one included (E21);
- the calendar picker, Move to…, Cmd+K, Settings opened;
- the Graph: open, a drag, the local graph at depth 2;
- a first open with no index, and a relaunch on the kept index, timed apart.

**Sizes.** 6k, 25k and 100k grown from showoff as before, each with History
grown. Then a million, by hand, once: grown with the last 100 versions of
History; opened with no index; relaunched on the kept index; the catalogue; a
second session joining and taking; memory per process at every gesture's end.
The semantic index's first build is measured right after the first open, as
the probe measures it at every size (`open, index built, after`), so it shares
the CPU with nothing the gestures time; the second session builds its own as
it joins.

**The probe's additions** (built 2026-11-13): the main process's longest hold
over each gesture (`held`, an event-loop delay monitor), so a take or a log
step that holds Aleph shows whatever ran it; each statement's reads of the
large tables whole by the rule `statement-scans.test.ts` holds, moved to
`db/whole-scans.ts` and shared; a second session on the folder (`joinPeer`),
counted from before the first session's gesture to its own quiet.

**Where it runs.** A packaged build kept apart from your Aleph, hidden
(`ALEPH_BACKGROUND=1`), from this session in the background (a launchd job
can't read `~/Documents`). Workspaces sit in a local folder outside iCloud and
are deleted after: a million is about 390 MB of Org, and iCloud's upload of it
is outside what the probe measures. Two sessions on this Mac stand for two
Macs (your answer of 2026-11-04: no second Mac).

**Time and room.** From EA5's run, the three sizes take about 2.5 hours. A
million adds about 10 minutes to grow, a first open of roughly 3 to 4 minutes
(17.4 s at 100k), an hour or two of catalogue, and the semantic first build,
about 2 hours on half the cores (12 minutes at 100k). The disk has 75 GB free;
the index, document and History of a million should take under 10 GB. Memory
is the limit: 16 GB, and EA11's 100k run failed for lack of it while the Mac
was in use.

**Out of it.** The ledger gets every gesture at the four sizes and the
million, each miss a finding with its cause, and the roadmap's EA paragraph
the million's numbers.

**Measured, 2026-11-14.** The run went overnight from the session, on a
quiet Mac. 6k, 25k and 100k ran whole. A million grew (3.3 GB) and didn't
open: the main process ran out of memory 5¾ minutes into the first open
(E28). 500k ran in its place until a tag deleted from 22,825 rows: a minute
after it, a worker thread ran out of the same memory and Aleph quit, before
the Graph and the relaunch. The ledger has every gesture at the four sizes
([EA15a, measured](../efficiency-audit.md#ea15a-measured-2026-11-14)), the
new findings E28 to E35, and E21 and E22 measured again. Every row gesture
still answers in its first commit, within 52 ms at 500k. What misses is the
main process's hold after the answer, which the next key waits for.

## EA15b, fix

Each gesture past a quarter second at a million, in the order you'd meet it:
typing and row gestures first, then views, then rare large changes. Each fix
lands with a test that counts, as in EA3 to EA14, and the probe confirms it at
100k and a million. A fix with a design choice comes back to you before code.
E22's has one already: a value's label is written in the file
(`:iniciativa: [[id:…][Phase 1 — Local single player]]`), which is how Emacs
shows the name, so a rename rewrites every file holding such a value. Whether
the files keep the label, and when they catch up after a rename, is yours.

**The misses EA15a found, in the order you'd meet them** (the ledger's
findings; each a part of EA15b with its own commit and counting test, as
EA12 to EA14 went in parts):

1. E30, a save renders its whole file: any row gesture in a large file.
2. E22, a word typed in a node many values name.
3. E33, a large write of your own (a paste of 1,000 rows, a tag deleted
   from many rows), and E25 after it.
4. E31, a live reload of a large file.
5. E34, a long list's length counted at every open; E35, the first
   calendar picker after a load.
6. E32, a relaunch's settle passes, its 12,614 rewritten rows checked
   first.
7. E21, another computer's large change taken in one pass.
8. E28 and E29, the first open and a join: out of the main process.

Three of them hold a design choice, Decide first's questions 3 to 5.

**Part 8 moved ahead of parts 1d to 7 (2026-11-15, your word), for two
reasons.** Every other fix is meant to be confirmed at a million blocks,
and a million can't open until part 8 lands (E28). And the plan already
expected part 8's process to take the idle check, so part 1d is built
once, there. The order is now: part 8, then 1d inside it, then 2 to 7.

**2026-11-19, overnight.** Part 2 (E22) waits on its plan: 62 files of the
main process read a value's label, and the plan says which of them read the
node's name instead, with you, before code. Part 5a (E35) was built ahead
of it, holding no design choice: a load counts every day as it ends, in the
jobs process. Part 5b (E34, a long list's kept length) is next of the parts
with no question. Part 2 was planned the same morning (below), with no
question left for you; its calls are written there to overturn.

### Part 1, E30: a save by heading (planned 2026-11-14)

**What a save costs today**, timed on the grown 100k workspace by a script
that drives the writer alone (`library/2026-10.org`, 21.6 MB, 55,131
headings):

| | ms |
|---|---|
| The first save to a file the writer doesn't hold | 1,464: its rows read (0.7 s), its walk (0.6 s), its render (0.3 s) |
| A save to a file it holds | 62 to 77 |
| The file and its copy in `written/` written, 24 MB (the 500k probe) | 2 × 45 |
| The idle check, 500k | 1,800 |

The probe met the first line at every Tab. The writer keeps at most 16 MB
of its files' text, and a file past that, saved with another (a row's page
and its day), goes after each save: every Tab at 500k read 60,735 blocks
again. The probe also moves between pages, which fills the four files
kept, and a launch starts with none. A file's size has no bound: the grown
500k workspace holds a 106 MB `library/2026-10.org`, and a page like Done
grows with every item finished.

**The design.** A save takes the text Aleph last wrote for every heading
the writes didn't reach, and renders only the headings they did.

1. **A kept file is its text, cut by heading.** Each heading's subtree
   (its own lines and every heading under it) is a range of the text,
   keyed by its block and its parent, as the serializer's own lines are.
   A file the writer doesn't hold is cut from its copy in `written/`, with
   no row read: 9 ms at 21.6 MB. Code and note lines take Org's comma
   escape, so every line that starts with stars and a space is a heading.
2. **The serializer takes a subtree cache** beside its own lines
   (`OwnLinesCache`, `@aleph/org`): `writeBlock` writes a subtree it holds
   whole, its stars moved when it sits at another depth now, and walks only
   what it doesn't hold. One walk keeps one set of rules (Properties, Tags,
   the calendar, the Library's months).
3. **A save opens only what the writes reached.** Each block the writes
   name (`touchedFiles`) drops its subtree and those of the headings above
   it in the file; a list that changed drops its parent's. The walk reads
   from the index those headings' lists and the named blocks' rows, as
   `loadFiles` reads a few files alone, what their text reads from
   elsewhere read exactly. Every other heading is the text's.
4. **The bytes leave the main process.** The text is joined (5 ms at
   21.6 MB) and encoded there. Its two writes and its git blob id run off
   it: the writes through `fs.promises`, the hash in the thread pool.
5. **The idle check runs on a thread of its own.** It reads the index
   through its own connection, renders whole and fresh the files the saves
   wrote since it last ran, as today, and compares them with the files. A
   write that lands while it reads makes it start again. It stays whole,
   since it is what finds a save that missed a heading.

**What holds it.**

- `org-writer.test.ts`'s walk: every save by heading equal to a full
  render, with kept files dropped at random and cut again from their texts.
- A counting test: a save in a page of 50,000 rows reads the rows of the
  headings it changed and of the lists above them, and renders as many.
- The script at 100k and the probe at 500k: a Tab holds the main process
  under 250 ms beside a 106 MB file.

**Parts**, each a commit: 1a the subtree cache in the serializer and the
cut of a text; 1b the writer by heading; 1c the bytes off the main process;
1d the idle check on its thread. Work: L, more than the M question 3 gave,
since the idle check moves too.

**Claude's calls, written here for you to overturn:**

- The idle check's thread shares the 4 GB ceiling (E28) until part 8 moves
  the large jobs to their process; it renders one file at a time.
- A file cut from its text is taken as the last save left it. The files
  are what a render of the index writes, and a load of them builds the
  index (the round trip the load tests hold); a change no trigger recorded
  is the idle check's to find, as today.
- The 16 MB cap goes: the file written last stays, whatever its size. A
  kept file costs its text and its cut. **To revisit (2026-11-15, the
  500k run):** E22's rename tail made one save touch 843 files, and the
  writer then held roughly the folder's text twice, part of the main
  heap's 1.9 GB when the run died at the paste. The held files take a
  bound again — by count and bytes — with part 2 or 3, where the saves
  that touch hundreds of files go away.

**Parts 1a and 1b, built 2026-11-14.** `HeadingCut` (`@aleph/org`'s
`cut.ts`) keys each subtree by its block and its parent, as the walk keys
a placement, and `serializeFiles` writes a subtree it holds whole before
reading any fact of its block. `HeldFile` keeps its file's text, cut, and
no model: a save drops what the writes named and the headings above each
(a block the text doesn't hold opens its parents' headings), walks only
the headings that stand open, and reads their rows. The model's own-lines
cache, `refreshFiles` and `patch` went with it.

| At 100k, beside the 21.6 MB file | Before | After |
|---|---|---|
| A Tab, the file not held (cut from its copy) | 1,464 ms | 77 ms |
| A Tab, the file held | 62 to 77 ms | 21 ms |
| Rows read | the file's 55,131 | 18 |

At 500k, by its parts (a 106 MB file): a cold save about 200 ms, a held one
60 to 80 ms, before the git blob id of the whole text, about 200 ms there,
which part 1c moves off the main process. The probe at 500k confirms these
when it next runs.

Calls made while building, for you to overturn:

- **A copy is a base only when the save wrote it.** `written/` also holds
  a file as found outside Aleph (a live reload), a file another computer
  wrote, and copies restored from the folder; none of those is a render of
  this index. `LastWritten` marks the copies a save writes
  (`.rendered.json` beside them), and every other write of a copy unmarks
  it first; a save unmarks its files before it writes them, so a stop
  between the two leaves no mark. A file without a marked copy renders
  whole, once, as today: after a reload of it, on a computer that doesn't
  write the files, and after an open that wrote the folder (a rebuild).
- **tags.org and properties.org never start from a copy.** A tag's
  `:EXTENDS:`, a Fields container's Required line and a definition's
  drawer read other blocks' names through the small tables, which the
  writes since that copy may have changed under no trigger of theirs.
  They render whole the first time in a session; then their globals are
  compared at each save, as `refreshFiles` compared them.
- **A Library month's pages come from its copy**, its level-1 headings,
  until a save changes the Library's list: the index's query read 55,000
  rows at 100k.
- **Each new text is cut from what its render wrote** (`CutTrace`) and the
  cut before it, with no scan: 5 ms at 106 MB, where a scan takes 90. A
  scan cuts only a copy the writer starts from.

Found on the way, fixed apart (2ab344c9): the file walk took a pinned
row's heading where its first place was, while the files have it where
another place is reached since EA13d. The walk that keeps one file found
it.

**Part 1c, built 2026-11-14.** The render stays on the main process, and
the bytes leave it (`save-flight.ts`). Each text is encoded once
(`EncodedText`, `org-file-state.ts`). Its blob id is hashed in the thread
pool, and the file and Aleph's copy of it are staged in app data through
the pool (`stageTexts`). The save then lands in one tick: the renames into
the folder, their record, the copy and its mark, History and the devices'
file, each given the ids the pool hashed. History's commit takes those ids
too, and writes its texts for git through the pool.

| At 500k, beside the 106 MB file | Before | After |
|---|---|---|
| A save's bytes, on the main process | 222 to 254 ms | 44 to 60 ms, and 3 to 4 to land |
| History's commit of that file, on the main process | 78 to 83 ms | 25 to 29 ms |
| The event loop's longest wait while the bytes are written | the whole save | 4 to 9 ms |

At 100k (21.6 MB) a save's bytes took 43 ms on the main process. They take
7 to 9 now. A Tab at 500k holds it about 110 to 140 ms: the render's 60 to
80, then the bytes. The numbers come from a script that times both paths on
the file (`bytes-save.mts` in the session's scratchpad); the probe at 500k
confirms them when it next runs.

Calls made while building, for you to overturn:

- **A small save lands at once.** Below 1 MiB of rendered text a save's
  ids and writes cost a millisecond or two, and it lands before the call
  returns, through the same landing. The unit tests' workspaces stay below
  it. `save-pool.test.ts` and the e2e harness send every save through the
  pool (`ALEPH_SAVE_POOL_BYTES=0`).
- **Whatever reads the folder lands a save in flight first** (`settle`): a
  reload, a quit or a switch, filing the phone's captures, opening History,
  the role's handover and the rebuild's swap. `settle` does what the pool
  hasn't yet, on the main process. The watch's reload and the role's step
  wait for the landing, and the debounced save that comes due meanwhile
  follows it.
- **A write that lands during the flight keeps the index marked.** The
  record clears the mark only when no write came since the render, so an
  open after a crash still knows the index holds an edit the files lack. A
  row left meanwhile cuts its version at the save that holds the row's
  edit.
- **A failed flight leaves its edit to the next save**, which a write or a
  quit asks for, as a failed save did.
- **The hash's start copies the bytes**, 15 to 21 ms of the 44 to 60 at
  106 MB. A thread of its own, taking the bytes by transfer, would save
  that. It waits for the budgets to ask.

Found on the way: the promises' `writeFile` writes 512 KiB a request and
waits a turn of the event loop for each, E1's pipe again. History's E1 test
took 2.1 s with the loop held. `writeWhole` writes a file in one request.

### Part 2, E22: a rename writes one row (planned 2026-11-19)

**What a rename costs today.** A value that names a node keeps the node's
name as its label, in its row (`block_property_values.value`) and in the
file (`:iniciativa: [[id:…][Phase 1 — Local single player]]`). When the
edit ends, a rename rewrites every such row (`relabelRename`,
`services/labels.ts`), and each holder is then a changed row: its file is
saved, every kept search re-tests it, the document reads it again. EA15a's
word typed in Phase 1 held the main process 18.5 s at 100k, 14.2 s of it
the re-tests, and 529 s at 500k, where the save after it touched 843 files.

**What showoff holds** (its index, 2026-11-19). 3,591 values name a node.
3,406 carry the node's name: Phase 1 is named by 842 of them, `terminado`
by 906. 175 are Date values, whose stored text is the date ("2026-01-05"),
read by the calendar, the date clauses and the Graph's day links; their
node is the stamp, `<2026-01-05 Mon>`, so their text never equals its
name. 7 name a file link's node, written as that node's own line. 3 carry
one of the node's other names ("Rafaela Soares" for Rafaela), and follow
edits of that name (`setOtherNames`).

**The design**, from your answer to question 5: the name is kept by the
node, and the files catch up once the writes pause.

1. **A label that follows its node is stored empty.** An empty label
   already means that: it is what a value holds before its first key, and
   the document keeps such a value as `{ ref }` (EA13, `document/reader.ts`).
   One rule stores a label equal to its node's name as empty, wherever a
   value is written: a trigger on the value table, through a function of
   the connection (`aleph_value_label`, as `aleph_links` in migration v13).
   A migration empties the 3,406. The load applies the rule after its stubs
   take their names from the labels (`settleUnheadedBlocks`), and
   `LOAD_VERSION` rises. A Date value's text, a file link's line and a
   label equal to an other name keep their text, as do the labels you gave
   yourself.
2. **Every read takes the node's name for an empty label**:
   `COALESCE(NULLIF(v.value, ''), aleph_value_label(b.content, b.kind))`,
   or its JS twin; a sort, a group and the files read the name from before
   a rename's typing until its edit ends. The window gets a label as
   stored: it draws a value naming a node as the node's own row, and its
   check holds what it shows to a fresh read at every keystroke. What
   copies a value as it is (a field from the parent, an undo's snapshot,
   History's restore) copies it empty, so the copy follows too.
3. **A rename writes the node's row alone.** `relabelRename` stops
   rewriting values. Mentions and trail ends keep their rewrite, since their
   labels sit in other rows' text (E22 is the values). A label of your own
   that equals the new name is emptied, one statement through the ref's
   index. Undo puts the text back, and the name follows.
4. **What reads a holder through its node is told when the edit ends.** No
   holder row changes, so three kept things learn of a rename from the
   node: the window reads again the shown rows holding a value that names
   it (`land-changes.ts`, from the rows it holds); a kept search with a
   text clause on a field (`VALUE_TEXT_SQL`) re-tests the holders in the
   change set the pause sends, as a query that reads past a block does
   (EA8); a kept list sorted or grouped by a field moves the holders it
   shows (`list-kept.ts`). The document needs nothing: a rename is already
   one record between devices.
5. **The files catch up once the writes pause, a few at a time.** A
   persistent trigger lists a node whose name changed while values name it
   (`labels_behind`, as `graph_pending` in migration v24), whatever wrote
   it: a typed rename, a file changed in Emacs, another device's take, an
   undo. The save writes the node's heading at once. Its holders' headings
   keep the old name until the writes pause; then the writer marks them
   changed and saves their files a few at a time, each step under 50 ms,
   a write in between pausing it. A node leaves the list with the step that
   writes its last holder, so a crash or a quit resumes at the next
   launch. Three things that read the folder wait for the list to empty,
   as they wait for a save in flight (`settle`): the idle check, History's
   next version, and a rebuild from the files. With no save touching
   hundreds of files, the writer's held files take their bound back, by
   count and bytes (part 1's last call).

**The reads, by what they do** (a survey of the main process, 2026-11-19):

| What | Where | Change |
|---|---|---|
| Shown | `services/blocks.ts` `getBlockProperties` | as stored: the window draws the node's row |
| Shown | `services/views.ts` a group's head | the rule |
| Written | `org-sync/serialize-data.ts` `readBlocks`, `setDrawer` | the rule; the node's name is a fact from another file, so it joins `SerializeModel.loadFiles` |
| Matched | `services/search.ts` `VALUE_TEXT_SQL`, its branch for a node holding a pill | the rule |
| Ordered | `services/views.ts` `fieldFacts`, `compareValues`, `groupOf` | the rule |
| The document | `document/reader.ts` `value`; `document/applier.ts` `indexValue` | an empty label is `{ ref }`; a record with no label writes it empty |
| Written from the node's name | `services/tag-tasks.ts` `setField`; `services/blocks.ts` `rebindPropertyValueRef` (a tag replaced or joined) | the trigger empties it |
| Gone | `services/labels.ts` `rewriteValueLabels` for a rename (2b); `services/blocks.ts` `loadPropertyValues` (no caller, 2a) | removed |
| As they are | the date reads (`date-values.ts`, `graph-kept.ts`, `graph.ts`, `task-repeat.ts`, `date-stamps.ts`); the stubs' names at a load and a reload (read before the rule runs); `history/restore.ts` `ownSignature` (both sides stored by the rule); `block_properties.value`, a copy of the first label read only for a field with no values | none |

**What you see.** Nothing new in Aleph, and the wait after a rename goes.
A value shows its node as you type, as today; a list sorted or grouped by
the field moves when the edit ends, as today. In Emacs, a file
holding a value that names a renamed node shows the old name until the
writes pause, a second or two in showoff. No new state or motion.

**What holds it.**

- `kept-index.test.ts`: renames in its walk, the kept index equal to a
  rebuild once the files catch up.
- `org-writer.test.ts`: every file equal to a full render once the catch-up
  lands; before, differing only in the headings of the renamed nodes'
  holders.
- `search-kept.test.ts` and `list-kept.test.ts`: renames in their walks,
  the holders re-tested and moved when the edit ends.
- `document.test.ts` as it is: the document already derives the label.
- A counting test: a word typed in a node 10,000 values name writes one row
  and re-tests no holder before the edit ends, and each step of the
  catch-up holds the main process under 50 ms at 100k.
- `load-version.test.ts`, with `LOAD_VERSION` raised.
- The probe at 100k and 500k: the word typed in Phase 1 holds the main
  process under 250 ms (18.5 s and 529 s before).

**Parts**, each a commit: 2a the rule and the catch-up whole; 2b a rename
writes one row; 2c the files catch up in steps (the writer's steps, the
quit, the waits, the held files' bound). Work: L.

**Part 2a, built 2026-11-19.** A label that follows its node is stored
empty (migration v40: its triggers, and the 3,406 in showoff emptied at the
open) and read from the node wherever it shows, sorts, groups, matches or
is written (`services/value-labels.ts`). A name changed by any path (a
typed rename once its edit ends, an undo, a reload, another device's take)
lists the node in `labels_behind`; the next change set names its holders
once, and the next save writes their headings. `LOAD_VERSION` 24. The
rename still rewrites its values in 2a, so a typed rename reaches the
windows and the kept searches as before; 2b takes that away.

Found while building it:

- **Date values are left out by their field's type.** A Date written bare
  (`:quando: 2026-09-25`) makes a stamp whose text is the date, so the
  rule took it, and the calendar and the Graph read the stored date.
- **A kept page's Address names a node holding the address.** Finding a
  page by its address reads the label through the rule, and the Library's
  "kept by its address" counts a value naming a node as filled.
- **Make main's "no label changes" now writes.** A value that followed the
  old main name keeps the words it showed, stored as its own; its undo and
  redo empty them again where they say the main name. A write per holder,
  on a rare gesture.
- **The idle check waits while a rename's labels are deferred.** The files
  keep the name from before the edit, which the jobs process can't know.
- **The kept searches and lists already re-test a node's holders at every
  write of its text,** which keeps them right with no change. That path is
  most of E22's 14.2 s: each holder is re-tested against every query that
  lists it. 2b narrows it to the queries with a clause on a value's text.

**Claude's calls, written here for you to overturn:**

- **What moves when the edit ends stays so.** A value already shows its
  node as you type: the properties table draws the node's own row, and a
  row's shown fields read the node's text. A list sorted or grouped by the
  field, and a group's head, read the stored label today, so they change
  when the edit ends. They keep that moment: the holders are re-placed when
  the edit ends, so a sorted list doesn't move under your typing.
- **A quit writes the catch-up as far as its 2 s hold allows**, the rest at
  the next launch. In showoff it fits. In a workspace far larger, Emacs and
  your other devices' copies of those files would show the old name until
  then; Aleph shows the new one everywhere.
- **History's next version waits for the catch-up**, so no version holds a
  file half caught up: restoring one would read the old name as a label of
  your own.
- **A label equal to an other name stays stored**, following that name's
  edits as today. Three values in showoff.

**Part 2b, built 2026-11-19.** A rename writes the node's row alone:
`relabelRename` rewrites the mentions and the trails' ends, and empties a
label of your own that the new name equals. Two paths that read every
holder at each save of the node's text read none now.

- **The kept searches** (`search-kept.ts`) re-tested every holder of a
  changed block against every query that listed it. A query with a clause
  that reads a value's node is now set aside when a write changes a node
  its fields' values name, and runs whole once writing pauses, on the
  search thread, as a query past its blocks does. A clause on a field reads
  the node's text, its trash, its links and its place; References reads a
  value's own block on any field (`valueReadsOf`). The holders the edit's
  end names reach the windows, the kept lists and the filters, and the kept
  searches leave them out (`followers` on the change set, which the session
  takes off before the windows hear it).
- **The kept lists** (`list-kept.ts`) looked up the holders of every block a
  change set named. A holder's place reads its node's name as the files
  write it, so the holders the edit's end names move it; the lookup keeps
  the node's places and references.
- **Found on the way: the task boxes** (`tag-tasks.ts`,
  `syncBoxesFromValueBlock`) read each holder's tags and task state at every
  save of a value's node, for a Boolean value whose text is "true". It reads
  the holders on a Boolean field a tag's checkbox sets, and none for an
  option, whose box reads which option it is.

| A node 10,000 values name (`value-labels.test.ts`) | Statements | Main process |
|---|---|---|
| A word typed: the save, its change set, the kept searches and lists | 31 | 9 ms |
| The edit's end: the labels settle, the holders named once | 15 | 7 ms |
| A kept list sorted by the field moves its 10,000 holders | 1 | 14 ms |

Before, each save of the word took 1.4 s at 12,906 holders (EA14b), and
18.5 s with the kept searches' re-tests (EA15a). The save that writes the
holders' headings after the edit ends is 2c's; the probe confirms both
parts once 2c lands.

Found while building it: part 2a left 39 tests in 9 files asserting the
stored label, which a label that follows its node no longer holds. Each
reads the label as shown now (`writtenLabel`). The app showed every one of
those labels as before.

Calls made while building, for you to overturn:

- **A search by a field's text follows a word typed in its node when the
  typing pauses**, a second after the last save. It followed each save
  before, by re-testing every holder. A search that reads no field follows
  every save as before, and so does a search whose field names none of the
  changed nodes.
- **The windows still hear each holder once, at the edit's end**: 10,000
  ids in one change set. A window finding them from the rows it holds
  waits for the budgets to ask.
- **Undo keeps putting back a label of your own the rename emptied**
  (`RelabelReceipt.values`, `restoreLabels`), the one value a rename
  still writes.
- **The document's lookup of holders by label stays**
  (`translator.ts`, `valuesNaming`): a label of your own that equals a name
  the typing passes through reads as following while it does. It reads
  every holder of the node, 0.7 ms at 10,000 for the two names a save
  compares, about 10 ms at 130,000. An index on the node and the label
  would make it a lookup; it waits for the budgets to ask.

**Part 2c, built 2026-11-20.** The save after a rename writes the node's
own heading, and nothing of its holders. Once the writes pause, the
session asks the writer for the next step (`OrgWriter.stepLabels`): up to
250 holders, of up to four files, marked changed for the next render, in
the order of each holder's first place and its making, so a step's holders
share a few files. Each step is a save of its own, the next after its
landing; a write in between goes first, and the catch-up follows that
save's landing. A node leaves `labels_behind` with the landing of the step
that wrote its last holder (`landed`), unless its name moved meanwhile. A
full render writes every holder, and its landing empties the list.

What waits for the list to empty, as it waits for a save in flight:

- The idle check, and the check at quit and at a switch: a file saved
  beside a holder still behind reads apart from a render.
- History's next version (`versionWaits`): a row left, a quiet stretch, ten
  minutes of editing. The saves join the pending version, and the last
  step's landing cuts it. Where an order between versions matters (an edit
  made outside Aleph, the role handed over, a close, a merge at quit) the
  pending saves are let go uncommitted, and the version after the catch-up
  takes every file the index records (`WorkspaceHistory.catchUp`). The
  open's own commit of Aleph's last write waits too: after a quit
  mid-catch-up it took the half-written files as a version.
- A rebuild from the files: Rebuild Index writes the catch-up whole first;
  the rebuild behind the window starts once it ends; a reload the files
  refuse by heading merges with the index's render while holders are
  behind, as it does with an unsaved edit.

`org-writer.test.ts` holds the files before the catch-up to a full render
but for those holders' labels, and every file after it to the render (its
walk with one file held reaches a held-back rename 3 times in 2,000 steps;
a case of its own takes six months of holders in steps). The session's
steps, quit, waits and relaunch are held by `labels-catch-up.test.ts`,
which also holds the kept index after a quit mid-catch-up and a relaunch
to a rebuild of the files: `kept-index.test.ts` writes its files whole, so
the session's quit is the place for it.

Opening History writes the catch-up first, a step a turn. A quit writes it
as far as half its 2 s hold allows, at least one step, and the next launch
the rest, once the launch's writes pause. The writer's held files take a
bound again: four files, as before, and 64 M characters among the ones
written before the last save. The last save's files stay whatever their
length, since one let go is cut again from its copy at its next save.

| A node 10,000 values name, in a file of 50,000 rows (6.1 MB, `value-labels.test.ts`) | Main process |
|---|---|
| A word typed: its save, the node's heading alone | 12.3 ms |
| The edit's end: its save, no holder | 0.3 ms |
| The catch-up: 40 steps of 250 holders, each a render and its bytes encoded | median 22.9 ms, slowest 38.6 ms |

A step costs about 12 ms for its file (the list its holders sit in, walked,
and the text joined) and 0.04 ms a holder: 13.7 ms a step at 50 holders,
16.4 at 125, 22.9 at 250. At 100k, a Tab in the 21.6 MB Library month held
the main process 21 ms (part 1b), so a step of 250 holders there should
come to about 35 to 40 ms; the probe confirms it. The first step also
orders the node's holders, 14 ms at 10,000.

Found while building it:

- **A file the writer starts with no copy of its own render** (the first
  save after an open that wrote the folder, part 1b's marked copies)
  renders whole, so its holders take the new name in the node's own save.
  The files still differ from a render only in holders' labels.
- **A value with no place of its own** (one typed in its field, written
  under its first holder or on its holder's line) still writes every holder
  at each save of its text: `touchedFiles` names them, since its heading
  or line is in a holder's file. A rename of such a node many values name
  still touches all their files at once. Left as it was; the probe will say
  whether showoff holds one.
- **Two tests fail on main as they did before this part.**
  `workspace-trash.test.ts`, "an idle check writes a trash file that lags
  the index": its second connection lacks `aleph_value_label`, which
  migration v40's trigger calls (`registerIndexFunctions` registers none of
  the query functions; the test registers them since d4d5b96a). `list-kept.test.ts`, the walk with each sort
  answered late, fails one run in three on main too (`moved` under 20).

**Part 2, probed 2026-11-20** (the plan's last check, on a build of c12fd51f, a
focused probe of the rename alone: `probe2c-` scripts in that night's scratchpad).
At 100k blocks (103,436, grown from showoff's files), renaming `terminado`, the
option 13,967 values name (the grower now copies the Library, so Phase 1 is
copied with it and only 862 values name the original):

| | Measured | Budget | Before part 2 |
|---|---|---|---|
| A word typed: the main process's longest hold | 1,746 ms (felt 2.6 s; first commit 2 ms) | 250 ms | 18.5 s (Phase 1, 12,906 holders) |
| The edit's end | 1,638 ms | 250 ms | |
| The catch-up | 92 steps, median 113 ms, slowest 1,630 ms, 91 over 50 ms; 17 s in all | 50 ms a step | one save of 843 files at 500k |
| The heap after | main 38 MB, window 24 MB | | |

At 14k (1,864 holders): typing 274 ms, the edit's end 213 ms, 15 steps of median
42 ms and slowest 207 ms. Part 2 takes the rename's hold down tenfold and keeps
every save small, and misses every budget still. **The step's bound bounds what
it writes, not what it renders**: each step writes up to 3 files and renders 20
to 63, reading up to 58,049 rows (250 holders named, 49 files rendered for 3
written in the slowest). What a step renders beyond the files it writes, and
what holds the main process 1.7 s while a word is typed in a node 13,967 values
name (a kept search with a clause on the field, run whole when writing pauses,
is the first suspect: `valueReadsOf`), are part 2's next work, before part 3.

**Claude's calls, written here for you to overturn:**

- **The catch-up's progress is kept in memory.** A quit or a crash starts
  each listed node's holders again from the first at the next launch; a
  file already caught up renders to the text it holds and isn't written
  again. A progress kept in the index would need a migration.
- **A quit gives the catch-up the first half of its hold**, at least one
  step, and the phone's snapshot the rest. Before, the snapshot had all
  2 s.
- **A filing of the phone's captures during the catch-up joins the version
  after it**, where it was a version of its own.
- **The role handed over to another computer writes the catch-up whole
  first**, holding the process, so the versions it hands over hold no file
  half caught up. Rare, and the other computer's index lists the node
  anyway, from the take of the rename.
- **The e2e harness's checks of every save and of every reload** skip while
  holders are behind, since the files differ from a render there until the
  catch-up.
- **Still open: an edit made in Emacs to a holder's heading while it is
  behind**, a few seconds in showoff, reloads the old name as a label of
  your own, since the reload reads that heading anew. So does an open that
  must rebuild from the files after a quit mid-catch-up (a time zone
  changed, an index that won't open). Both were open for the second before
  a save in 2a; 2c makes the window as long as the catch-up.

### Part 8, E28 and E29 with E21: the workspace's large jobs in a process of their own (planned 2026-11-15)

**What stands in the way today.** Three jobs run on the main process from
start to end, and two of them hold the whole workspace in memory at once:

- The first open of a workspace with no index reads every file, joins them
  into one text and loads it (21 s at 100k, 133 s at 500k; at a million the
  main process ran out of memory 5¾ minutes in, and Aleph quit — E28, E29).
- A second computer's join reads the document's base and every device's
  logs, imports them, and writes into the index what they changed (36 s at
  100k, 257 s at 500k — E29).
- A take of another device's large change imports its logs and writes the
  index in one pass (9.0 s at 100k for 4,675 rows, 139 s at 500k — E21).

The main process and its worker threads share one V8 heap of about 4 GB
(Electron keeps every thread's heap in one cage of compressed pointers; no
flag raises it). A utility process gets a cage of its own, and the
semantic index runs in one already (`services/semantic-search.ts`).

**The design.** One utility process runs the workspace's large jobs, one
at a time: the first open's build, a join, a large take, the rebuild
behind the window (moved from its worker thread, `rebuild-worker.ts`,
which goes), and the idle check's render (part 1d, built here). The main
process hands each job a description — the folder, the index folder, the
zone, the load version, what the role allows — and the job reads what it
needs from the disk itself: the org files, `written/`'s copies, the old
index (read-only, for what a load can't rebuild), the device files, the
document's base and logs. Nothing large crosses the process boundary. The
host (`workspace-jobs.ts`, entry `jobs-worker.ts`) is injected into the
session as the rebuild's `startRebuild` is today; without it, as in the
unit tests, every job runs in the session's process on today's path, so
the existing suites hold. The process reports progress (`phase`, `done`,
`total`) and its peak heap, stays alive for more jobs, and is let go after
a big one and at close, so a load's memory never lingers.

**The first open (8a).** `openWorkspaceIndex` keeps the kept, recovered
and reloaded paths on the main process: they read stats and a few changed
files, and they answer in under a second at 100k. When only a rebuild will
do — no index, another load version with no serving copy, a zone change,
`needsRebuild`, the Rebuild Index command — the open returns a new status,
`opening`, and the job builds: local state off the old index, every file
read and loaded into `index.db.new`, History's bundles read in and the
files as found recorded (the job owns `history.git` until the handover),
the write back to the folder or the hold (`org_files_ahead`), the copies
and the places, then the rename to `index.db`. The session's continuation
then runs what follows `openWorkspaceIndex` in `open()` today: open the
connection, install the writer, the change sets and the document, start
the threads and the watchers, flip the status to `ready` and tell every
window. The window opens at once and shows the opening state with the
job's progress; IPC answers throughout. A quit or a switch while it runs
stops the job; `index.db.new` left behind is removed by the next open, as
the rebuild behind the window leaves it today.

**The join (8b).** On a computer whose document isn't seeded and whose
folder holds a base, the join runs in the same job, after the build when
both are due: the index lands first (`index.db.new` renamed in), then the
join imports the base and every log into `document.db` and writes into the
final index what they changed, `seeded` set last. Each stop leaves a state
the next open repairs: a job stopped before the rename starts over; one
stopped after it finds a kept index and an unseeded document, and joins
alone; one stopped mid-join finds `seeded` unset, clears the store and
joins again, as `document.open` does today. `intoIndex` after a rebuilt
open takes the same route. The seed of a first computer stays on the main
process: it already runs in ticks of 8 buckets.

**The large take (8c).** A take whose new log bytes pass a threshold runs
in the job; a small one runs on the main process in one pass, as today,
with its precise change sets. The large job writes the live index and the
live document over connections of its own (both are WAL), in small
transactions with pauses, so the session's own writes interleave within a
few milliseconds. While it runs, the session parks what would collide: the
debounced save waits (the index keeps every edit and its dirty mark, so a
crash loses nothing), the translator's ticks and the document's log wait
(the triggers keep naming; the queue holds names, which read the index
when they run), and the snapshot waits behind the save as it does today.
The window stays fully usable; a page opened mid-take can show rows the
take hasn't reached yet, and the end lands everything. At the end the job
reports what it changed (the applier's names, the lost texts, the upkeep
it owes), and the session, on its own connection: drops the bucket cache,
drains the queue, touches the files the changed blocks live in
(`writer.touch`), clears the kept searches, lists and counts, sends
`sendEverything`, and saves. Before applying, the job records in
`document.db` the frontiers each bucket had before the import (`based`, as
the join keeps them) under a "take to finish" mark, and clears it after:
a stop mid-take re-derives the names from those frontiers at the next
open or take and applies again, which also closes the window today's
one-pass take leaves between `keepTaken` and the apply. Heard offsets
advance last, as today.

**The idle check (8d, part 1d).** The check's render moves into the job:
it reads the index over a read-only connection, renders alone the files
the saves wrote since it last ran and the trash file, compares them with
what each was given, and reports the paths that differ with their full
renders. The main process commits what differs (`commitNow`), which stays
rare: a difference is a writer bug being healed. A write that lands while
the job reads makes it start again, as the thread design said.

**What the window shows, by job.**

| Job | While it runs | At the end |
|---|---|---|
| First open, Rebuild Index, a zone change | The opening state: the workspace's name, the job's phase and progress. A plain placeholder this part; EA15d designs it. | The windows load the workspace, as after a switch |
| A rebuild behind the window (stale load version) | Nothing, as today: the kept index serves | The swap, as today (`swapBehind`), on the process now |
| A join | The opening state, with the join as a second phase | The same |
| A large take | Nothing new: the window works on, saves wait | The change lands whole, as another device's |
| The idle check | Nothing, as today | Nothing, unless a divergence is healed |

**What this part leaves for EA15d.** The opening state's design: its
states (a first open building, a rebuild after an update, a join's two
phases, a failure), their motion, and how progress reads. Part 8 ships
the plumbing — the `opening` status, the job's `phase`/`done`/`total`
flowing to the window — behind a plain screen. A designed state for a
large take, if one is wanted, is named there too.

**What holds it.**

- `workspace-jobs.test.ts`: jobs run one at a time, a stop kills, a crash
  reports and the host survives it.
- The open: with a host, a first open answers IPC while the job runs
  (status `opening`, then `ready`), and the main side of the open reads no
  file text — held structurally, and by a peak-heap test at 100k on a
  grown synthetic folder, under the perf gate (`pnpm test:perf`), the
  main process's heap sampled through the open and held to a bound.
- The join: `devices.test.ts` gains a join through the job, held equal to
  a join in one pass, and a stop at each seam (before the rename, after
  it, mid-join), each repaired at the next open.
- The take: a walk where a large take runs through the job while the
  session writes, both devices equal after; a stop mid-take repaired from
  the recorded frontiers; and a counting test that the main process runs
  no statement over the large tables while the job applies.
- The idle check: the job's render held equal to `renderFiles` on the
  main process, and a planted divergence healed through `commitNow`.
- E29: the probe at 100k holds the main process's longest stretch under a
  frame (16 ms) through a first open and a join. E28: the probe opens the
  grown 500k and runs the whole catalogue; the million run follows when
  the Mac is free.

**Parts**, each a commit: 8a the host, the rebuild behind the window
moved onto it, and the first open through it, with the `opening` status
and the plain screen; 8b the join and `intoIndex`; 8c the large take;
8d the idle check (part 1d). Work: L.

**Built 2026-11-15** (8a 3aa76915 and f9831da7, 8b 83c58688, 8c 333c0bc6,
8d be34cb26, E28's heap test d1f16372), each as planned above, with these
turns found while building:

- The jobs process is forked per job and killed once its answer lands, in
  place of the planned keep-alive with an idle stop: the fork costs a few
  hundred milliseconds against jobs of seconds, and the heap goes back at
  once, every time. The idle check pays the fork too, once per quiet
  stretch after saves — measured small against its render.
- The take's cut sharpened: the job writes `document.db` alone (the
  import, the heavy half), in one transaction with the heard offsets and
  an apply record, and the session applies the record into the index in
  slices of 200 on its own connection. One process writes each database
  at a time, every session trigger hears the writes, and the projections
  keep the translator from echoing them. The one-transaction import also
  closed a window the one-pass take had: a crash between keeping an
  update and applying it lost the change; now a stop leaves nothing or
  the record, and the next open applies it.
- A session-level `ALEPH_TAKE_JOB_BYTES` joins `ALEPH_SAVE_POOL_BYTES`:
  the tests send every take through the job with it.
- The entry's answer is flushed by the host killing the child on receipt;
  an exit from inside the process could drop the message first.
- What the first probe at 100k named in the continuation was fixed after
  (b295897f): the kept re-entry skips the passes the job just ran (216 →
  8 ms), History's open-time catch-up and bundle read-in moved behind the
  chain or into the job, the seed's tick is boxed by time, and the open
  checks the phone's snapshot by two hashes scanned from the raw text
  where parsing it held 195 ms. Against the 129 ms the app's own start
  holds on an empty workspace, a join through the job then held 152 ms to
  ready (36 s before part 8) and 35 ms through the settle; a first open
  that also seeds held 412 ms, about 280 ms of it the seed's plan,
  computed in one stretch before part 8 too. E29's frame bar sits under
  that floor at the probe's boundary, which spans the whole launch: what
  remains is the floor, the seed's plan, and the kept open's settle
  passes, E32's (part 6).

**Your answers, 2026-11-15**, each as recommended: a large take lands in
place, in small steps — one copy of the data, typing instant throughout, a
page opened mid-landing can show a mix, and saves wait for the end. And
Rebuild Index waits with progress: the window shows the opening state
until the fresh index lands, since the command exists to replace an index
just found wrong; serving the old one while a fresh builds behind stays an
easy upgrade if the wait reads badly.

**Claude's calls, written here for you to overturn:**

- **Every rebuild-path open goes through the process** when the host is
  there, whatever the size: one path, and a fork costs a few hundred
  milliseconds against a build of seconds.
- **Saves wait during a large take.** A save mid-take would render
  half-taken files into the folder and History. The folder lags the index
  by the take's length; the index keeps every edit, and a crash recovers
  them at the next open, as any unsaved minute.
- **The open's synchronous git calls move behind the chain** where
  ordering allows (`catchUp` compares HEAD by one `ls-tree`): a child
  spawn can cost more than a frame, and E29's bar is 16 ms.
- **The threshold for a large take** starts at 512 KiB of new log bytes,
  measured and adjusted when the probe runs: the 100k case (4,675 rows,
  9 s) must cross it, and showoff's takes today (hundreds of rows, under
  half a second) must stay under.
- **The job process is recycled after a big job** (an open, a join, a
  large take) and kept for small ones (the idle check), with an idle
  stop: a heap that held a million blocks' load is given back at once.
- If the 500k catalogue still runs out of memory on the snapshot's thread
  after these land (E28 named it as the likely worker in the abort), the
  snapshot's build joins the job process as one more kind, until M6
  retires it.

## EA15c, the budgets

`pnpm test:budgets` runs the catalogue on the 25k workspace and on the 6k one,
by hand before a release, out of the build. Per gesture, it fails when:

- a count passes its ceiling: IPC calls and round trips, statements, bytes and
  files written into the folder, renders. The ceilings are EA15b's counts, with
  no margin, since counts repeat run to run;
- any statement reads `blocks`, `placements`, `block_properties` or
  `block_property_values` whole (the audit's plans, as
  `statement-scans.test.ts` asks them);
- a count differs between 6k and 25k: it grows with the workspace. A gesture
  that shows more on a grown workspace by its growth alone (a day's other
  years, which the grown copies repeat) is named in the suite with its reason;
- the felt time passes 250 ms, or a process's memory passes the ceiling the
  million's run sets. Times move with the Mac's load, so they fail only past
  the target itself; their numbers are printed every run.

A gesture added to Aleph later joins the catalogue and takes a budget in the
commit that adds it.

## EA15d, waits no fix can cut

Your answer of 2026-10-24 gave a designed loading state to any gesture the
budgets find can't make a quarter second. Typing and a row's gestures can't
take one: your rule (2026-10-24, the same day) is that they always feel
instant. So EA15d holds the waits whose work no fix shortens:

- the window at launch, with something in it while the workspace opens
  (34929b34): opening, waiting on the folder, a rebuild that takes a while,
  opened, failed;
- a computer's first join of a workspace another has seeded (EA13's question
  10): the files' load, then the join, as two phases of the same state;
- a view still past the view gate's 300 ms after EA15b, if the million finds
  one.

Its states and motion are planned with you once EA15a's numbers say how long
each wait is. Nothing is built before.

## Decide first

1. **What EA15 does with a gesture that misses at a million.** Fixed in
   EA15b before the budgets (EA15 grows from M to L or XL, M6 and M7 start
   after it), or the budgets set now with each miss filed for later.
   **Your answer, 2026-11-13: fixed in EA15**, before the budgets. EA15
   grows, and M6 and M7 start after it. This narrows your answer of
   2026-10-24: a loading state is for a wait no fix can cut (EA15d), and a
   typing or row gesture that misses is fixed.
2. **When the million run uses the Mac.** It needs about 5 to 7 hours of a
   Mac left alone, with this session open. **Your answer, 2026-11-13: when
   you leave the Mac.** You say when you're leaving for an evening or a
   night, and the session starts the run in the background, the Mac kept
   awake. The probe's new gestures are written first.
3. **How a save writes a large file** (E30, first in the order you'd meet
   it). Today a row you move answers at once, and then Aleph writes the
   whole file the row lives in. A key pressed meanwhile waits: about 0.15 s
   for a 1.3 MB file (estimated), 0.4 s for 4.9 MB, 2 s for 24 MB (a frame is 16 ms; a
   wait feels slow from about 100 ms). Both options look the same inside
   Aleph. They differ in the folder you read in Emacs. Your case: ✅ Tasks
   and Done live in `library/2026-10.org`, 1.3 MB today, and Done grows
   with every item finished.

   | | By heading | Large pages in files of their own |
   |---|---|---|
   | What changes | A save writes only the headings that changed into the text Aleph last wrote | A page past a size moves out of its month's file into one of its own |
   | The folder | as today | more files; a page that grows past the size moves file |
   | Work | M | L, with a new load version |
   | What can break, and what catches it | a written file differing from a full render: `org-writer.test.ts` holds every file to one after each save | the folder's layout rules: the folder tests, and a load of every old folder |
   | Later | the live reload's fix (E31) cuts files by heading the same way | every per-file cost stays bounded: save, idle check, reload, History, iCloud's upload of the whole file (unmeasured) |

   Recommended: **by heading**. It ends the wait with no change to what you
   read in Emacs, and E31 reuses it. Files of their own can follow if
   iCloud's upload of large files shows up as a cost.
   **Your answer, 2026-11-14: by heading.** A save writes the headings
   that changed into the text Aleph last wrote; the folder stays as you
   read it. The whole file still goes to disk and to iCloud at each save.
4. **Where the first open, a join and a large take run** (E28, E29, E21).
   Today the first open of a workspace with no index freezes Aleph for 21 s
   at 100k and 2 minutes at 500k, and at a million it runs out of memory
   and quits. A second computer's first join freezes it for 36 s at 100k
   and 4 minutes at 500k. Your case: a second Mac opening showoff for the
   first time, or a rebuild after an update. Aleph's main process and its
   threads share one ceiling of about 4 GB; a separate process has its own.

   | | A process of their own | Slimmed, in the main process |
   |---|---|---|
   | What changes | The load, a join and a large take run in a utility process, as the semantic index does, and hand the index over when done | They read the folder file by file and write the index in slices, with pauses between |
   | What you see | Aleph answers throughout, and the window can show how far it got (EA15d) | Aleph answers between slices; the wait is as long |
   | Memory | a ceiling of its own | the shared 4 GB, which a larger workspace meets again |
   | Work | L | L |
   | What can break, and what catches it | the handover of the index between processes: `kept-index.test.ts`, the probe at a million | slices that leave the index half-built at a quit: the load tests |
   | Later | EA15d's progress, and M6's document work on the phone's side | each new large job needs slicing too |

   Recommended: **a process of their own**. Only a separate process gets
   past the shared 4 GB, and the progress EA15d shows needs the main
   process free.
   **Your answer, 2026-11-14: a process of their own.** The first open, a
   join and a large take run in a utility process that hands the index
   over, the job `rebuild-behind.ts` runs on a thread today moved there.
   Whether a million then runs once open (the session, the search thread
   and the snapshot's thread share the 4 GB) is the probe's to say after
   the fix, and a miss comes back to you.
5. **What a rename does to the fields that name the node** (E22). Today a
   word typed in a node that many rows name in a field rewrites the name
   in every one of them, in the index and in the files: 0.2 s in showoff
   for `terminado` (762 values), 18.5 s at 100k for Phase 1 (12,906
   values), and 9 minutes at 500k. Your case: renaming
   "Phase 1 — Local single player", which every backlog item's
   `iniciativa` shows.

   | | The name kept by the node, files caught up after | The name kept by the node, files with no label | Every value's label rewritten in pieces |
   |---|---|---|---|
   | In Aleph | the new name everywhere at once; a rename writes one row | the same | the new name reaches the rows in pieces |
   | In Emacs | the old name for a few seconds after you stop typing | `id:0193…` where the name was | the old name for a while |
   | Work | M to L | M | M |
   | What can break, and what catches it | a file holding an old name read back as a rename: a load takes the node's name, held by the load tests | rule 4 (the file outlives the app) | the saved searches still re-test every holder: E22 shrinks and stays |

   Recommended: **the name kept by the node, files caught up after**. The
   wait ends in Aleph, Emacs keeps the names, and no saved search re-tests
   a row whose only change is a name.
   **Your answer, 2026-11-14: the name kept by the node, files caught up
   after.** A rename writes one row; Aleph shows the new name everywhere
   at once, and the files holding a value that names the node catch up
   once the writes pause. A load takes a node's name from its own
   heading, whatever label a value carries.

Claude's calls, written here for you to overturn:

- The million's History is its last 100 versions grown. Every version of
  showoff's, grown to a million, would be several GB to measure nothing more.
- Workspaces in a local folder outside iCloud, deleted after the run.
- The snapshot is M6's: measured and ledgered, out of the budgets.
- The budgets' shape, as in EA15c.
