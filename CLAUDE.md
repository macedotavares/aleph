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
current guidance. A plan that changes the engine writes its description into
`docs/engine.md` in its commit; CLAUDE.md gains a line only for a new rule.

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
    engine.md   ← How the engine works, area by area
    plans/      ← One plan per stage
  CLAUDE.md     ← This file
  TASKS.md      ← A pointer to the backlog, which lives in the workspace
  docker-compose.yml
  .env.example

New capabilities are added as new packages. Nothing is bolted onto existing ones.

---

## The Org Files Are the Source of Truth

How the engine works, area by area, is in `docs/engine.md`: read an area's
section there before changing it. This section holds the rules each area
keeps and the tests that hold them.

The workspace is a folder of `.org` files (EA12a, `docs/engine.md`, The folder
and its files). Together they are the canonical store for the private graph;
a folder holding `home.org` is a workspace. SQLite is a derived index, one per
workspace, kept between launches: it must always be what a load of the org
files would build. Anything the user makes must reach the files.

- **What a load can't rebuild** (graph positions, image widths, settings) is
  kept in the index with a copy in the folder's hidden `.aleph/`, reconciled
  at every open. A state the session keeps that a load would not rebuild is
  settled at the next open (`org-sync/kept-index.test.ts`, which holds the
  kept index equal to a rebuild): extend it when adding such a state.
- **Views.** A view the user configures (a search node's query, a sort,
  filter or group, a trail) is something they make: it is a block in the
  file. Transient view state (collapse, scroll, window) stays out of it. The
  Library's view is the exception (EA12c): it lives in the settings.
- **The folder syncs.** Never put a `.git`, a lock file or a live database in
  the workspace folder, which syncs (`docs/plans/workspace-vault.md`; the
  design is `docs/roadmap.md`, Versioning and history).
- **Saves** (`org-sync/org-writer.test.ts` holds every file of the folder,
  after each save, equal to a full render, joined into the text the index
  renders whole, and every file rendered alone to the full render): when a
  heading's text reads a new table or another block's fact, extend it, and
  the triggers and `touchedFiles` in `org-writer.ts`; a fact a heading's text
  reads from another block joins `SerializeModel.loadFiles`. Anything that
  reads the folder, its record, Aleph's copies or History's pending versions
  lands a save in flight first (`settle` in `workspace-session.ts`).
- **A rename's catch-up** (`labels-catch-up.test.ts`, `labels-steps.test.ts`,
  and `org-writer.test.ts` before and after it): what reads the folder whole
  waits for `labels_behind` to empty as it waits for a save in flight, and no
  History version holds a file half caught up (`versionWaits`).
- **Change sets** (`change-sets.test.ts` holds each change set to what a
  window shows): a table a window shows joins `WATCHED` in `change-sets.ts`
  and `TABLES` in `change-set-check.ts`. A hook that shows something new
  subscribes to the topics `src/lib/land-changes.ts` notifies, says what it
  shows (`useShowBlocks`) and registers with `useShownCheck`. A row reads
  nothing as it mounts (`row-facts.test.ts`): a new read that lists blocks
  gives its rows their `RowFacts` (`completeRows`).
- **Long lists** (`list-window.test.ts`, `list-kept.test.ts`): a list past
  500 rows is read by window, and a new kind of list reads by window. A new
  sort key, or a write that changes one without naming its row, joins the
  re-test in `services/list-kept.ts`.
- **Filters** (`list-filter.test.ts` holds the kept rows to a fresh build
  after each write of a walk): a filtered list is kept in
  `services/list-filter.ts`.
- **Kept searches** (`search-kept.test.ts`): a new clause kind joins
  `keptByRetest` in `@aleph/shared` and the test's queries. A clause that
  reads the node a value names joins `valueReadsOf`. A re-test builds no list
  from the tables (`statement-scans.test.ts`); a count a query reads is kept
  in `services/kept-counts.ts` (`kept-counts.test.ts`).
- **The Graph** (`graph-kept.test.ts` holds the kept graph to a whole
  projection, and a window's copy to it): a new kind of edge, or a write that
  changes what one reads, joins both rules (`settleGraph`, `projectGraph`)
  and the triggers. A new write by slot names the change set its copy held.
- **The semantic index** (`indexer.test.ts`): a document that reads something
  new joins `reachOf`; what it writes joins `DOCUMENTS_VERSION`.
- **Search words** (`db/search-words.test.ts`): every place a search is typed
  matches by `@aleph/shared`'s `search-words.ts` and reads `search_words`. A
  new search calls the rule and the queries of `services/search-match.ts`; a
  list held in memory ranks by `rankByWords`; a change to how a row's text is
  cut goes through `db/search-words.ts`. A short search reads the newest rows
  it lists (`services/newest-walk.ts`), never every match.
- **Row gestures** (`outline-edit.test.ts`): a gesture lands at its key first
  through the rules in `@aleph/shared`'s `outline-edits.ts`. A rule returns
  null for anything it can't make exactly; a gesture or a write path a rule
  reaches joins the test.
- **Devices in step** (`document/document.test.ts`, `devices.test.ts`,
  `writer-role.test.ts`): a table, column or rule the files gain that the
  document must keep joins the reader, and the write that changes it the
  triggers. A state the index keeps and the files can't joins the reader's
  projection, or `namesTrashed`. A state a merge leaves that no gesture makes
  joins the merge's upkeep (`merge-upkeep.ts`). Anything that writes the
  folder's shared files asks `role.writing` first: the base, History's
  versions and bundles, and the `.aleph/` copies too (EA13c). A computer new
  to a workspace joins its document from the base and the logs, never seeding
  its own (`WorkspaceDocument.join`).
- **Launch and reload** (`load-version.test.ts`, `reload.test.ts`): a commit
  that changes what a load builds from a given file raises `LOAD_VERSION`; a
  heading shape a load gains joins the corpus (`org-sync/corpus/`) and the
  reload's edits. A file changed outside Aleph is never written over (LR1,
  `docs/plans/live-reload.md`): a watch reloads it in place. A new place the
  reload reads another file's blocks joins its asks (`NeedFiles`).
- **Writing from outside** (`packages/desktop/scripts/backlog.ts`): its
  writes skip rule §11's approval only because a session the user directs is
  the user's hand. A feature that writes the workspace from outside (the API
  and MCP server Parked in the backlog, import) starts from this path and
  from rule §11, and moves the ops out of the backlog's script once a second
  caller needs them.

The org files' structure encodes the block hierarchy:
  - Org heading nesting = parent/child relationships
  - Org heading sequence = sibling order
  - Org IDs (`:PROPERTIES: :ID: uuid :END:`) = stable block addresses; every block
    heading carries one (below)
  - The folder's layout (`@aleph/org`'s `folder.ts`, EA12a) is in `docs/engine.md`,
    The folder and its files. Rows go in a day, never straight under the
    Calendar, a year or a month.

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
   clipboard is the Mac's, in its zone. Since 2026-09-29
   (`docs/plans/row-ids-and-times.md`) every block has a stable identity and
   keeps its times across launches: plain rows, tag blocks, calendar years,
   months and days, containers, definitions and anchors alike. Since EA12c
   (2026-11-04, `docs/plans/ea12-the-folder-of-org-files.md`) a new block's
   id is a UUIDv7 holding when it was made, from `@aleph/shared`'s
   `newBlockId`, the one maker every caller uses. `:CREATED:` is written on
   every heading, whatever the id holds, so plain Emacs and any other Org
   tool show when a row was made: since 2026-11-21, at the user's answer of
   2026-11-20, which reversed EA12c's trim (written then only when the id
   held no time or another minute). `:UPDATED:` is written only when its
   minute is not the creation's. The drawer's other keys follow in a fixed
   order (`docs/engine.md`, Times, ids and the drawer). An empty field writes
   nothing: a block's fields are read from its tags. A note (body text under
   the heading) follows the drawer. The trash file alone closes a drawer with
   `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4); the org file never
   writes them, and a load ignores them there.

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
7. Before changing saving, loading, a reload, sync between devices, History,
   kept lists, searches or the Graph, the semantic index or row gestures,
   read that area's section in `docs/engine.md`.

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
