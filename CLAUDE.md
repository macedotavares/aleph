# CLAUDE.md — Aleph Development Brief

You are helping build Aleph, a block-based tool for thought and open knowledge network.
The full product specification is at `docs/spec.md`. Read it when you need
deeper context on any feature or design decision.

**The spec describes the app as built** since Draft 19 (2026-09-29), a
full refresh against the code, and marks what isn't built with its phase.
It drifts between refreshes. What is built, and what `docs/roadmap.md`,
`docs/plans/` and the backlog record, is current. A divergence from the spec
is information; it is a bug only when the behaviour itself is worse. Update
the spec in the commit that changes what it describes. When the spec seriously
conflicts with what's built or planned, or following it would harm the
product or its development, use judgement and ask. Never justify a change
by "the spec says so".

**The backlog lives in the workspace**, under 🔘 Aleph › ✅ Tasks in
`showoff.org` (`aleph://id/9a99e57e-be58-443d-833d-34a8e7797c65`),
since 2026-10-19 (`docs/plans/backlog-in-aleph.md`). The workspace folder
sits in iCloud Drive since 2026-10-21,
`~/Library/Mobile Documents/com~apple~CloudDocs/showoff/`. The user writes bugs and
ideas in its Inbox, in Aleph, and it is the only place items live. Read and
change it with `pnpm backlog` in `packages/desktop` (`scripts/backlog.ts`):
`show` prints rows with their ids, tags, fields and notes; `apply` makes a
batch of changes through Aleph's own services and writes the file once,
checked; `watch`, run under the Monitor tool through a session, prints each
row that lands in the Inbox, to be filed then. A running Aleph reloads what
the tool writes (LR1). Don't edit the file by hand.

The `backlog` skill (`~/.claude/skills/backlog/`) is the routine, with the
workspace where it says `TASKS.md`: filing the Inbox, "what's next?",
answers written under their items, `[ASK FIRST]` items planned with the
user, ticking, archiving. In the workspace, an item is a row under its area
in Open whose text is the outcome sentence, tagged with its type (`#bug`,
`#improvement`, `#feature`, `#question`, `#chore`, each extending
`#backlog`, which extends `#tarefa`). Its note is the Filed line with the
user's words; its children are the labelled rows (`Claude, filing:`,
`Run:`, the skill's routing line, rewritten in place since 2026-11-19,
`Your answer, <date>:`, `Claude, <date>:`, `Status:`). `#backlog`'s fields:
`Flags` (Critical, Ask first), `Plan`, `Brings it back`, `Commit`, `App`. Through
`#tarefa` it has `iniciativa`, the item's phase: one of the six
`#iniciativa` nodes under 🔘 Aleph (Phase 1 to Phase 5, and Unscheduled),
each part of 🔘 Aleph by its `projecto`; `estado`, its state (`activo`
open, `em curso` while it's built, `pausado` parked, `terminado` ticked);
and `criada` and `concluída`, set by Block created and Task done. A new
item takes Phase 1 and `activo` unless it waits for a later phase. Work
starting on an item sets `em curso`. Parked is a row under ✅ Tasks
holding the parked items (since 2026-11-16; a search node before): parking
an item sets `pausado`, gives it Unscheduled or its phase, and moves it
from its area into Parked; unparking moves it back.
One backlog serves both apps (since 2026-10-22,
`docs/plans/backlog-in-aleph.md`, The apps): `App` names the apps an
item's work changes, Desktop, Phone or Server (`packages/api`), one or
more. The area stays what the user sees, and the phase says when. Filing
sets `App` from the user's words. The phone reads the graph and captures
into today, and edits nothing else, so typing, editing, dragging,
Settings, History and the Graph are Desktop. "Phone", "iPhone",
"mobile", or a screenshot with iOS's status bar is Phone. A change to
what a row or a page shows is Desktop and Phone, since the phone draws
its rows itself (M3's row checklist); so are the snapshot and the filing
of captures. An item about the docs or the backlog itself takes none.
When the words fit both apps and nothing picks one, ask, in one question,
before filing or coding. A capture made on the phone stays on its day
until the user moves it to the Inbox. The Phone search under ✅ Tasks
lists the open items that carry Phone.
A shipped item is ticked right after the
implementation's commit, with its `Status:` row and the commit in `Commit`;
each filing moves the items ticked before it to Done
(`aleph://id/5ac5c530-957b-4655-b05a-fae7f93f658f`), under a new dated row
at its top. Where the skill archives to `docs/archive/done.md`, Done is the
archive: it holds every finished item, the ones from that file included
(moved in on 2026-10-19), newest first. Aleph's own part: Next Up's queue
is the current phase's stages from `docs/roadmap.md`, each naming the
items it takes, and "what's next?" checks the two ledgers below alongside
it. A decision round (the `backlog-decisions` skill) asks
about every item waiting on the user, starting from the Waiting on you
search (`#question`, or Ask first) and reading wider, and closes with a
checkbox row of its own at the queue's top naming the items its answers
unblocked: they go before the current stage, and the row is ticked once
they ship. Each queue row is a checkbox, ticked when its stage ships, its text
keeping the date ("25. Cmd+F names first, shipped 2026-10-20."): the
workspace's checkboxes and fields carry a state, and no emoji checkmark
stands in for one (the user's word, 2026-10-20). `TASKS.md` at the root
is a pointer; the file as it was is `docs/archive/tasks.md`, and
`docs/archive/done.md` points at Done.

The program plan lives at `docs/roadmap.md`: order, rationale, decisions,
and the design notes for stages still ahead. It holds no item lists.
`CLAUDE.md` is *how* to build, `docs/spec.md` is the original *what*,
`docs/roadmap.md` is *in what order and why*, the backlog is *what's open*.

**The roadmap is five phases, worked in order**: local single player, a
mobile companion, publishing and the first public release, multiplayer,
and the Aleph Federation Network. Each phase with stages has an ordered
queue. Work it in order. The sequencing has explicit reasons written next
to it, so if a stage looks skippable, check its rationale before
reordering, and never reorder silently. Phases and stages carry "decide
first" notes: raise those questions and get answers before writing code
for that stage.

Per the roadmap's own conventions: **one stage per PR, don't batch
stages**, and plan the stage in `docs/plans/<stage-name>.md` before
coding. Mark stages `(✅ shipped <date>)` in `docs/roadmap.md` as they
land, and move the stage's write-up to `docs/archive/roadmap-shipped.md`,
in the same commit as the implementation; its items are ticked in the
backlog right after it. That commit also raises Aleph's version, the
root `package.json`'s `0.phase.stage` (the stage, or the phase at its
first stage), and gets a local tag `v0.phase.stage` (since 2026-11-14,
`docs/roadmap.md`, Cross-roadmap conventions). `docs/archive/` is frozen history; nothing there is
current guidance.

The structural-debt ledger for the view layer lives at
`docs/architecture-audit.md`. Read this **before** adding any feature that
touches block rendering, and consult its remediation backlog whenever the
user asks "what's next?" — it tracks rule §10 violations alongside the
forward roadmap.

The visual counterpart — design tokens, primitive components, ad-hoc CSS
drift — lives at `docs/design-system.md`. Read this **before** adding any
new visual primitive (chip, button, empty state, color, spacing). Same
hygiene as the architecture audit: shipped items marked, no silent
additions. When the user asks "what's next?", check both alongside the
forward roadmap.

The efficiency ledger lives at `docs/efficiency-audit.md` (since
2026-10-21): every read and write a gesture makes that its work doesn't
need, counted at four sizes up to 100,000 blocks, against the target of
1,000,000 blocks with every gesture a quarter second or less. Read it
**before** adding a read or write path, a background job, or anything that
runs per row or per write, and measure a change with `pnpm efficiency`
(`docs/plans/efficiency-audit.md`). Same hygiene as the other two; check it
with them when the user asks "what's next?".

The copy guide lives at `docs/voice-and-words.md` (since 2026-11-18): the
voice, the words, the mechanics and the patterns for every string a person
reads. Read it **before** writing or changing any such string: helper text,
a placeholder, an empty state, a status line, a toast, a dialog, an error
that reaches the screen, a tooltip, a first-run tip, a label. The strings
themselves are listed in `docs/copy-audit.md`, and the rewrite that brings
them to the guide is planned in `docs/plans/copy-rewrite.md`.

These instructions apply to every session. Follow them without exception.

---

## Repository Structure

aleph/
  packages/
    desktop/    ← Electron app (TypeScript) — the client
      electron/main/   ← main process: SQLite, org sync, services, IPC registry
      electron/preload/← the renderer's one bridge
      src/             ← React renderer
      e2e/             ← Playwright specs against the packaged app
    org/        ← Org parser and serializer (pure TypeScript) — the format contract
    api/        ← Instance server for the published graph (Node.js, TypeScript) — the server
    shared/     ← Shared types, constants, utilities
  docs/
    spec.md     ← Product specification (read this for context)
    roadmap.md  ← The phases, in order, and why
    plans/      ← One plan per stage
  CLAUDE.md     ← This file
  TASKS.md      ← A pointer to the backlog, which lives in the workspace
  docker-compose.yml
  .env.example

New capabilities are added as new packages. Nothing is bolted onto existing ones.

---

## The Org Files Are the Source of Truth

The workspace is a folder of `.org` files (EA12a, `docs/plans/ea12-the-folder-of-org-files.md`):
`home.org`, `tags.org`, `properties.org` and `favorites.org` at its root, a file per
month in `calendar/`, and the Library's pages in a file per month of their making in
`library/`. The Calendar, the Library and a year have a file of their own
(`calendar.org`, `library.org`, `calendar/2026.org`) only while it says something a load
wouldn't make anyway (EA12c, `@aleph/org`'s `quietTop`). Together they are the canonical store for
the private graph; a folder holding `home.org` is a workspace. A load reads them joined
into one text (`@aleph/org`'s `joinFolder`), so the load and its passes read the folder as
they read one file; the writer cuts the same walk into the files (`serializeFolder`).
SQLite is a derived index, one per workspace, kept between launches: it must always be
what a load of the org files would build. Anything the user makes must reach the files.
Graph positions and image widths, which a load can't rebuild, live in the index with a
copy of each in the folder's hidden `.aleph/` (positions in 64 files by group,
`graph-places.ts`, EA14d part 5), reconciled at every open, beside the
workspace's settings (V2, `docs/plans/v2-self-contained-workspace.md`), which a session
keeps in its index too, a row a setting (`workspace_settings`, `keepSettingsIn`, EA13c).
The document between your devices keeps all three, but a run of the whole graph's
layout, which only its files carry (`graph_layout`, by slot), and the computer that writes the
files writes their copies, naming each version in its `device.json`: an open or a write
takes a named version as read, and a change nobody named as an edit by hand
(`workspace-files.ts`, `CopyRules`). The trash keeps
its blocks' rows in the index across opens, and as Org in `.aleph/trash.org`, each entry
written as the org file writes the block where it stood, with `:TRASHED:` and the places
it held; a rebuild loads it with the org file, and a session writes it before the org
file. A row that hangs only under a trashed block has a trash row of its own naming that
block (`root_id`, settled by `settleTrashHeld`), so every statement that leaves the trash
out leaves it out too (EA4, `docs/plans/ea4-trash-from-the-index.md`).
The phone reads the graph from `.aleph/snapshot.json`, which the desktop builds on a
thread of its own and writes once its saves settle (`org-sync/snapshot-builds.ts`, EA12b),
and sends each capture as `captures/<id>.json`, which the desktop files
under its day and deletes once the file holds it (M2, `docs/plans/m2-snapshot-and-captures.md`).
A view the user configures (a search node's query, a sort, filter or group, a trail)
is something they make: it is a block in the file. Transient view state (collapse,
scroll, window) stays out of it. The Library's view is the exception (EA12c): the files
hold its pages in the order they were made, whatever it shows, and its view lives in
the settings (its `library` section, in the drawer's words), which every open and every
take of another device's settings bring into its view row (`applyLibraryView`); a load
gives it Created, newest first.

Version history is git, kept out of sight: one repo per workspace in app data
(`workspaces/<key>/history.git`), each version a tree of the folder's org files, a commit
hashing the files that changed since HEAD alone (a large version's changed files are
scanned for its message in the jobs process, `history/version-scan.ts`, beside its
queue), and every version carried in the folder
in `.aleph/history/`, a git bundle a month holding what the months before it lack (EA12d),
from which an open with no repo rebuilds it, reading them in order (V2).
With other computers in the folder there is one History (EA13c): the computer that writes
the files commits the versions and writes the bundles, naming the version its last bundle
holds; the others commit none and read its bundles in, and a computer takes the role once
it holds that version.
What Aleph last wrote to each file has a copy beside the index (`workspaces/<key>/written/`,
`LastWritten`), the base a file changed outside Aleph is read against. Never
put a `.git`, a lock file or a live database in the workspace folder, which syncs
(`docs/plans/workspace-vault.md`; the design is `docs/roadmap.md`, Versioning and
history).

The write path is (`docs/plans/org-sync-refactor.md`):
  User edits in the UI → local data service → a main-process service writes SQLite →
  a debounced writer saves the folder's files (1 s after the last write, and on quit). It
  keeps no model of the workspace (EA12b, `docs/plans/ea12-the-folder-of-org-files.md`,
  §3): temporary triggers record what the writes touched, `touchedFiles` finds the files
  that reaches, and each is rendered alone from the index, the last few files written
  kept with what they read (`HeldFile`, `org-sync/file-scope.ts`), so a save reads again
  only the blocks it named; it writes only the files whose text changed, each through
  app data and a rename, several behind a list an open finishes (`workspace-folder.ts`,
  EA12a). Its texts' blob ids are hashed and their files staged through the thread pool,
  and the save lands in one tick, the renames with their record (`save-flight.ts`,
  EA15b): anything that reads the folder, its record, Aleph's copies or History's
  pending versions lands a save in flight first (`settle` in `workspace-session.ts`),
  and a large file is written in one request (`writeWhole`). `org-sync/org-writer.test.ts` holds every file of the folder, after each save,
  equal to a full render, and joined into the text the index renders whole: extend it,
  and the triggers and `touchedFiles` in `org-writer.ts`, when a heading's text reads a
  new table or another block's fact; `touchedFiles` reaches a tag whose task setting
  names a changed block. Each write records each file it wrote in the index
  (`org_files`): its git blob id, size and time. The idle check renders the files the
  saves wrote since it last ran, each alone from the index (`org-sync/file-scope.ts`,
  `renderFiles`: a file's blocks found from its node down, with what their text reads
  from other files read exactly), and `org-writer.test.ts` holds every file rendered
  alone to the full render: a fact a heading's text reads from another block joins
  `SerializeModel.loadFiles`.
  A value whose label follows its node writes the node's name, so a rename writes the
  node's row alone (EA15b part 2): the save writes the node's heading, `labels_behind`
  lists the node, and once the writes pause the session asks the writer for its
  holders' headings a step at a time (`stepLabels`, a few files a step, sized to its
  files, a node's first steps smaller; a step renders its holders into the writer's
  kept files and writes nothing, and one save lands what the steps rendered about once
  a second, at eight files, or at their end (`landSteps`), after asking the folder as
  any save does; a write in between going first, its save taking them too). A node
  leaves the list with the landing of the save that wrote its last holder (`landed`);
  the rows rendered and not yet written live in the writer alone (`unsaved`,
  `ahead()`), so a crash loses no more than a second of rendering, and everything that
  waits for the list waits for them too (`labelsBehind`). A quit, which writes as far
  as half its hold allows, or a crash resumes at the next launch. While a node is
  listed, the names its holders' files may still hold are kept in
  `labels_behind_names` (migration v42: the name from before by the trigger, each name
  a render writes by the writer), and written out as `.aleph/labels-behind.json` by
  the computer that writes the files, before the files of each save and after the
  landing that clears a node. A label read from a file for a listed node follows it
  when it is one of those names (`followBehind`, `services/labels-behind.ts`): a load
  takes the note as `behind`, a reload reads the index's list and lists a rename it
  makes itself (`listBehind`). The index is what a load of the files with the note
  builds: `reload.test.ts` holds a reload to that, and `labels-catch-up.test.ts` a
  rebuild after a quit mid-catch-up. What reads
  the folder whole waits for the list to empty as it waits for a save in flight: the
  idle check and the check at quit, History's next version (`versionWaits`: no version
  holds a file half caught up, and the one after the catch-up takes every file the
  index records), and a rebuild from the files (Rebuild Index writes the holders first,
  the rebuild behind the window starts after). `org-writer.test.ts` holds the files
  before the catch-up to a full render but for those holders' labels, and after it to
  the render; `labels-catch-up.test.ts` holds the session's steps, quit, waits and
  relaunch, and `labels-steps.test.ts` the landings, a write and an edit from outside
  between steps, and the quit.
  Each call's writes reach every window as one change set, what they changed by kind
  (EA6, `docs/plans/ea6-every-write-says-what-it-changed.md`), recorded by temporary
  triggers beside the writer's (`change-sets.ts`): a table a window shows joins
  `WATCHED` there and `TABLES` in `change-set-check.ts`, and `change-sets.test.ts`
  holds each change set to what a window shows. A window lands them through one map
  (`src/lib/land-changes.ts`, in `DataVersion`), with the edit that made them: a hook
  that shows something new subscribes to the topics the map notifies, says what a
  list of entries shows (`useShowBlocks`), and registers with the window's check
  (`useShownCheck`, `lib/shown-check.ts`), which the e2e harness runs. A list's
  rows bring what they draw (`RowFacts`: their counts, fields, own list and the tags
  of the nodes their links point at), so a row reads nothing as it mounts: a new read
  that lists blocks gives its rows the same (`completeRows`), and `row-facts.test.ts`
  holds each fact to the read it replaces; a row with no list reads its own.
  A list past 500 rows is read by window (EA10, `docs/plans/ea10-long-lists-by-window.md`):
  `read_children_windows` (`services/list-window.ts`) and `read_entries_windows`
  answer its length and the rows of a window, and the window holds it as runs
  (`src/lib/held-list.ts`, `DataVersion`'s `shownRows`; `useListWindow` for a list of
  entries). A new kind of list reads by window, and `list-window.test.ts` holds each
  window to its slice of the whole read; an edit at the key lands in a run only where
  its rows place it (`fitEdit`). A long list a view sorts or groups keeps its order in
  the main process (`services/list-kept.ts`), each change set moving the rows it
  changed: a new sort key, or a write that changes one without naming its row, joins
  its re-test, which `list-kept.test.ts` holds to a sort of the whole list after each
  write of a walk.
  A list's filter (`:FILTER_QUERY:`, docs/plans/view-filter.md) is kept in the
  main process too (`services/list-filter.ts`): each change set re-tests the
  rows it names under a filtered list and names the lists whose shown rows
  changed in its `lists`; a window under it reads with `within`.
  `list-filter.test.ts` holds the kept rows to a fresh build after each
  write of a walk.
  A search node's results are kept in the main process (EA8,
  `docs/plans/ea8-search-kept-current.md`): `services/search-kept.ts` re-tests the
  blocks each change set names against the queries it could change and names the
  nodes whose results changed in the change set's `results`, and a query run whole
  goes to the search thread (`search-worker.ts`). A new clause kind joins
  `keptByRetest` in `@aleph/shared` and the queries of `search-kept.test.ts`, which
  holds every node to a run of its query, and the window to reading it again, after
  each write of a walk. A clause that reads the node a value names (its text, its
  links, its place) joins `valueReadsOf` there: a write to such a node runs those
  queries whole once writing pauses, and re-tests none of its holders (EA15b part 2). Its re-test reads the rows it tests and builds no list from
  the tables, which `statement-scans.test.ts` holds (P5,
  `docs/plans/p5-every-search-node-kept.md`); a count a query reads is kept in
  `services/kept-counts.ts`, held by `kept-counts.test.ts`.
  The Graph is kept in the index (EA14b, `docs/plans/ea14-the-graph-at-a-million.md`):
  persistent triggers (migration v24) log each block whose edges a write can
  change into `graph_pending`, and `settleGraph` (`services/graph-kept.ts`)
  reads those blocks' edges again, by the rule `projectGraph` applies whole,
  before every read of the graph and every change set, which carries what it
  changed by slot (`ChangeSet.graph`); a window's copy
  (`src/lib/held-graph.ts`) opens from the kept chunks and takes them. The
  window holds the graph by slot, reading ids and labels by slot as it needs
  them (`src/lib/graph-names.ts`, EA14d part 3), and saves the places it
  finds by slot (`saveGraphPlaces`), naming the change set its copy held,
  so a slot another node took since keeps none: a new write by slot names
  it too. A value that lives only in its field draws no node: its links
  are drawn from the rows holding it (`drawnAs`, `graph_folded`,
  `docs/plans/graph-values.md`). A new
  kind of edge, or a write that changes what one reads, joins both rules and
  the triggers, and `graph-kept.test.ts`, which holds the kept graph to a
  whole projection, and a window's copy to it, after each write of a walk.
  The semantic index takes what each change set names (EA9,
  `docs/plans/ea9-semantic-index-by-change.md`): the session gathers it,
  and once the saves settle the worker builds by id the documents it
  reaches (`semantic/indexer.ts`, `reachOf`) and names the Related lists
  and meaning clauses its vectors changed. A document that reads something
  new joins `reachOf`, and `indexer.test.ts`'s walk and rule tests, which
  hold every pass to a whole one; what it writes joins `DOCUMENTS_VERSION`.
  Every place a search is typed matches by one rule, `@aleph/shared`'s
  `search-words.ts` (S5, `docs/plans/s5-one-search.md`), and reads one
  full-text index, `search_words`, which its triggers feed with each row's
  words as the rule cuts them (`db/search-words.ts`): a new search calls the
  rule and the queries of `services/search-match.ts`, and a list held in
  memory ranks by `rankByWords`. `db/search-words.test.ts` holds the index to
  the rule after each write of a walk; a change to how a row's text is cut
  goes through `db/search-words.ts`, and a short search reads the newest rows
  it lists (`services/newest-walk.ts`), never every match.
  A row's gesture lands at its key first (P4, `docs/plans/p4-instant-row-move.md`):
  the window computes its edit from the lists it shows (the rules in
  `@aleph/shared`'s `outline-edits.ts`), lands it in the key's commit
  (`DataVersion.landEdit`), and sends it as one call, `apply_outline_edit`, which
  runs it through the same services in one transaction and refuses it whole when
  the window's rows were stale. A rule returns null for anything it can't make
  exactly, and the gesture goes the way above. `outline-edit.test.ts` holds each
  rule to the main process's read over a random walk: a gesture or a write path a
  rule reaches joins it.
  Each write reaches the document your devices keep in step (EA13a,
  `docs/plans/ea13-devices-in-sync.md`): Loro in 4,096 buckets, a block's
  bucket a hash of its id (`@aleph/shared`'s `document.ts`), kept in app data
  (`workspaces/<key>/document.db`) with this device's log and the base in the
  folder's `.aleph/devices/` and `.aleph/document/`. Temporary triggers of its
  own (`document/triggers.ts`) name what a write changed of what it keeps;
  once the call has answered, the translator (`document/translator.ts`) reads
  each again in the document's form (`document/reader.ts`: what the files
  hold, a name another block shows kept by id, a value written as its own line
  kept as that line, a year, month or day the files leave out left out, times
  to the minute) and loads a bucket only where a record reads differently from
  its projection. `document/document.test.ts` holds the document to the index
  after each write of a walk and to a seed of the saved files after each of
  the writer's cases: a table, column or rule the files gain that the document
  must keep joins the reader, and the write that changes it the triggers.
  Another device's writes come in by its log (EA13b): the session takes what
  each log gained at its poll and as `.aleph/devices/` changes, writes the
  index from the records (`document/applier.ts`), then the repairs a merge
  leaves (`document/repairs.ts`), and on the computer that writes the files
  the upkeep a merge needs (`document/merge-upkeep.ts`). One computer writes
  the files and does the chores, the one in use (`document/role.ts`, each
  computer's part in its `device.json`). Another saves into its log alone,
  holds back the files its render reads otherwise (`org_files_ahead`), and
  takes a file a writer named as written. Anything that writes the folder's
  shared files asks `role.writing` first: the base, History's versions and
  bundles, and the `.aleph/` copies too (EA13c). A computer new to a workspace
  another has seeded joins its document from the base and the logs, never
  seeding its own (`WorkspaceDocument.join`): into an index loaded from files
  a writer named with the base (`Tenure.held`) it reads what the logs changed
  past it, else every block. That holds while a load of the files a writer
  saved reads as its index in the document's form, which `document.test.ts`
  holds over random walks: a state the index keeps and the files can't
  joins the reader's projection, or `namesTrashed` (EA13d).
  A write the org files don't hold reaches the log once the writes pause.
  `devices.test.ts` holds two devices alike after each crossing of a walk,
  each device's document to its own index, and a third joining late, and
  `writer-role.test.ts` holds the role with two sessions, cut off from each
  other too. A take sets the projections of the records it changed to what
  the document holds (`Applier.project`), and a state a merge leaves that no
  gesture makes, which a load of the files would build otherwise, joins the
  merge's upkeep (`merge-upkeep.ts`): the Library's filing, a hidden field
  given a value.
  At launch (`docs/plans/p1-index-outlives-launch.md`), a folder whose every file has its
  recorded size and time opens the kept index with no load and no file read (a file whose
  size or time moved is read, and is no change while its blob is the recorded one); one
  another version of the load built
  (`org-sync/load-version.ts`, EA11, `docs/plans/ea11-a-reload-that-takes-what-changed.md`)
  serves while a worker builds a fresh one behind the window (`rebuild-behind.ts`), which
  takes what the session wrote meanwhile by heading and swaps in. A commit that changes
  what a load builds from a given file raises `LOAD_VERSION`, and `load-version.test.ts`
  fails until it does, for what its corpus (`org-sync/corpus/`, a workspace folder) holds:
  a heading shape a load gains joins the corpus. Files changed while Aleph was closed open
  by heading. A file changed outside Aleph is never written over (LR1,
  `docs/plans/live-reload.md`): a watch on the folder reloads it in place, by heading,
  from what Aleph last wrote to it (EA11, `org-sync/reload.ts`: the
  load's walks read both texts, and only what reads differently is written, through the
  session's triggers; `reload.test.ts` holds it to a full load over random edits, so a
  heading shape or pass the load gains joins its edits). It reads the changed files and
  the files of the nodes above them (`reloadByFiles`, EA12a); what the others hold is
  the index's (`IndexFiles`), and where the comparison needs another file it writes
  nothing and asks for it (`NeedFiles`): a new place the reload reads another file's
  blocks joins those asks, and `reload.test.ts`'s walk by file, held to a full load of
  the folder. It merges by heading with an edit Aleph holds
  unsaved, a heading changed on both sides keeping Aleph's text with the file's beside
  it as a copy; a launch loads it, and History keeps every version. A state the session keeps that a load would not rebuild (a trashed
  block's rows, a field's `trashed` source, a field row whose last value went) is settled at the next open, and
  `org-sync/kept-index.test.ts` holds the kept index equal to a rebuild: extend it when
  adding such a state. A year, month or day the file leaves out (one holding no rows) is the
  index's own: kept through every open, and made again with its id by a rebuild
  (`keepCalendarBlocks`), as a placement's id is, so a page, Recent or an undo step on it
  finds it after a reload.

**Writing the workspace from outside** (since 2026-10-19,
`docs/plans/backlog-in-aleph.md`). A script can change the workspace through
Aleph's own services, beside a running Aleph or with none.
`packages/desktop/scripts/backlog.ts` is the one that does: it loads the folder's
files and the trash file into a throwaway index, makes its ops with the main-process
services (`createBlock`, `movePlacement`, `updateBlock`, `setBlockNote`, `addTag`,
`removeTag`, `addPropertyValue`, `setTaskState`, `deleteRendering`, and for a
new field or search node `createPropertyDefinition`, `addTagProperty`,
`setSearchQuery`, `setBlockView`, and a field's settings
`updatePropertyDefinition`), renders
them with the serializer, checks that a save of the result writes them back
unchanged, and writes the trash file, then each org file it changed, by a rename,
several behind a list. It refuses files
that changed while it ran, or ones a full render would rewrite elsewhere. A running Aleph reloads the
result (LR1), and History keeps the version before. Its ops take any block;
only its named refs are the backlog's. It is the base of an API. Its limits:
nothing in the app answers a caller, it runs from the repo, the app's undo
never reaches its changes, and a heading the user holds unsaved keeps their
text with the script's beside it as a copy. Its writes skip rule §11's approval
only because a session the user directs is the user's hand. A feature that
writes the workspace from outside (the API and MCP server Parked in the
backlog, import) starts from this path and from rule §11, and moves the ops out
of the backlog's script once a second caller needs them.

The org files' structure encodes the block hierarchy:
  - Org heading nesting = parent/child relationships
  - Org heading sequence = sibling order
  - Org IDs (`:PROPERTIES: :ID: uuid :END:`) = stable block addresses; every block
    heading carries one (below)
  - The folder's layout (`@aleph/org`'s `folder.ts`, EA12a): each of Root's anchors, each
    year and each month starts a file named for it, which holds the node's own lines at
    its top (the drawer, Org's file-level one, then its heading as `#+title:`) and its
    children as level-1 headings; a heading's level is its depth under its file's node.
    The Calendar's, the Library's and a year's file is written only while it holds
    something beyond its id and title: their ids are fixed or their date's
    (`yearBlockId`), their times say nothing, and the join makes them where no file
    holds them (EA12c).
    The Library's pages are written in a file per month of their making, and the Library
    keeps them in the order they were made; rows go in a day, never straight under the
    Calendar, a year or a month. The folder is Root, which no file holds: a load makes it
    from Home's creation. Files the layout doesn't name are left out of the load.

The SQLite index exists for fast querying. It is never the source of truth.

### Org File Serialization Rules

These rules govern how the SQLite state is written back to the `.org` files.
They exist to keep the org files valid Org, readable, and stable across a
load and a save. See `packages/org/src/serialize.ts` and `folder.ts` for the
format contract.

1. **Every block heading carries a property drawer**, with its `:ID:`,
   its `:CREATED:`, and `:UPDATED:` where it says something, as Emacs
   writes them, in the workspace's home zone wherever the Mac is (since
   2026-11-04, `docs/plans/home-time-zone.md`): `timeZone` in
   `.aleph/settings.json`, the Mac's zone at an open that finds none. The
   index records the zone it read the files in, every render writes them
   in it, and an open whose home zone is another reads the files again; a
   load dates a calendar day at its midnight there. The clipboard is the
   Mac's, in its zone. Since 2026-09-29 (`docs/plans/row-ids-and-times.md`)
   every block has a stable identity and keeps its times across launches:
   plain rows, tag blocks, calendar years, months and days, containers,
   definitions and anchors alike. Since EA12c (2026-11-04,
   `docs/plans/ea12-the-folder-of-org-files.md`) a new block's id is a
   UUIDv7 holding when it was made, from `@aleph/shared`'s `newBlockId`, the
   one maker every caller uses. `:CREATED:` is written on every heading,
   whatever the id holds, so plain Emacs and any other Org tool show when a
   row was made: since 2026-11-21, at the user's answer of 2026-11-20, which
   reversed EA12c's trim (written then only when the id held no time or
   another minute). `:UPDATED:` is written only when its minute is not the
   creation's. A load reads a missing `:CREATED:`, in a file an older build
   wrote, from the id, to the minute, and a missing `:UPDATED:` as the
   creation. A year of the
   Calendar takes its id from its date (`yearBlockId`), and since EA13 a
   month and a day theirs (`monthBlockId`, `dayBlockId`), so two devices
   that make a day apart make one; their id holds their date's midnight in
   the home zone, as a UUIDv7 holds its time. The Calendar, the Library and
   a year write no times (`isQuietNode`), so their files stay unwritten
   while they hold only their id and title. The drawer then
   carries whatever else the block has, in a
   fixed key order: `:ALIASES:` (its other names, in org-roam's quoting,
   `docs/plans/other-names.md`), `:ORIGIN:` and `:CHANGED_BY:` (where it
   came from when it wasn't typed in Aleph, and the app that changed it
   since your last edit, `docs/plans/mcp-and-api.md`), `:KIND:`, `:QUERY:`, `:FROM:` and `:TO:`
   (a trail's question, each a link, `docs/plans/trail-queries.md`),
   `:NOTER_PAGE:` (a
   clipping's place in its PDF, org-noter's location) and `:NOTER_DOCUMENT:`
   (the PDF a clipping came from, kept on the clipping and on the row it was
   made under, and on any heading that names one,
   `docs/plans/media-figures.md`), a list's view
   (`:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`, `docs/plans/views.md`), the template
   marks, `:REQUIRED:`,
   `:HIDDEN:` (the tag fields × took off this block, by their drawer keys,
   `docs/plans/p3-tag-changes-without-a-row-per-block.md`),
   `:TEMPLATE_DELETED:` (the rows of its tags' Templates whose copies you
   took out of it, as links, `docs/plans/template-rows-you-delete.md`), and
   one line per property value. An empty field writes nothing: a block's fields are read
   from its tags. A tag block's drawer carries its own
   keys after the times: `:COLOR:`, `:EXTENDS:` (the tags it extends, by
   name, `docs/plans/t7-tag-inheritance.md`), `:CHILDREN:` (the tag a row
   made under one of its blocks takes, by name), and its task setting,
   `:TASK:`, `:TASK_FIELD:`, `:TASK_DONE:`, `:TASK_TODO:`
   (`docs/plans/t9-tag-driven-tasks.md`), then `:CLIPPINGS: on` on the
   one tag every new clipping takes (Settings › PDFs), then `:ALEPH_ROLE:`
   on a tag Aleph relies on (rule 12); a field's drawer ends with its own. A note (body text
   under the heading) follows the drawer. The trash file alone closes a
   drawer with `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4); the org
   file never writes them, and a load ignores them there.

2. **Placement lines stay bare.** A heading with no drawer whose whole text
   is one link is how the file marks a placement: a node's own placement
   elsewhere (`[[id:…]]`), a reference placement or a `Fields` binding
   (`[[ref:…]]`), a pin. Never give one a drawer: it would load back as a
   block of its own holding the link, and the placement would be lost.

3. **One heading per `:ID:`, across the folder.** Aleph writes each block
   once, in full, at its home placement, in the file that holds it, and link
   lines everywhere else. A second heading with an `:ID:` already loaded,
   which only an edit outside Aleph makes, loads as a copy with a fresh ID,
   in the file read second (the files are read in the layout's order). A property value that keeps children has no place
   of its own: its heading, `:KIND: value`, is written under its first
   holder (`docs/plans/fields.md`, FD5). A value holding a web link with a
   label writes its own line, as one holding a file link does, since its
   label alone would lose the address.

4. **The file outlives the app.** Read the file in plain Emacs with Aleph
   gone. A feature that leaves it unreadable or unnavigable there, or loses
   what the user made, needs a written reason in its plan. `ref:` links,
   which need a small elisp companion, are the standing example. New drawer
   keys are written only when they differ from the default.

---

## Two Layers — Keep Them Separate

Aleph has two distinct layers that share a block model but are otherwise independent:

- **Private graph**: org file on disk + SQLite index. No server required, no auth required.
- **Published graph**: instance-hosted, tRPC API, requires a key pair.

The UI never conflates these. Local operations go through the local data service.
Remote operations go through tRPC. The data service interface abstracts the
difference — components and hooks never know which layer they're talking to.

---

## Architectural Rules

These are non-negotiable. Never violate them, even for speed or convenience.

### 1. Components never touch data directly
All local data access goes through the local data service.
All remote data access goes through tRPC procedures.
Business logic lives in `packages/desktop/electron/main/services/` or `packages/api/services/`.
Never put business logic in components, hooks, or routers.

### 2. One responsibility per file
- tRPC routers → routing only, call service functions
- `api/services/` → remote business logic only
- `desktop/electron/main/services/` → local business logic only
- `desktop/src/services/` → the renderer's data service and undo history, no business logic
- React components → render UI only, call hooks
- `desktop/src/hooks/` → data fetching and state, bridge between components and services

### 3. Shared types first
When implementing any feature touching multiple packages:
1. Define types in `packages/shared/` first
2. Implement the service (local or remote)
3. Implement the hook and component
Types are the contract. They come before implementation.

### 4. No hardcoded environment values
Never hardcode URLs, ports, API keys, secrets, or environment-specific strings.
All such values live in environment variables, imported from a central config module.
Every new variable must be added to `.env.example` with a description.
The `.env` file is never committed.
This applies to the published graph layer only — the local layer has no
environment-specific configuration by design.

### 5. Published graph block integrity
Every published block must include:
- `author_pubkey` (the author's ed25519 public key)
- `signature` (ed25519 signature over the block's canonical JSON)
- `created_at`, `updated_at`
The instance must verify the signature before storing any block.
The signature is the access-control mechanism — only the key holder can publish or update their blocks.

### 6. Migrations are forward-only
The index's schema starts from one baseline (`db/schema.ts`, 2026-10-13).
Every schema change after it is a new migration at the end of the list in
`db/migrations/index.ts`. Never edit an existing migration. Never modify the
database directly. If something needs to be undone, write a new migration.

### 7. Rendering decoupled from querying
Search node results are fetched by a query layer independent of how they are
displayed. New view types are new renderers, not changes to the query system.

### 8. AI provider abstraction
No component or service calls Anthropic or OpenAI APIs directly.
All AI calls go through a provider-agnostic interface.

### 9. No server-side in-memory shared state
Avoid anything that breaks under horizontal scaling.
Background jobs must be queueable and retriable.

### 10. Decorate, don't duplicate (outline-everything)
Every block has exactly **one** rendering primitive. Context-specific
affordances are decorations layered onto that primitive, driven by the
block's kind. **Whenever you reach for a parallel component, that's a
refactor signal — not a shortcut.**

This is the UI-layer expression of "everything is a block": just as the
data model has no distinction between original and reference, the UI
must have no parallel renderers for the same conceptual entity. A
property definition rendered in the tag schema panel and one rendered
in the Properties anchor are the same block — they must surface the
same affordances (type chip, multi flag, name editor) automatically.

Practical rules:
- Before writing a new component for a "special case," look for the
  existing row primitive (`OutlineItem`, `BlockRowShell`, etc.) and
  check whether a decoration on the existing row, keyed off block kind
  or context, is sufficient.
- If yes (default): extend the row primitive. The affordance surfaces
  automatically wherever that block kind appears.
- If genuinely no (functionally impossible — e.g. a chart over a
  result set): document the exception in the commit message and keep
  the deviation local.
- When touching code near a duplicated renderer, consolidate it (or
  file a concrete follow-up) rather than building next to it.
- Specializations are wrappers/decorators, not replacements.

This applies just as strongly to references sections, value fields,
embeds, and any surface that displays blocks. They are
outline-everything candidates by default.

### 11. Outside writes wait for approval
Content written by anyone or anything other than the user (an AI provider,
another author's change to a block the user embeds or copied) reaches the
graph only as a change the user approves. Aleph's upkeep of the user's own
edits stays automatic: Library filing, template copies following their
source, labels following renames, the desktop filing the phone's captures.
This extends the AI sandbox (spec §2, §16) to every outside source.
A Claude Code session the user directs is the user's own hand, as a script
they run is: its writes to the workspace (the backlog, through
`pnpm backlog`) reach the file directly, and History keeps each version.
So is a connection the user turns on (the MCP and the API, off until then,
`docs/plans/mcp-and-api.md`, 2026-11-14): turning it on is the approval,
its writes reach the graph directly, each an undo step named for the app
that made it, recorded in the activity log and kept by History.

### 12. What Aleph makes, you can rename
Every tag, field and value Aleph makes for a feature takes any name the
user gives it, in Tags, in Properties, on its row or in Settings, and the
feature keeps working from the moment of the rename, with no step in
between where it falls short (the user's rule, 2026-11-17,
`docs/plans/own-tags-and-fields.md`). Today that is #place and the places'
part-of field, #page and a kept page's Address, Kept, Archived at, Local
copy and Picture, and the places the lookup names.
- Aleph finds a tag or a field it relies on by its role, `:ALEPH_ROLE:` in
  its drawer (`blocks.role`, `services/own-roles.ts`; the roles are
  `OWN_TAGS` and `OWN_FIELDS` in `@aleph/shared`). Its name in the code is
  only the one it's first made with. A new one joins those lists.
- A value Aleph matches against an answer from outside (the lookup's
  "Porto") matches the node's other names too, and a rename keeps the old
  name there (a place, `relabelRename` in `labels.ts`).
- A tag replaced by another hands its role on, inside the replace's undo
  step (`setOwnTagRole`).
- `places.test.ts` and `keep-page.test.ts` rename each one and run the
  feature again: what a new feature makes joins them.

---

## Before Writing Any Code

1. Read the relevant section of `docs/spec.md` for the feature you are building,
   as background: check it against the code and the plans (see the top of this file).
2. Determine whether this is a local (private graph) or remote (published graph) operation.
3. Check that your approach conforms to all architectural rules above.
4. Define shared types in `packages/shared/` before writing any implementation.
5. If the task is ambiguous or has architectural implications, stop and ask.
6. For anything the user sees, list its states and the motion each takes
   (`docs/design-system.md`, Motion: every new piece of UI names its
   motion) in its plan, or its commit when it has none, and build them
   with it.

---

## Critical Paths That Must Have Tests

- Block promotion and demotion logic
- Version creation and pruning
- Orphan detachment on trash
- Embed edit propagation
- Publishing and unpublishing a block
- Block signing and signature verification
- Handle resolution (well-known endpoint parsing)
- Org file → SQLite index sync
- Related blocks' ranking and what it leaves out
- All tRPC procedures that write to the database

---

## Running Tests and Builds

`docs/testing.md` is the routine every session and every subagent follows
(written down 2026-11-19, the routine itself unchanged since 2026-11-04).
Read it before running a test, building the app, or touching the app the
user has open. Its hard rules:

- A change lands with the tests that hold it: a bug with one that fails
  before the fix, behaviour the user sees with an e2e spec.
- Unit tests: only the files a change touches, `pnpm test:guarded <files>`
  in `packages/desktop`, never plain `pnpm test`. The full suite once a
  stage, at its end, after asking the user.
- E2E against a build in your scratchpad (`E2E_APP`), with
  `env -u ELECTRON_RUN_AS_NODE`. Never package into `release/` while the
  user's Aleph runs: it has crashed it twice.
- Stop a test's app by its pid, never by bundle id.
- The user's own Aleph is rebuilt and relaunched at the end of the work by
  the session that did it, never by a subagent; their iPhone likewise.

---

## No Orphaned Code

When removing or refactoring a feature, remove all associated code:
types, routes, services, hooks, components, and migration references.
Do not leave dead code in the codebase.

---

## When in Doubt

If a task could be implemented in multiple ways with different architectural
implications, stop and ask rather than picking arbitrarily.
