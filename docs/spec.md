# Aleph — Product Specification (Draft 19)

> A tool for thought. Everything is a block. Every block is addressable. The network is open.

---

## About this document

This is the product specification: what Aleph is, what it does, and the
design decisions behind both. Draft 19 (2026-09-29) is a full refresh
against the code. It describes the app as built, and marks what isn't
built with the phase that plans it:

- **(phase N)**: planned in that phase of [`roadmap.md`](./roadmap.md).
- **(unscheduled)**: part of the product, in no phase yet.
- **(undecided)**: not yet decided whether it is part of the product.
- **(not built)**: described here, with no phase named.

The documents around it:

| Document | Holds |
|---|---|
| `CLAUDE.md` | How to build: the architectural rules and conventions every session follows. |
| `docs/spec.md` | This file: what Aleph is and does. |
| `docs/roadmap.md` | The phases ahead, in what order, and why. |
| `TASKS.md` | A pointer to the backlog: the issues of `macedotavares/aleph-backlog`, with the queue in the pinned Next Up issue. |
| `docs/plans/` | One plan per stage, with the decisions taken while building it. |
| `docs/architecture-audit.md` | The ledger of view-layer drift from CLAUDE.md rule §10. |
| `docs/design-system.md` | Tokens, primitives, and the visual ledger. |
| `docs/archive/` | Frozen history. Nothing there is current guidance. |

When this document and the code disagree, the difference is information.
What is built, and what the roadmap and plans record, is current; a
divergence is a bug only when the behaviour itself is worse. Update this
file in the commit that changes what it describes.

---

## Changelog

### Draft 19 (2026-09-29)

- **Refreshed against the code.** Every section was checked against the
  code, the plans and the backlog, and rewritten to match what is built.
- **Five phases replace the MVP.** Local single player, a mobile companion,
  publishing and the first public release, multiplayer, and the Aleph
  Federation Network (§1.5). "Post-MVP" becomes a phase number,
  "unscheduled" or "undecided".
- **Electron.** The app moved from Tauri to Electron in September 2026, and
  the Rust is gone (§4.1).
- **What the build added**: the Notebook, Tags and Properties sections, a Library that
  files itself, tags and properties as blocks, block notes, task blocks,
  pills and clones with a home placement, the visual graph, the workspace
  switcher, dark mode, app-wide undo, and the org file's full format (§18).
- **The mobile companion** (§9.7) and **semantic search** (§13.6) are new.
  AI is parked as undecided (§16).
- **The embedded copy of `CLAUDE.md` is gone.** It had drifted from the
  real file; the table above points at it.

### Draft 18

Programmable functions designed (§6.8): the block tree as the AST,
a built-in primitive library, user-defined functions from `#function`,
`#call`, `#bind` and `#ref` blocks, computed output as a system-owned
annotation, local evaluation only.

### Draft 17

Decentralised identity and publishing: an ed25519 key pair as identity,
NIP-05 style handle resolution, signed published blocks, `aleph.so` as the
default instance with self-hosting first-class, and three address forms.
Supabase removed. Carried forward from Draft 16: TipTap removed for a plain
contenteditable per block, and the full outliner interaction model.

---
## 1. Vision & Motivation

### 1.1 The Lineage

Aleph belongs to a lineage of tools that believed knowledge could be
networked, addressable, and free. Vannevar Bush's Memex imagined trails of
associated thought that anyone could follow. Ted Nelson's Xanadu imagined
every document in relation to every other, with no information ever lost. Tim Berners-Lee built the WWW as a tool for thought first, and a
publishing medium second. More recently, ActivityPub proved that federated,
open identity at scale is achievable.

Aleph is a small attempt to act in the spirit of that lineage, knowing it
will not be the next WWW and refusing to make decisions that close that door.

### 1.2 The Immediate Problem

Today's best tools for thought (Tana, Roam, Notion, Obsidian) are islands.
Your knowledge lives in a silo owned by a company whose incentives are not
yours. Data formats are proprietary. Collaboration happens within walled
gardens. The block, the paragraph, the idea: none of it is addressable from
the outside world.

Aleph addresses a closed data format, the lack of offline support, the lack
of true addressability, and an embedding model that splits originals from
references.

### 1.3 The Larger Ambition

Aleph is more than a personal tool. Every user's workspace is a node in a
larger graph of publicly addressable knowledge. A published block has a real
address, `@alice@her-aleph.com/block-uuid`, that resolves across the network.
Public blocks are embeddable by anyone. The data format is open org syntax.
Self-hosting is a first-class deployment model.

The goal is to be the best personal knowledge tool someone has ever used, and
to make every architectural decision as if that tool might one day become
infrastructure for a more open, networked, democratic web of thought.

### 1.4 The Constraints

Aleph is a solo passion project built with AI assistance. It gets the
single-player tool right first, and every later step is judged by one
question: does this open or close the door to the larger ambition?

### 1.5 The Plan

Five phases, in order (set 2026-09-29; the stages, rationale and open
questions are in [`roadmap.md`](./roadmap.md)):

1. **Local single player.** The desktop app, polished to the standard of an
   Apple Design Award winner, with the features that complete it for one
   person: tag inheritance, tag-driven tasks, export, and semantic search. It ends when the app meets that bar in the
   author's daily use, and ships to no one else.
2. **A mobile companion.** A slim, native iPhone app that reads the whole
   graph and captures into today's day node (§9.7).
3. **Publishing, and the first public release.** Signed blocks at public
   URLs, embeddable by other users, and the first build other people get:
   signed, notarised, auto-updating, as a direct download (§9.2).
4. **Multiplayer.** More than one person editing the same blocks (§9.6).
5. **The Aleph Federation Network.** Workspaces as nodes of one open network
   (§9.5, §17.4).

Committed and in no phase yet (unscheduled): scripts (§6.8) and archival
export (§15.3). Formulas, §6.8, are phase 1's FX; formula rows are built. AI is
undecided (§16).

What runs today, all of it local, with no server, no account and no network
connection: the outliner with its keyboard model, drag and drop and
selection; tags with typed fields and templates; the Calendar, Notebook, Library,
Tags and Properties sections; search nodes; References; block notes and task blocks;
the visual graph; global search; app-wide undo; dark mode; and a switcher
between workspaces. The first public release, in phase 3, is where the
old MVP's thin publishing lands.

---

## 2. Core Principles

**On knowledge:**

- Everything is a block. The block is the atom of thought.
- Every block has a stable, addressable identity: its `:ID:`, kept in the
  file (§3.2). A published block also has a global address (§9.3).
- Every rendering of a block is the block. A clone is the node itself, shown
  in another place; the file writes the node once, in full, at its home
  (§7).
- Knowledge is relational. References are first-class.
- A view you configure is a block. A search node's query, a list's sort,
  filter and group (§11.16), or a trail, live in the file, so the workspace rebuilds
  from its text. Transient view state (collapse, scroll, the graph's layout)
  stays local (§15.1). *(2026-10-05)*

**On openness:**

- Your data is always yours. The workspace is a folder holding one plain
  `.org` file, readable by any text editor or Emacs without Aleph installed,
  with its attachments beside it. Emacs needs a small companion for one link
  type (§18.1).
- The file outlives the app. A feature that leaves the file unreadable in
  plain Emacs, or loses what the user made there, needs a written reason in
  its plan; `ref:` links and their companion are the standing example.
  *(2026-10-05)*
- The block format is open. Anyone could implement it; its written
  specification is phase 5 work.
- Self-hosting is a first-class deployment model (phase 3).
- Every architectural decision keeps the door open to federation.

**On people:**

- Discussion happens in the graph: no meta-blocks, no comment threads.
- No social gimmicks. Relationships between users are expressed through
  regular blocks.
- Author identity can be erased; content that others have built on cannot be
  unilaterally destroyed (phase 3 onward).
- From the outside world's perspective, a published block is either alive or
  orphaned. The trash is the author's alone.
- Nothing another author or a program writes commits without you. AI output,
  and another author's change to a block you embed or copied, arrive as a
  change you approve. Aleph's upkeep of your own edits (Library filing,
  template copies following their source, labels following renames, filing
  the phone's captures) is yours, and stays automatic. *(2026-10-05)*

**On AI** (undecided, §16): if AI comes, it writes to a sandbox the user
approves before anything commits, and it is a collaborator. The graph
belongs to its human builders.

---
## 3. Architectural Principles

The rules themselves live in `CLAUDE.md`, which every session reads. This
section explains the shape they produce.

### 3.1 Monorepo Structure

```
aleph/
  packages/
    desktop/               the Electron app
      electron/main/       main process: window, menu, workspace, config
        db/                SQLite: schema, migrations, anchor seed
        org-sync/          org file → index (load.ts), index → org file
        services/          local business logic (blocks, placements, search,
                           library filing, trash, graph, calendar, tags…)
        ipc/               the IPC registry: routing only
      electron/preload/    the renderer's one bridge (contextBridge)
      src/                 the React renderer: components, hooks, contexts,
                           lib, services (the data service and undo), styles
      e2e/                 Playwright specs, run against the packaged app
    org/                   the org parser and serializer, pure TypeScript
    shared/                types, constants, link, tag and day helpers
    api/                   the instance server for the published graph
  docs/                    spec, roadmap, plans, ledgers, archive
  CLAUDE.md  TASKS.md  LICENSE
```

New capabilities are added as new packages. `packages/org` came with the
Electron port; `packages/embeddings` (semantic search, phase 1) is
planned. `packages/mobile` (phase 2, 2026-10-21) holds the iPhone app's
Xcode project, with no `package.json`, so pnpm and Turborepo pass it by.

`packages/api` is a skeleton today: Express and tRPC with one
`blocks.health` query. Phase 3 rebuilds it.

### 3.2 The Org Files Are the Source of Truth

A workspace is a folder of `.org` files Aleph manages (since 2026-10-29,
EA12a, `docs/plans/ea12-the-folder-of-org-files.md`): `home.org`,
`library.org`, `calendar.org`, `tags.org`, `properties.org` and
`favorites.org` at its root, a file per year and per month of the Calendar
in `calendar/`, and the Library's pages in a file per month of their making
in `library/` (§18.1). From 2026-10-02 (V1, `docs/plans/workspace-vault.md`)
to EA12a it held one `.org` file. The files are the canonical store for the
private graph, and they stay valid Org: open them in Emacs, edit them, sync
the folder with Dropbox or git. A load reads them joined into one text, as
if they were one file. A Loro document beside them records how edits from
the user's computers combine, and holds nothing the files can't (since
2026-10-22, EA13; `docs/engine.md`, Where the truth lives). SQLite is a
derived index. Each workspace keeps its
own, and a launch reads the files only when one changed outside Aleph, and
builds the index again only when a new version of the load arrived (since
2026-09-30, P1).

**The hierarchy.** Heading nesting is parent and child; heading sequence is
sibling order. A heading's level is its depth under the node its file is
named for. A block's text is its heading; lines under the heading are its
note. Every block's heading carries a `:PROPERTIES:` drawer with its `:ID:`,
when it was made and when it was last edited, so a block keeps its identity
and its times across launches (since 2026-09-29). A heading with no drawer
whose text is one link marks a placement of another block (§7.1, §18.1).

**The write path.**

1. An edit in the renderer calls the local data service, which crosses the
   preload bridge to the main process.
2. A main-process service writes SQLite synchronously and asks for an org
   sync. A write that changed nothing the files hold (a row written as it
   was, a day found) asks for none, and no window hears of it (since
   2026-10-22, EA3, `docs/plans/efficiency-refactor.md`).
3. After 1 s without further writes, the writer checks that the files still
   hold what Aleph last wrote, reads again only the blocks the writes
   touched (temporary triggers on the index record them), renders their
   headings, takes every other heading's text from the last save (since
   2026-10-05, P2, `docs/plans/p2-saves-write-what-changed.md`: a one-row
   edit saves in 45 ms at 50,000 blocks, where a full render took half a
   second), and writes each file whose text changed (EA12a). A word typed
   in today's page writes its month's file. Each text is written first in
   app data, on the same disk, and lands by a rename; a save of several
   files writes the list of its renames first, and an open finishes a list
   a crash left. The texts are byte for byte what a full render writes. A
   save that changes no file's text writes nothing, and no version,
   snapshot or semantic pass follows it (EA3).
4. On quit, and before a workspace switch, a final write runs
   synchronously, and takes a write that forgot to ask for its save. Then
   the files the saves wrote since the last check are each rendered alone
   from the index, whole, and compared with what they were given. The same
   check runs 30 s after a save with no write since. Until EA12a it
   rendered the whole workspace each time: 1.3 s at 100,000 blocks. A file
   found apart takes a full render, which writes what it finds, and the
   difference is logged as a bug in `org-write-divergence.log` in the
   workspace's index folder.

The index is written first, and the files follow within about a second.
That keeps file I/O off the keystroke path (`docs/plans/org-sync-refactor.md`).
A save renders on the main process; a large file's blob id and its writes
run in the thread pool, and the save lands with its record in one tick
(EA15b, `docs/plans/ea15-the-budgets.md`, part 1c).
A crash inside that second no longer loses those edits: the index marks
itself changed, and the next launch writes them to the files (P1).

**What the index knows about the files.** Every write records, in the
index, each file it wrote: its git blob id, its size and its time
(`org_files`, EA12a), with the build that wrote it and the blocks the files
left out (`docs/plans/p1-index-outlives-launch.md`). What Aleph last wrote
to each file is kept beside the index (`written/`): a file changed outside
Aleph is read against it. At launch Aleph lists the folder's files with
their sizes and times, and reads none of them:

- **As Aleph wrote them**, by this build's load: the index opens as it is,
  with no load and no write (59 ms at 100,000 blocks, where a load takes
  11.5 s). A file whose size or time moved and whose blob didn't is no
  change. What the last write left out, a trashed block with what hung only
  under it or an empty calendar day, is dropped the way a load would drop
  it, and each field takes the source a load would give it. When the index
  had changed after its last write (a crash), the open writes it to the
  files.
- **Changed outside Aleph** while Aleph was closed: the index takes the
  changed files by heading (since 2026-10-28, EA11), with no question, and
  History records the files as an edit made outside (LR1, since
  2026-10-19; an alert asked from 2026-10-05). An index that also held an
  edit the files lack has its version recorded in History first, and is
  rebuilt from the files.
- **Built by another version of the load**: the index opens as it is and
  serves, and a worker thread builds a fresh one from the files behind the
  window; once it is done, the fresh one takes what the session wrote
  meanwhile by heading and takes the old one's place, every window reading
  everything once, and what the new load changed is written back. The
  load's version is raised by a change to what a load builds (EA11,
  `docs/plans/ea11-a-reload-that-takes-what-changed.md`); until 2026-10-28
  every new build rebuilt, with the window waiting.
- **With no record**: the index is rebuilt from the files into a fresh one,
  which then takes the old one's place, and the files are written back.
- **File → Rebuild Index** rebuilds it on request.

Since the load's repair passes run on a rebuild alone, a new version of the
load rebuilds every workspace once, so a new or fixed pass reaches each of
them.

**Live reload** (LR1, 2026-10-19, `docs/plans/live-reload.md`). A watch
on the workspace folder notices an edit made to a file outside Aleph
while it runs (Emacs, `git pull`, a sync service, Claude), by the file's
size and time and then its blob, 300 ms after the last change; the sizes
and times are also read every 5 s. With nothing pending, the index takes
the changed files in place, with no question and no window reload, by
heading (since 2026-10-28, EA11,
`docs/plans/ea11-a-reload-that-takes-what-changed.md`): what Aleph last
wrote to each and the file as found are read by the load's own walks and
compared heading by heading, and only the headings and child lists that
read differently are written, with the load's repair passes over what they
touched. Since EA12a it reads the changed files alone, with the small files
of the nodes above them where the folder holds one (`library.org`,
`calendar.org`, a year's file, or a month of the year when it has none), and
what the other files hold is the index's. Where the comparison needs
another file, it reads that one too: a heading pasted with its ids from
another file, a row whose other places are in another file and that has no
Library place, a trash entry with a place in another file. A field renamed,
which every file's drawers read, reads every file. The writes go through
the session's triggers, so every window reads again what the change set
names, keeping its tabs, caret, scroll and selection, since the placements
keep their ids; the save right after writes back what the passes changed.
A text it can't take so (an anchor's heading gone) builds the index again
from the files, as every reload did before. With an edit Aleph hasn't saved
yet (the second before a save), the two merge by heading first: base the
text Aleph last wrote, ours the index, theirs the files. Each side's change
to a heading's own lines or its child list lands; a heading changed on both
sides keeps Aleph's text, and the file's goes beside it as a copy whose
first row says "Changed outside Aleph at 14:03. The node above keeps the edit
made in Aleph." A
save and quit that find a file changed take the same merge. History keeps
the files' version and the one Aleph writes back. A toast at the bottom of
the window says "Updated from the file: 3 headings", with "1 kept beside
yours" after a conflict, and carries "Show what changed" (since
2026-11-13): when the reload changed one place, the row that holds what
changed (an item for a new Status line, a day for a new row in it), it
opens that place in History at the reload's version, its rows marked; when
it changed several, a list of them above the toast, each with how many of
its rows changed and its path, each opening the same way. The toast holds
until a key or a press elsewhere; a reload History has no version of
(another computer writes the files) carries no action. An undo step that names a heading changed
outside is dropped when reached, with the bell. Aleph never writes over an
edit made outside. The phone never writes the files (phase 2), and
multiplayer has to settle what the files mean for shared blocks (phase 4).

**Files the layout doesn't name** (`home 2.org`, iCloud's conflict copy; a
file put in `library/` by hand) are left out of the load. The toast names
each once a session, at the open or as it appears: "Left out of the
workspace: home 2.org", so it can be opened in Emacs and merged by hand.

**What the index keeps beside the files.** The graph's node positions,
image widths and covers' places (since 2026-12-17) survive a rebuild. Since V2 (phase 2) each has a copy in the
folder's `.aleph/`, written whole and reconciled at every open, so a new Mac
or a moved folder finds them, and losing the index loses nothing. The trash
keeps its blocks' rows in the index across opens, and since EA4 they are
Org in `.aleph/trash.org`, which a rebuild loads with the org files
(`docs/plans/ea4-trash-from-the-index.md`, §8.1). The schema version and the
record of the files describe the index itself.

### 3.3 Two Layers, Clean Interface

- **The private graph**: the org files and their index. No server, no account,
  no network connection.
- **The published graph** (phase 3): instance-hosted, reached through tRPC,
  authorised by the author's key pair.

The UI never conflates them. Local operations go through the local data
service; remote ones will go through a published data service with the same
interface for the remote subset, so components and hooks never know which
layer they are talking to.

### 3.4 The Renderer Never Touches the Database

The window runs sandboxed, with context isolation and no Node integration.
Its only reach into the app is `window.aleph`, from the preload script.

- **One generic channel**, `aleph:invoke(channel, args)`, dispatches to about
  ninety main-process handlers through `electron/main/ipc/registry.ts`, which
  routes and does nothing else. Their names are the old Tauri command names
  (`get_children`, `create_block`, `move_placement`, …). A handler's failure
  comes back wrapped with its channel and a summary of its arguments.
- **App-level channels** cover the workspace (status, create, open, recents,
  reveal in Finder), opening a URL in the browser, and the native theme.
- **One push channel**, `aleph:graph-changed`, tells the renderer what the
  writes changed: each call's change set (EA6), naming the search nodes whose
  results changed too (EA8). It is also debounced into a quick topic and a
  settled topic, which References, Related and the Graph read again on.
- **The local data service** (`src/services/local-data-service.ts`) is the
  renderer's typed interface over those channels. The undo layer wraps it
  (§11.6).

Hooks are the intended bridge between components and the service
(`CLAUDE.md` rule §2). In practice eighteen components import the data
service directly; `docs/architecture-audit.md` is where that gets weighed.

### 3.5 Shared Types First

One TypeScript definition serves the main process, the preload and the
renderer. `packages/shared` holds the types (blocks, search queries, graph,
property capabilities, workspace, theme), the anchor IDs and labels, and the
helpers for tag names, Org link labels and day labels. Types come before the
code that uses them.

### 3.6 Environment Variables

The published layer takes its URLs, ports and keys from environment
variables through one config module, each listed in `.env.example`. The local
layer has no environment-specific configuration. Development-only switches
exist in the main process (`ALEPH_BACKGROUND=1` for a hidden window,
`ALEPH_SHOT*` for window captures, `ALEPH_PERF` for the perf test) and change
no product behaviour.

### 3.7 Rendering Decoupled from Querying

A search node stores a query, `SearchQuery { filter, limit? }`, as JSON in
its drawer. The main process compiles it to SQL. The query carries no view:
the outline renderer is the only one today. A table view (T8, parked) would
be a second renderer over the same results.

### 3.8 AI Provider Abstraction

No component or service calls an AI provider directly; any AI call would go
through a provider-agnostic interface. There is no AI code, and AI is
undecided (§16). Semantic search uses a local embedding model behind its own
small interface (§13.6).

### 3.9 Published Graph Block Integrity

Every published block will carry its author's public key, a signature over
its canonical JSON, and its timestamps, and the instance verifies the
signature before storing it (phase 3, §9.3).

### 3.10 Scalability

The instance server keeps no in-memory shared state, and background jobs are
queueable and retriable. The server holds no state yet; the rule binds
phase 3's API and any relay phase 4 adds.

### 3.11 Decorate, Don't Duplicate

Every block has one rendering primitive, `OutlineItem`, and every surface
that shows a block renders through it: the outline, References, search
results, a tag's `Fields`, a hoisted page, the graph's preview. What differs
by context is a decoration keyed off the block's kind and where it sits. A
parallel component for a special case is a refactor signal.
`docs/architecture-audit.md` tracks the exceptions left (the hoisted title,
the sidebar's pinned tree). Phase 2's read-only
SwiftUI outline is a documented exception.

### 3.12 Standing Invariants

- **The same block shows the same affordances on every surface that renders
  it.** `e2e/row-consistency.spec.ts` asserts it across the Properties anchor,
  a hoisted page, a properties pane and a tag's `Fields`, and
  `listingRow({ editors })` makes every call site decide.
- **No production path loses data.** A one-way format transition may drop
  what older files held. A path that can drop something during normal use is
  a bug, guarded by a test once found
  (`org-sync/tag-schema-roundtrip.test.ts` is the pattern).

---

## 4. Tech Stack

The private graph runs on the user's machine alone. The published graph
(phase 3) adds an instance server that users who never publish never need.

| Layer | Technology | Status |
|---|---|---|
| Desktop shell | Electron 44, built with electron-vite 5 | built |
| Packaging | electron-builder 26: macOS dmg and zip (arm64, x64), Windows nsis, Linux AppImage and deb | built, unsigned |
| Frontend | React 18, TypeScript 5 | built |
| Block editor | A plain `contenteditable` per block | built |
| Canonical store | One `.org` file per workspace | built |
| Local index | SQLite through better-sqlite3, in the main process (WAL, FTS5) | built |
| Org parser and serializer | `packages/org`: a hand-written line scanner and serializer | built |
| Positions | TEXT keys from `fractional-indexing` | built |
| Motion | `motion` 12, CSS transitions on shared tokens | built |
| Floating UI | `@floating-ui/dom` | built |
| Graph | cosmos.gl 3.5.1 (patched) on luma.gl 9.3 for the whole graph's layout, d3-force for a neighbourhood's, d3-zoom, d3-drag, d3-selection; its own WebGL2 drawing | built |
| Icons | Fluent UI System Icons, a committed set of path data (about 12 KB) | built |
| Monorepo | pnpm workspaces, Turborepo, strict `tsconfig.base.json` | built |
| Embeddings | `onnxruntime-node` and granite-embedding-97m-multilingual-r2 (int8 ONNX), in a utility process | built (S2, S3); search nodes S4 |
| Mobile | SwiftUI, over a snapshot of the graph the desktop writes | phase 2 |
| Identity | ed25519 key pair, local and encrypted | phase 3 |
| Handle resolution | Well-known HTTPS endpoint (NIP-05 style) | phase 3 |
| Instance server | Node.js (TypeScript), Express, tRPC | skeleton; phase 3 |
| Instance DB | PostgreSQL hosted, SQLite self-hosted (the split is open) | phase 3 |
| File storage | Instance-local or S3-compatible (open) | phase 3 |
| Containerisation | Docker Compose | stale; phase 3 |
| Devices in sync | Loro (`loro-crdt`), the workspace in 4,096 buckets | built (EA13) |
| Collaboration | Loro's document, shared beyond one author | phase 4 |

Aleph is licensed GPL-3.0-or-later (`LICENSE`, every `package.json`). The
instance server run as a hosted service is not distribution under GPL-3, so a
hosted instance stays open to any business model.

### 4.1 Why Electron

Aleph started on Tauri and moved to Electron in September 2026; the Rust was
deleted on 2026-09-22. The reasons are in `docs/plans/electron-port.md`:

- **WebKit's defects.** Tauri uses the system WebView, which on macOS is
  WKWebView. Aleph had grown six structural workarounds for it, one of them a
  parallel rendering path built around a WebKit caret behaviour.
- **The ecosystem.** Every reference implementation in this category runs on
  Chromium, and so does the tooling around it.
- **One language.** The main process, the parser and the UI are all
  TypeScript, with one set of types.

The cost is a larger app and a heavier runtime, which Tauri avoided. Removing
the WebKit workarounds that are no longer needed is stage A8, which runs
alongside phase 1.

### 4.2 Workspaces and Local Storage

A workspace is a folder wherever the user puts it, holding its `.org` files
(§3.2, §18.1) plus whatever Aleph writes beside it (a folder since
2026-10-02, V1, `docs/plans/workspace-vault.md`; of one `.org` file until
EA12a); the folder is the unit to move, sync and back up, and one is open
at a time. What lives in the folder is what should
survive sync, backup and restore; derived and machine-local state stays in
app data. Since V2 (phase 2's first stage,
`docs/plans/v2-self-contained-workspace.md`) the folder carries everything
the user made or chose, in a hidden `.aleph/`: the workspace's settings,
History as one bundle file, the trash as Org (`trash.org`, since EA4), and
copies of graph positions (in 64 files since EA14d), image widths and covers' places (`cover-positions.json`); since M2, the phone's snapshot of
the graph beside them,
and the phone's captures in `captures/` until the desktop files them. The
index, the vectors and the activity log stay in app data.

- **First run** shows "Welcome to Aleph": "Create new workspace" (a save
  dialog naming a new folder, which gets the workspace's files), "Open
  existing workspace" (a folder picker), and recent workspaces. The
  workspace made there, the first on the Mac, starts with tips: a row per
  feature under the Notebook, each showing it in place (a tagged row, a field, a
  link, a task, a search node), and today's day node pointing to them
  (`docs/plans/first-run-tips.md`). Any later workspace starts empty.
  Settings › Workspace › Tips puts the tips back in any workspace, under
  one row titled Tips at the end of the Notebook, and opens its page; each
  press makes a fresh copy, which ⌘Z takes back (since 2026-12-10,
  `docs/plans/tips-again.md`). A
  configured folder that has moved or gone, or holds no `home.org`, shows
  "Can’t find the workspace" with the same choices. A file in the folder the
  layout doesn't name is left out, and named in a toast (§3.2).
- **One copy per workspace.** A second launch of Aleph brings the open
  window forward. A second copy with its own data directory (a dev build
  beside the packaged app) finds the workspace locked and shows "Open in
  another copy of Aleph", with "Try again". The lock is keyed by the workspace
  folder's real path and kept in the system's temp folder, never in the
  workspace folder;
  a lock left by a crash is taken over.
- **The workspace's own settings** live in `.aleph/settings.json` in its
  folder, carried with it (since 2026-10-20,
  `docs/plans/workspace-settings.md`): its name, which stands apart from its
  folder's and shows in the switcher, the recent workspaces and the window's
  title, and an emoji beside it, both set in Settings › Workspace, the emoji
  from Aleph's own panel (since 2026-11-16, `docs/plans/emoji-panel.md`): a
  search by name in English, Portuguese, French, Spanish, German and
  Italian, the categories as tabs, Recent first, a skin tone kept for every
  person emoji after; and since
  V2 the colours, the text settings, spellcheck, Calendar's continuous
  scrolling, the previews' answers, the shortcuts but the global keys, and
  the Sidebar page. The theme, the global keys and Record activity stay this
  Mac's. They apply before the window's first paint, and a workspace with no
  settings starts from the open one's. A key at its default isn't written;
  History versions the org files alone.
- **The switcher** in the sidebar lists up to five recent workspaces, each
  with its own name and emoji, the open one ticked, with Show in Finder and Remove on hover, then
  "New workspace…" and "Open…". A switch saves the choice, writes what is
  pending, closes the open workspace and opens the other in the same window,
  which reloads; there is no relaunch (P1).
- **App data** lives in the user-data directory (on macOS,
  `~/Library/Application Support/Aleph Dev/` for a dev build, `Aleph/` for the release channel): `config.json` (the open workspace
  folder and the recents), `app-preferences.json` (Record activity, §11.15, and the global keys),
  `workspaces/<key>/` (one per recent workspace: its index, `index.db`; its
  semantic vectors, `vectors.db`; its activity log, `activity.db`; History's
  repo, `history.git`, rebuilt from the folder's bundle when it is missing;
  `written/`, what Aleph last wrote to each org file; `org-write/`, a save of
  several files on its way to the folder; `workspace.json`, naming its
  folder; `last-open.json`, how the last open went), and crash and startup
  logs. `<key>` is a hash of the
  workspace folder's real path, so a moved folder gets a new key: its index
  and vectors rebuild, its activity log starts empty, and the rest comes
  from `.aleph/`. A workspace that leaves the recents takes its index folder
  with it, and its `history.git` stays.
- **The index** is kept per workspace and caught up with the files at each
  open (§3.2). One that won't open is deleted and built again. Files that
  won't load are left exactly as they were, and so is the old index: the app
  shows "Couldn't read the workspace", with the error in
  `startup-error.log` and "Try again".

### 4.2a Attachments

A file pasted, dropped or picked into a block (since 2026-10-02, A1+A2,
`docs/plans/attachments.md`). The bytes are copied into `assets/` inside
the workspace folder — a paste is named by its moment
(`pasted-2026-10-02-09-30-12.png`), a file keeps its name, collisions
suffix, nothing is overwritten — and the block's text gains
`[[file:assets/NAME][NAME]]`, a standard Org link, relative to the org
file so the folder moves whole and Emacs follows it. The link is content:
stored, flushed, undone and indexed like any text. Undo removes the link
and leaves the bytes; nothing deletes from `assets/` but Settings ›
Storage's "Clean up…", which lists what no block names — a trashed
block's files still count, since a restore must bring a working image
back, and so does a PDF a clipping names by `:NOTER_DOCUMENT:`; a name
counts in either Unicode form and either case, as the Mac's disk finds a
file (since 2026-12-06, backlog #1353) — and moves it to the OS trash after
a confirm. Each file is tried
on its own; the row says "Moving 26 files to Finder’s Trash…" while it runs,
then counts the folder again and says how many went (since 2026-11-16: a
refused file stopped the run, and the row kept its old number). A file the
system kept Aleph from moving is named in Aleph's words ("macOS didn’t let
Aleph move them. You can move them in Finder."), with Show in Finder, which opens them
selected for one Cmd+Backspace: macOS lists on each file in iCloud Drive,
Desktop or Documents the apps it lets change it, and an ad-hoc signed build
can come to be another app to it. Until R1 signs Aleph (roadmap, R1). Copying a selection
that holds pills or chips puts their canonical syntax on the clipboard
(real Org anywhere else), and pasting that syntax lands live.

- **In the UI**, the link draws as a chip (name, and a small thumbnail for
  images), atomic in the editor like a pill, selected like one too — an
  arrow against it selects it whole, the next steps past, Backspace takes
  it in two steps — and an open figure dresses its chip with the same
  fill for as long as it shows, several at once, the collapse taking it
  off — a sole image link
  included,
  so an image row always collapses down to its chip. Clicking an image's
  chip toggles its figure under the row, animated the way a link portal
  opens. A figure starts closed, opens as its file lands (a paste, a drop,
  Attach), and each placement remembers what you set, as a row's collapse
  is kept: per view, out of the file. A PDF, audio
  or video has a figure too, by the same rules (MD1, 2026-10-09,
  `docs/plans/media-figures.md`). Any other file's chip opens it in the OS
  default app. A double-click, or the row
  menu's "Rename file…", edits the chip's label in place — stem selected,
  extension kept — renaming the file in `assets/` and every link to it,
  in any block (a mention's label too), the resized width and the
  clippings' `:NOTER_DOCUMENT:` following (since 2026-12-06: the source
  arrow opened the old name, blank, backlog #1353); a
  name already taken takes the next free one, and one undo names the file
  back with its links.
- **A file node** is a row whose whole text is one file link: an image
  row, a file row. A mention of it draws as its chip, the same chip, and
  the same figure, as every other place the file shows, while the file
  keeps `[[id:…]]`, so the node's References list it. A copied chip
  pasted alone on a row joins the file node holding its file when the row
  loses focus, as a mention does (the oldest such node, through the same
  checks); an image row a load finds holding a file another already holds
  stays its own node. A clone of it is
  its chip with no pill around it, and answers as the chip does anywhere:
  selected as a chip is, a click opening or closing its figure, a
  double-click renaming the file. Its page opens
  with Cmd+. on a selected chip or the chip's "Open image page" (or "Open
  file page"): the title is the file's name as plain text, its extension
  quieter and out of reach, the image under it (or the file's chip, which
  opens it), and typing a new name over the title renames the file.
- **The figure** is one rendering everywhere: height capped until resized,
  the pointer a magnifier — a click anywhere on the image opens the
  frosted lightbox (Esc, its × or a click beside the image closes it),
  which zooms and pans (since 2026-11-17): a pinch or Cmd with the wheel
  round the pointer, the bar's Zoom out, percentage (fit) and Zoom in,
  Cmd+= and Cmd+-, Cmd+0 to fit, a double-click to 100% and back, a drag or
  the wheel to pan; a picture of a long page opens fitted to the width, its
  top first. Space on the one selected row opens the first image or PDF its
  text holds in the lightbox or the PDF viewer, as Quick Look does in the
  Finder, and Space again closes it, the row still selected (#146, since
  2026-12-09); with no such file, or more than one row selected, Space
  does what it did — and on hover, Show in
  Finder, Delete (the link; the bytes stay — and a row holding nothing
  else, no text, children or note, goes with it, one undoable step) and a
  right-edge thumb that
  drags the width between a minimum and the row's width. Widths persist
  per block and image in the index beside graph positions, with a copy in
  `.aleph/image-widths.json` (V2). Its kind is the file's: an image; a PDF's first page, drawn
  by pdf.js on paper white, a click opening the whole PDF in Aleph's own
  viewer in place (MD2, 2026-10-15, `docs/plans/media-figures.md`: pdf.js's
  component viewer under Aleph's chrome, with search, zoom and thumbnails;
  Esc, its close button or a click beside it closes); audio
  and video with the platform's controls, which take their own clicks.
  Until resized, a PDF is 420px wide, audio 360px, video 480px. Audio and
  video seek: the asset protocol passes Range requests on.
- **A clipping from a PDF** (MD2, 2026-10-15): a passage selected in the
  viewer pops one button, Clip, which makes a quote block under the row
  holding the PDF, in page order among the clippings there, as org-noter
  keeps a document's notes. In the file it is an empty heading with
  `:KIND: quote`, its place as `:NOTER_PAGE:` (`(3 . 0.4213)`, the page and
  the height down it, org-noter's location) and the passage in a
  `#+begin_quote` block, one paragraph; the row holding the PDF carries
  `:NOTER_DOCUMENT:` too, set when the first clipping is made under it, so
  `M-x org-noter` in Emacs opens the PDF beside the notes; each clipping
  carries the same key, so it keeps its PDF wherever it is moved (MD2b,
  the same day). The quote row is a pill that works as a clone pill (§7.4,
  2026-10-18): a click on it selects it whole and a click beside it puts
  the caret there, Enter makes a sibling on the caret's side, a
  double-click edits the passage, Shift+Enter makes its first child, two
  Backspaces delete it, and typing beside it makes the row a new block
  holding the link and the text, the clipping filed in the Library with
  its rows and its PDF, still among the PDF's Clippings; its passage
  sits in from a left rule, and an arrow after its last word opens the
  viewer at the clipping's place, wherever the row is; a press beside any
  line of a wrapped passage puts the caret beside it. Every clipping of a PDF is marked on its page whenever the viewer
  opens it, its passage found in the text layer; the clipping opened on
  pulses. A hoisted PDF lists its clippings under References, wherever they
  are. A clipping's own page lists under References the rows holding its
  PDF, as Clipped from, then the other clippings of the same PDF in page
  order, read by its `:NOTER_DOCUMENT:` (since 2026-11-13). A link to a
  clipping ends in a quote mark, and a clipping's own page holds the arrow
  after the passage in its title (2026-10-18). Settings ›
  PDFs › Clippings picks a default tag, or none, which every clipping made
  after the choice takes as it is made; the clippings already made keep
  their tags. It applies at once and is one undo step in the outline. The
  file keeps it as `:CLIPPINGS: on` on that tag's drawer, after the task
  keys (2026-10-18).
- **Aleph's own tags and fields** (since 2026-11-17,
  `docs/plans/own-tags-and-fields.md`): #place and the places' part-of
  field, #page and a kept page's Address, Kept, Archived at, Local copy
  and Picture take any
  name you give them in Tags and Properties, and the feature goes on using
  them. Each carries its role last in its drawer, `:ALEPH_ROLE: places`; a
  replace hands it to the tag that replaces it.
- **Keep page** (since 2026-11-16, `docs/plans/keep-page.md`): from a web
  link's toolbar or its row's menu, Keep page offers the article as a page of its own (in the
  Library, tagged #page, its fields Address, Kept, Archived at, Local copy
  and Picture, its paragraphs rows and nothing else, a heading holding what
  follows it), a local copy (one self-contained HTML file in `assets/`, its
  images and styles inside it, what its scripts drew kept and the scripts
  left out, since 2026-11-17, a file chip in Local copy), a picture of the
  whole page as WebP (since 2026-11-17, up to 16,383 px tall, a file chip
  in Picture whose figure starts closed), and the address sent to
  the Wayback Machine (asking once first); the words and the size show
  before Keep, each part's line ticks as it lands. The kept page stands in
  the Library alone and is its link's, found by its Address (since
  2026-11-17): any link to that address shows it in place under its row, in
  the portal a link to a node has, from its toolbar's Show page or
  Alt+click, the link alone on its row or amid text; it opens by itself as
  the keeping ends. On the kept page itself its own Address is a plain
  link: its toolbar offers neither Show page nor Keep page (2026-11-18).
  One undo step takes it all back.
- **A web embed** (MD3, 2026-10-09, `docs/plans/media-figures.md`): a web
  link shows, under its row, a YouTube or Vimeo player (YouTube's
  privacy-enhanced one), or any other page's card, a bookmark: its title,
  two lines of its description and its site, its image on the right, a
  click opening the page. A card stands among the row's figures, in the
  order the text names them, for any web link of the row, the link alone
  on the row or amid its text (since 2026-11-17,
  `docs/plans/web-link-pill.md`). It is there once you show it: Show
  preview in the link's toolbar or the row's menu opens it, the page read
  afresh, and Remove preview or its × (under the pointer, top right)
  closes it. Which cards are open is kept per view, as an image's figure
  is and a row's collapse: on this device, out of the file, by the row and
  the address, so a card stays as text is typed around its link. No
  question is asked under a link, and nothing is read from a site before
  you show a preview of it. Settings › Previews has one switch, Add
  previews automatically, off until turned on: with it, a link you paste
  gets its card at once and one you type once its row is left, never while
  it is typed. It adds previews and never hides one that is there. Under
  it, while it is on, each site a preview has shown from has a switch of
  its own, off for a site whose links get none by themselves, and a trash
  that forgets it. A site's icon is read and drawn before its links once a
  preview has shown from it, or, while previews are added automatically,
  for any site not switched off. The settings are the workspace's (V2).
  Quick capture's draft shows no embed. The main process fetches a card's
  page and image (6 s, 1 MB and 2 MB at most) and hands the image over as
  data, so the window reaches no site but a player's; the file keeps the
  link alone. A page behind a sign-in (a 401 or 403, or a sign-in page
  standing for it, as a private Google Doc's) shows a plain card, its site
  and its address (since 2026-11-17). The row's menu opens with its link's
  group, as its toolbar holds it: Open link; Copy address; Keep page…, or once the
  address has a kept page, Show page, Open page and Keep today's version…,
  which keeps it again beside the first, its title dated; the preview's
  switch; Edit link…; and on a link with a label, Remove link (#113, since
  2026-12-09), as the toolbar's. Keep page's panel opens under the row. A field's
  value (a kept page's Address) keeps its address: the page's title labels
  rows of the outline alone; a value holding a labelled web link writes it
  whole as its line in its holder's Properties outline. A link just pasted
  or typed, a row's whole text, takes its page's title as its label once
  its card has it, `[[url][title]]`, one undo step that stays undone; an
  address written before and a label of yours keep theirs (since
  2026-11-17).
- **Getting a file in**: Cmd+V with a file or image on the clipboard (text
  beside it wins and pastes as text), "Attach file…" in the row's menu, or
  a drag from the OS — onto a row's middle (highlighted; the chips land at
  the end of its text), into the gap at a row's edge (the accent rule; one
  new row per file), or onto empty space and the + row (a new row at the
  bottom). The renderer shows the bytes over an `aleph-asset:` protocol
  scoped to the open workspace's `assets/`.
- **Property value cells take all of it** — paste, drop (the whole cell
  the target), chips, figures, rename, delete — since a value is a block
  row (§10). An empty field's + row, and the outline's own, offer "Attach
  file…" on right-click and take file drops themselves: one value holding
  the chips there, one row per file at the outline's end. A paste there
  is taken the same way, where the caret blinks after the + (a field just
  opened from its chip included): files as a drop's, a line of text as
  the start of the entry, as typing it would (2026-11-14). A value whose links are file-only stays a literal: its
  line in its holder's Properties outline carries the content verbatim
  (`**** [[file:assets/x.png][x.png]]` under `*** captura`), legible in
  Emacs and rebuilt whole at the next load. Deleting a sole-image value's figure
  removes the value.

### 4.3 Cross-Device Sync (Private Graph)

The workspace folder sits in any folder a service keeps in step (iCloud
Drive, OneDrive, Dropbox, Syncthing), and Aleph keeps your computers in step
through it (EA13, `docs/plans/ea13-devices-in-sync.md`). A document your
devices share holds the truth between them: Loro, the workspace cut into
4,096 buckets, a block's bucket a hash of its id. Each computer keeps its
buckets in app data, and writes what it changed into a log of its own in
the folder's `.aleph/devices/`; the others take each log as it grows, and a
base in `.aleph/document/` holds the whole document for a computer new to
the workspace, which joins from it and the logs. A computer new to the
workspace whose base has not arrived waits for it on the opening screen, up to
two minutes, with `Open now` to open from its own files at once (#1365,
#1378). A computer that opened so starts its own document, keeps what you
write on it, says so in the quiet line, and joins the shared document once
the base arrives, what was typed on it kept. Where iCloud keeps the base or
the other devices' changes online only, Aleph asks iCloud for them and waits
for them (#1392). The org files are the
document's projection, written by one computer, the one in use: the others
write their edits into their logs alone, and the role follows your hands.
Settings › Workspace lists the computers, with the one that writes the
files (the Devices group). A large change another computer made lands in steps while you work, and a quiet line at the bottom of the window says so: `Taking in 1,200 of 4,300 nodes from {the computer's name}…`, then `Took in 4,300 nodes from {the computer's name}` for 3 s. It shows once it has run 0.3 s with 0.3 s or more to go, and it shuts nothing: you keep typing, with no Cancel, since the other computer's change is made already (EA15d part 5). It also names the zone every time in the files is written in
(the Time zone group, read only: changing it is not built). A node's own graph position, image widths and
the workspace's settings travel in the document too; their files in
`.aleph/` are its copies. A run of the whole graph's layout travels in its
64 files alone (EA14d part 5, §12.5). So do the neighbours a drop moves as
they settle around it (E84): the node dragged and the nodes pushed from
under it are own positions, and the rest reach the files when the workspace
closes. The same holds for the new nodes the Graph settles beside placed
ones as it opens: they are layout, and none travels in the document.

A row's text edited on two computers apart keeps the later edit, the other
beside it as a copy; a row moved two ways keeps the later move, and a move
that would make a cycle goes back. History is one: the computer that writes
the files commits the versions, and the others read its bundles in. A file
changed outside Aleph is read in as an edit (LR1), and never written over;
iCloud's conflict copies are left out of the load and named (§3.2). A file
iCloud keeps online only (macOS 13's placeholder) keeps its nodes: Aleph asks
iCloud for it, writes nothing for it until it arrives, and says so after a
minute (#1363). The workspace's own files in `.aleph/` that iCloud keeps online only
keep the index's copy, and nothing is written beside them until they are back (#1400). A file whose bytes a sync service keeps online only (macOS 14 and later) keeps its nodes too: Aleph has it
downloaded by a read of its own, outside the window's process, reads it once it is down, and says so after a
minute (#1399). A save
writes the files that changed, a month of work at most (EA12a), and iCloud
takes a fresh edit ahead of its backlog: 4 to 9 s to reach the cloud on
this Mac's connection, measured at 3 and 9 MB.

The phone reads a snapshot the desktop writes into the folder and sends its
captures in files of their own (phase 2, §9.7); it joins the document as a
peer in M6, and your devices reach each other directly on the same Wi-Fi in
M8. On one computer the workspace lock keeps a second copy of Aleph off the
folder (§4.2).

### 4.4 Publishing Flow (phase 3)

Publishing signs a block with the author's private key and pushes it to an
instance, which verifies the signature and stores it. The block gets a public
HTTPS URL. Updates are manual: the author pushes changes when ready.
Unpublishing removes the block from the instance and leaves the org files
alone.

### 4.5 Instance Hosting (phase 3)

The default instance is `aleph.so`. Self-hosting runs the same `packages/api`
under Docker Compose. An author can publish to any compatible instance;
switching instances changes neither their identity (the key pair) nor their
block addresses (`pubkey:block-uuid`). One instance hosts many authors, each
isolated by public key.

### 4.6 Handle Registration (phase 3)

An instance serves `GET /.well-known/aleph.json` from a `handles` table, so
registering a handle is a row and resolution works at once. An operator can
serve their own static `/.well-known/aleph.json` elsewhere; the instance
verifies publishes by public key regardless of where the handle resolves.

### 4.7 Packaging and Distribution

`pnpm package` builds `Aleph.app` for the local machine; `pnpm dist` builds
the dmg and zip. The everyday build is the dev channel ("Aleph Dev", ad-hoc
signed, no updater). `pnpm release` makes the release channel ("Aleph"): signed
with the Developer ID, notarized, published to `aleph-releases` and updating
itself (docs/plans/test-releases.md). The zip target is kept because it carries
auto-update's metadata. The first public release (phase 3, R1) adds
Developer ID signing and notarisation, notify-only updates, the rest of
onboarding, and a direct download outside the App Store.

### 4.8 Tests

Tests are a tool run on demand; they don't gate builds.

- **Vitest** in every package. The desktop runs two projects: `renderer`
  (jsdom, Testing Library) and `main` (Node, against real SQLite databases in
  temporary directories).
- **Playwright** drives the packaged app from `packages/desktop/e2e/` (56
  specs). Each test gets its own user-data directory and a temporary org
  file, in a hidden window (`ALEPH_BACKGROUND=1`).
- **The perf test**, `org-sync/pipeline-perf.test.ts`, runs with
  `pnpm test:perf`.

The critical paths `CLAUDE.md` lists must have tests: the org → index sync,
promotion and demotion, edit propagation, detachment on trash, and, from
phase 3, publishing, signing, handle resolution and every write procedure.

---
## 5. Block Model

### 5.1 Everything is a Block

The workspace is a tree, and a graph, of blocks. A block has:

- **Text**: its heading, plain text with inline links (§5.2).
- **A note**: plain body text under the heading (§5.7).
- **Placements**: where it appears. Nesting and sequence in the file give the
  first; a node can appear in more places (§7).
- **Tags**, from zero to many (§5.4).
- **Property values**, typed by the fields its tags bind (§5.5).
- **A kind**, for the few blocks that are more than content: `search` (a
  search node), and the system containers `fields`, `template` and
  `options`, each identified by its kind alone.
- **A task state**: none, open or done, with the time it was done (§5.6).
- **A planning line**, `SCHEDULED:` or `DEADLINE:` from Emacs, kept as
  written and not editable in the app; a tick moves a repeating one on
  (§5.6).
- **Template marks** on a row copied from a tag's Template.
- **Other names**, which a mention can use and a search finds it by
  (§7.4), written as `:ALIASES:`. Not on a tag, a field or a day.
- **An icon**, one emoji, drawn before its name wherever the name shows (its
  title, its rows, links and pills to it, crumbs, the sidebar's pins, tabs,
  ⌘F's results) and never part of the name: the caret, a sort and a search
  pass it by (since 2026-12-16, `docs/plans/page-icons-and-covers.md`).
  Picked from the Settings emoji panel by Add icon beside View, a click on
  the icon, Icon… in a row's menu or "Add icon…" in the palette; Remove
  takes it away. Written as `:ICON:`. **A cover**, a picture in a band
  at the page's top, flush against the title bar's bottom edge, its path
  and title under it, across the main column, 30% of the window's height
  within 120 and 280 px, cropped to fill it: chosen with Add cover
  beside Add icon or "Add cover…" in the palette, or an image dropped on
  the title or the band, copied into the folder's `assets/`; Change cover,
  Reposition and Remove under the pointer. Reposition drags the picture
  up or down in its band (or moves it with the arrow keys), with Save
  position and Cancel; Esc or a press outside cancels. Written as
  `:COVER: [[file:assets/…]]`; its place is kept as an image's width is,
  per picture, in the index with a copy in `.aleph/cover-positions.json`.
  Neither on a tag, a field, a Calendar node, or an image or video node.
- **Where it was made**, when Settings › Places is on (since 2026-11-16,
  `docs/plans/where-made.md`; this Mac's, off until turned on): a row you
  make links to the finest place it was made in, `:MADE_AT: [[id:…]]`, a
  place node in the Library tagged #place with `:GEO:`, `:RADIUS:` and,
  for a place of yours that records nothing, `:QUIET: t`, part of the place
  above it (Alvalade, Lisboa, Portugal), at the precision chosen (a place
  of another grain never stands in, 2026-11-17). A place you rename keeps
  its old name among its other names, so the lookup still finds it. Places are named by OpenStreetMap,
  which turning it on agrees to; your own (Home) come first. Its page says
  "Made in Alvalade" under its title, the place alone, as its bullet's
  tooltip does (2026-11-17); a place's own page follows the places above it.
- **Where it came from**, when it wasn't typed in Aleph (since 2026-11-16,
  `docs/plans/mcp-and-api.md`): `pasted` for text from outside Aleph, `phone`
  for a capture from the phone, `mcp <app>` for a row an app wrote through
  a connection you turned on, then `, edited` once you edited its text;
  written as `:ORIGIN:`. An app's edit of a block of yours writes
  `:CHANGED_BY: <app>` until your next edit. A paste marks each row whose
  text it alone wrote: one line into an empty row, lines that split a row,
  rows with depth; a paste into your own text leaves the row yours. Nothing
  on the row shows it (since 2026-11-18, at your word: recorded, not shown
  at all times). Its bullet's tooltip says it under the times, and the
  Origin criterion finds such rows ("written by an app, never edited by
  you").
- **An ID**, written as `:ID:` in its drawer, stable across launches.
- **Timestamps**: when it was made, `:CREATED:`, and last edited,
  `:UPDATED:`, both to the minute, written in the workspace's home zone
  and shown in the Mac's (below, the drawer). An edit to its text, note,
  task state, tags or values moves the edited time; a move doesn't. Since
  EA12c (2026-11-04) a new row's ID is a UUIDv7 that holds the time it was
  made. Its drawer writes `:CREATED:` all the same, so any Org tool shows
  it (since 2026-11-21; from EA12c until then it was written only when the
  row kept another date than its ID), and `:UPDATED:` only once an edit
  lands in another minute. A drawer with no `:CREATED:`, which a build
  between those dates wrote, reads it back from the ID. A row typed in Emacs with no
  `:CREATED:` takes the date of the calendar day above it, or the time Aleph
  first loads it. A year, month or day of the Calendar has no times of its
  own: its date is its time, and the file writes none; its drawer holds its
  `:ID:` (since 2026-11-25, `docs/plans/leaner-files.md`).

Private blocks have no author: the workspace is single-user by definition.
Published blocks carry `author_pubkey` and `signature` (phase 3, §9.3).

Where a block sits decides what it can do. Its role (anchor, search node,
calendar year, month or day, property definition, or ordinary content)
decides whether it takes a checkbox, a note, structural keys, dragging and
which editors (`src/lib/decoration.ts`).

### 5.2 Org Syntax as the Block Format

A block's text is Org heading text: plain text, with links inside it.

- **A link** is `[[id:uuid][label]]`, drawn as a pill. A label holding `]` is
  escaped the way Org escapes it, with a zero-width space.
- **A reference** is `[[ref:uuid][label]]`, written only as a whole heading:
  an @-mention's clone, or a binding in a tag's `Fields` (§7.1).
- **A web address** in the text is recognised on screen and drawn as a
  web link's pill (below). A typed address becomes one once its word ends
  (a space, Enter, or leaving the row); a pasted one at once. It stays
  plain text in the file.
- **A web link** is `[[https://…][label]]`, Org's own form, which Emacs
  opens, or `[[https://…]]`, which reads as its address. It is drawn as a
  pill (since 2026-11-17, `docs/plans/web-link-pill.md`), as a link to a
  node is, inside a sentence too: one piece, its label in a link's look,
  its site's icon before it once a preview has shown from the site (or,
  while previews are added automatically, for any site not switched off),
  a globe until then, its address in the tooltip. Cmd+click opens it. A
  press selects it and shows its toolbar: Open link; Copy address, which
  puts the address on the clipboard and says Address copied (since
  2026-11-18; Copy link, in a row's menu, copies the node's own `aleph://`
  link); Keep page, or Show
  page once the address has a kept page, which opens it in place under the
  row; Show or Remove preview; Edit link; and on a link with a label,
  Remove link (#113, since 2026-12-09), which leaves the label as plain
  text, its styles kept, as the picker's Remove link does, one undo step;
  an address written bare is a link again as text, so it has none. An arrow against it
  selects it, the next steps past; Backspace or Delete takes it in two
  steps; Enter or a double press opens Edit link, its label and its
  address in one panel, an empty label going back to the address. A web
  address pasted over selected text makes the text a link to it; over a
  selected link, it is the link's new address. The Link picker (`@` or
  Link on a selection) takes an address typed or pasted in its search, and
  on a selected link opens on its address, with Remove link. Emphasis
  takes the link whole. An address with a bracket is escaped as Org
  escapes one. Plain-text surfaces read it as its label; rows copied to
  another app carry it as a link. The phone draws the site's icon before
  the link, a globe where it has none.
- **Inline code** is `~code~`, Org's own markup, drawn in the code face on a
  faint ground. Text typed between two backticks becomes code as the closing
  backtick is typed; Cmd+E toggles it on a selection. `=verbatim=` from
  Emacs reads as code and keeps its marker, unless its text starts with
  `=`, which would read as a highlight: that is written `~code~`. Where
  Org's rule would read the text otherwise (code beside a letter, `~x~`
  typed as text), a zero-width space goes in, Org's escape. Inside code,
  typing stays text: no link, no menu. Plain-text surfaces (a pill's
  label, breadcrumbs, search) read code as its text (C2,
  `docs/plans/code-and-type.md`).
- **Emphasis** is Org's own markup: `*bold*`, `/italic/`, `_underline_`
  and `+strike+`, nested as Org nests them (`*/both/*`), and around pills
  and code; and highlight, Obsidian's `==text==`, which Org reads as
  verbatim, so it nests innermost (`*==x==*` is bold to Emacs). A closing
  marker typed where Org's rule closes a span styles it, and the markers
  go; Cmd+B, Cmd+I, Cmd+U, Cmd+Shift+X and Cmd+Shift+H style a
  selection, or take the style off when all of it has it, and with no
  selection set the style for what is typed next. Text typed at a run's end
  takes its styles, as in Notes. No markers show: a run is drawn in its
  styles, bold a step bolder than its line, highlight on a yellow marker's
  wash. Where Org's rule would read the text otherwise, a zero-width space
  goes in, as for code. Code whose text starts with a style's marker and a
  closing character can't carry that style in Org, and is written without
  it. Org's verbatim would take a link for text, so the file closes a
  highlight before a link and opens it after (`==see== [[id:…][Ana]]
  ==now==`), and two highlights with only spaces and links between them
  read back as one, the links included; a link at a highlight's very
  start or end stays out of it. Plain-text surfaces read emphasis as its
  text (E1, `docs/plans/inline-emphasis.md`; highlight,
  `docs/plans/selection-toolbar.md`).
- **The selection toolbar.** A mouse selection in a row or a page's title
  (a drag, a double-click, a triple-click) brings a row of buttons over
  it: bold, italic, underline, strikethrough, inline code, highlight; Link
  to a node, in a row, which opens the picker `@` opens on a selection;
  Clear formatting, which takes every style and code off the selection and
  keeps its links; and Search, which opens Cmd+F's box searching for the
  selected text. A button shows on while all of the selection has its
  style. A selection made from the keyboard brings none. It goes on a key
  without Cmd or Ctrl, a click elsewhere, or the selection going; Escape
  takes it away and keeps the selection. Each button is the palette's
  action of the same name, so Settings › Shortcuts can give Link, Clear
  formatting and Search keys too (`docs/plans/selection-toolbar.md`).

Heading text never holds a line break; a paste of several lines becomes
several rows.

**A code block** is a row whose text is code, over as many lines as it
needs (C3, `docs/plans/code-and-type.md`). In the file it is an empty
heading with `:KIND: code` in its drawer and an Org source block after the
drawer, its lines as typed with Org's comma escape; its note follows
`#+end_src`. What follows `#+begin_src` (the language, then any switches
and header arguments Emacs added) is kept as written.

- **Making one.** ```` ``` ```` typed alone on a plain row, or "Turn into
  code block" in a row's menu (a link reads as its label). "Turn into
  text" keeps the first line in the row and makes a row of each further
  line with text; Backspace in an empty code block makes it a plain row.
  Each is one undo step.
- **Editing.** Enter adds a line with the line's indent; Tab and Shift+Tab
  indent the selected lines (the block's own indent, else 4 spaces for
  Python, a tab for Go, 2 for the rest); Cmd+Enter leaves for a new row
  after the block; ↑/↓ leave from the first and last line. A paste lands
  as typed. Code holds no links, pills, chips, inline code, web addresses
  or menus. Long lines wrap.
- **Look.** The code face on the code ground, coloured by highlight.js
  through the browser's highlight API, in sixteen languages. The language
  is the header's, or detected when it names none (shown as "auto", and
  never written); the block's language label opens a picker, as does
  "Language…" in its menu. A button copies the code alone.
- **Elsewhere.** A code block goes by its first line with text: a pill's
  label, breadcrumbs, a link's label in the file, the graph. Search reads
  the whole code. No scanner reads links out of code: a code block
  mentions nothing. A clone stays a code block; the hoisted title shows
  the code, read-only. A template copy keeps the kind and the header.

**Emacs.** The file is valid Org and reads in Emacs, with caveats recorded
in `docs/plans/emacs-org-file.md`:

- `ref:` links need a small elisp companion, given in that document.
- Every workspace shares the eight anchor IDs, so Emacs's `org-id` reports
  duplicates across workspaces.
- An `:ID:` Emacs adds to a plain heading is dropped at Aleph's next save.
- Edits made in Emacs while Aleph runs are found at the next save, and Aleph
  asks before writing over them (§3.2).
- What Emacs writes and Aleph used to lose now survives a save: the lines
  before the first heading, `:LOGBOOK:` and other drawers (kept as note
  text), `SCHEDULED:` and `DEADLINE:`, and an indented drawer.

### 5.3 Types

A type belongs to a property definition, and it decides how the values of
that field are entered and checked. The types, in the order the type menu
shows them:

| Type | Entry | Check | Fixed options and saved values |
|---|---|---|---|
| Free | the row editor: anything a row holds, words, @-mentions, links, files and pictures | none | yes; Values can also be Nodes (§5.5) |
| Number | the row editor | "Not a number"; search compares numerically | yes |
| Date | a calendar picker ("Pick a date"): a day, a time of day beside it (digits, the colon placed as you type), and "+ End" a range; or a date in words typed above its month; the value is an Org timestamp, reached from its days by date | none | no |
| Boolean | a checkbox, stored `true` or `false` | "Not true or false" | no |

A type earns its place when it changes how a value is entered, compared,
sorted or added up; how a value looks is the renderer's
(`docs/plans/property-types.md`, 2026-09-29). Free was named Text until
2026-11-17 (your word: a field called Text left you to guess it holds
pictures too); its bullet is Fluent's shapes, a circle behind a square,
where Text's was a T, and the file writes no `:TYPE:` for it. A type Aleph
doesn't know is kept as written and treated as Free, its bullet Free's.
Search result was a type from 2026-09-29 to 2026-11-24, when it became
Free's Values choice Nodes (`docs/plans/one-field-type-for-writing.md`). A URL in any text is a link, and a
file attached to a block is content — an attachment (§4.2a). A setting that
doesn't apply to a type is kept and not enforced. A Date has one setting,
Show (`docs/plans/date-display.md`, 2026-12-17): Day and time, Day or Time.
It changes what the cell, a list row's detail line and the picker show, and
never the stored value: a Day field keeps a time it holds, and a Time field's
value keeps its day (today's, when the time is picked on an empty value).
Kept as `:DATE_SHOW: day` or `time` in the definition's drawer, absent for
Day and time. The picker holds its draft until Done, Enter or a press outside
writes it (`docs/plans/datetime.md`, DT1; the "with time" setting of
2026-10-09 went on 2026-10-11). Not built: number display in the system's
locale; the phone's Date label (#1674).

**System variables** (`docs/plans/system-variables.md`, 2026-10-13) are
values Aleph knows without the user typing them: Block created, Last
edited, Task done, Today and Now, one table in `shared/src/system-variables.ts`. A
Date field's **Set by** row is You, Block created, Last edited or Task
done: set by a variable, the field shows its value for the block, read
only, and writes no value, since the drawer or the ID already holds when
the block was made and edited, and a done task its `CLOSED:` line (Task done is empty while
the task is open, 2026-10-19); it has no Multi or Default (setting Set by
turns Multi off, so the file writes `:MULTI: false`, and the field turned
back to You starts single, 2026-10-20), and the property clause leaves it
out, as the Created, Edited and Done clauses read
those times. A Date's Default copies a variable. Since FX4 (2026-12-11) the
Set by row shows on every type, with Formula among its choices: a
property set by a formula works out its value for each node from one
formula on the definition (§6.8, Properties).

Blocks themselves have no type. What a block's text holds (a date, a link,
a number) is read for search, in `blocks.type` (FD3, §6.7).

### 5.4 Supertags

A tag is a typed schema applied to blocks: `*** Mike  :pessoa:`. It is
also a block, under Tags (`*** pessoa`): its name is its
identity, and its drawer, like every row's, keeps a link to it alive. Applying a user tag files the block in the Library (§7.2).
There are no system tags. Calendar blocks, tags and definitions stay out of
the Library by where they sit.

**Names.** A typed name is made canonical: lower case, keeping letters,
digits, `_` and Org's `@`, `#` and `%`, with anything else collapsed to one
`_`. The UI shows every `_` as a space. A tag written with `-` before
2026-09-27 is renamed to its `_` form on load, unless that name is taken.

**A tag is born** from any of three gestures, and each makes the same bare
tag block:

- typing a row under Tags (the name is made canonical when the row
  is left);
- typing `#name` in a row or a title, where the menu lists matching tags and
  offers "Create #name";
- the row menu's "Add tag" (Cmd+Shift+T, since 2026-10-16; Cmd+T opens a
  new tab), or "Add tag to N blocks" on a selection.

**Renaming** a tag's row, or its page title, renames it on every block,
template copy, binding and saved search that uses it. A name another tag
has shows "Another tag has this name" on the row while you type; left on it, Aleph asks
whether to join the two (since 2026-11-18). Joined, the other tag's rows
take this one, as the delete's Replace does, and this one takes the name,
keeping its colour, fields and what Aleph uses it for; one undo splits them
again. Cancel puts the name it had back, leaving no step. A field's name in
use still goes back at once (since 2026-11-13).

**A tag's page** is its block, hoisted. It holds up to two containers,
identified by `:KIND:`:

- **Fields** (`:KIND: fields`): one `[[ref:…]]` binding per property
  definition. Rows typed here bind as fields. The picker lists matching
  definitions with their type and "on N #tag blocks", greys out those already
  bound, offers a drawer key some blocks already use as "Create property from
  "key"", and ends with "+ Create property "…"". After a pick the caret
  rests on the list's + Add field, which takes typing: a letter starts the
  next field with it, Enter adds an empty one, ↑/↓ and Escape leave; no
  empty row is left behind (since 2026-11-13). An
  @-mention of a definition,
  or a definition pasted as a reference, binds too. A block's fields are read
  from its tags (since 2026-10-05, `docs/plans/p3-tag-changes-without-a-row-per-block.md`):
  binding gives every block carrying the tag the field at once, and stores
  nothing per block; a field's row is stored with its first value.
  Unbinding takes the empty fields away; a field holding a value shows "No
  longer in tag schema" for the session and is an ad-hoc key from the next
  launch.
- **Template** (`:KIND: template`): rows copied onto every block the tag is
  applied to, first among its children, each copy marked with its tag and
  source and drawn with a tinted bullet. Templates are live: a row added to
  the Template reaches every block carrying the tag, an edit to a template
  row updates the copies whose text still matches, and deleting one removes
  the copies nobody edited; its Restore, or its undo, brings them back where
  they were, save one you deleted by hand (since 2026-11-21). Removing the
  tag from a block leaves its copies.
  A copy you delete from a block, or move out of it, stays out: the block
  names the row in `:TEMPLATE_DELETED:`, and no load copies it again (since
  2026-11-19, `docs/plans/template-rows-you-delete.md`). Undo, Restore from
  the Trash and a move back give it back, and so does the tag taken off and
  put on again.
  A copy of the block, by a paste or a Duplicate, keeps those rows out too
  (since 2026-11-20, `docs/plans/every-paste-at-the-key.md`).
  A search node in the Template is copied as a search node with its query
  (an untitled one too), and a copy follows its source's kind and query
  while nobody edits it (FD2), so "this node" in it finds each block's
  own.

A tag has its Fields from the start, empty (2026-10-13), whether it is
typed as `#tag`, named in the Tags list, or typed under Tags in Emacs (the
load gives it one). Its rows hold its configuration alone
(2026-10-21, `docs/plans/tag-page-config-only.md`), on its page and under
it on the Tags page: Fields ends in "+ Add field" and Template in "+ Add
template content", and while the tag has no Template one is drawn, written
to the file by its first row. A list with no rows stays open. Enter on
Fields or Template makes a row inside it; Enter at the end of the tag's own
row rings, as Shift+Tab out of either list does, out of a second Template
too (a restore beside one made meanwhile, or two computers, can leave a tag
two; since 2026-12-06, backlog #155). A row dragged, pasted or
Tabbed onto the tag goes into its Template. No row becomes a container by
its name or a menu.

**Children.** A tag names one tag, or none, that a row made under one of
its blocks takes, set on a `◦ Children` settings row under Extends and kept
on the tag block as `:CHILDREN: task`, by name, after `:EXTENDS:`
(2026-10-18). Rows made by Enter and the + row, and rows pasted or captured
under the block, take it; a row Tabbed, moved or cloned there doesn't, nor
the rows already there when it's set, nor rows below the direct children.
The setting is the tag's own: a tag that extends it doesn't take it on.

**Inheritance.** A tag extends other tags, set on a `◦ Extends` settings row
under its Colour row, and kept on the tag block as `:EXTENDS: task`, by name,
several space-separated. A child tag has its parents' fields and templates,
through any number of levels. Its blocks count as the parents' wherever a tag
stands for a set of blocks: a search's tag clause (and so a Nodes field
scoped to the parent), "Tagged with this", the Tags outline's count
and the field picker's "on N #tag blocks". A block's chips and bullet show
only the tags it carries.

- **Fields.** A child's blocks have every field up the lineage, in that
  order: the farthest ancestor's first, the tag's own last. Definitions are one per name (§5.5), so a field two tags bind is
  one field: the nearest binding decides its Required flag, a child that binds
  it itself sets its own, and two parents at one distance make it required if
  either does. The child's `Fields` lists the inherited fields first,
  farthest ancestor first, each read-only with "from #task" after it (the mark
  opens that tag); a tag that inherits fields has a `Fields` for them. A child
  can't drop an inherited field.
- **Templates.** Applying a child copies the Templates along its lineage,
  farthest ancestor first, each copy marked with the tag whose Template it
  came from, and each tag's rows once per block. A parent's Template row
  reaches the blocks of every tag below it.
- **Changing the link** reaches every block carrying the tag or a tag below
  it at once, as binding a field does: the new fields show and the new
  Templates are copied; a parent taken off takes its empty fields and leaves
  its template copies. One undo takes the change and what it seeded. The picker lists a
  tag below this one muted, "extends this", and refuses it; the loader drops
  a link that closes a cycle (only an edit outside Aleph writes one). A
  parent's References list its children under "Extended by"
  (`docs/plans/t7-tag-inheritance.md`).

**Deleting a tag** asks first (§8.1). Blocks lose it, its bindings go, rows
with values stay as ad-hoc keys, and saved searches keep naming it. Tags that
extend it lose what they inherited from it. One undo restores everything.
**Replace with…** in the same dialog (since 2026-10-19,
`docs/plans/tag-deletion.md`) picks another tag, or names a new one, and
merges the tag into it as a rename would: its blocks take the other tag
(its Template seeded, as adding a tag does), saved searches and tags that
extended it name the other, links to its block point at the other's, the
clippings and children marks move, its Template copies nobody
edited go and edited ones stay as their rows' own, and then it is deleted.
One undo puts it all back.

**Tag chips** follow a row's text and a title's. In a row they follow its
last word, inline, and wrap with it, each on its own, a wrapped one starting
at the text's edge; while you type they follow at every key, and a click
into or out of the row moves nothing. A click on the blank after them puts
the caret at the text's end, which it never passes; ↓ from the text's last
line leaves the row. A pill row's follow its pill; a code block's and a
typed value's keep the row's right edge. A page's title keeps its tags on
their line under it (since 2026-11-13). The whole chip opens the tag's
page; on hover a cross to remove it sits outside the chip's fill.

**Every tag has a colour**, one of twelve named colours: a neutral of
Aleph's own (a slate at the chrome's hue, first, so a file's first tag
takes it; since 2026-10-11, in navy's place) and IBM Carbon's categorical
palette 01–11 (purple, cyan, teal, magenta, red, maroon, green, blue,
pink, yellow, aqua). Retired names read as their replacement: the earlier
OKLCH wheel's six since 2026-10-01, and navy, with indigo, as the neutral.
A link takes its target's tag colour, except the neutral, which lends a
link none, so a link to a node tagged only with it keeps the accent. It is kept on the
tag block as `:COLOR: teal` and chosen on a `◦ Colour` settings row on the
tag's page or under its row, from a popover of swatches, each an A in the
colour over its wash, with no names (since 2026-11-13), in two rows of
seven: the twelve, a colour of your own and Random (since 2026-11-17). Your
own opens a hue strip and a strength strip under them, painted in the
colours the chip draws in this theme, the tag's chip following the
pointer in the colour under it, the tag taking it as you let go
(`docs/plans/tag-colour-picker.md`); Random takes a hue of its own; either
is kept as the colour picked, `:COLOR: #3a7bd5`, and drawn in each theme
at a lightness that reads, its hue and strength kept.
The phone shows such a tag in the accent for now. A tag with
no colour gets one when it is first seen: the least-used colour, tags in
file order, so the first twelve tags all differ, and the choice is written
to the file so it never shifts. The colour shows on the tag's chip
(the name and glyph in it, a wash behind), on a tagged row's bullet at the
bullet's usual weight (a row with several tags mixes them in oklch, their
lightness and strength held and the hue between theirs, so yellow and blue
make a green; since 2026-11-13, when the mix in oklab faded opposed hues to
grey), on a template-seeded row's bullet
(its source tag's colour, unless the row has tags of its own) and in the
graph (§12.4). The twelve share one lightness and chroma per theme, quieter
than the accent, so a page of tagged rows stays readable
([`docs/plans/tag-colours.md`](plans/tag-colours.md)).

**Inverse relations** (since 2026-10-19,
`docs/plans/part-of-and-inverse.md`): a field whose values are nodes
(any Free field, or fixed options) can be "Listed on the value as" a name,
set on its definition's rows and kept as `:INVERSE: People` last in its
drawer. The node its values point at lists the holders under that name, in
a section of its own, each a row, two fields of one name in one section;
the holders leave References' "Appears as". A holder is listed under the
field's name when its value names the node itself: a pick, an option, or a
value that is one mention. A value with words beside a mention stays under
Appears as (2026-11-24). On a page the sections sit
below the content, above References, under the heading Relations (since
2026-11-17); under an open row, under its Properties.

**The part-of field** (since 2026-10-19, same plan): the same rows offer a
switch whose line speaks from the holder's side, "A #city is part of its
country", naming every tag whose `Fields` hold the field ("A block" with
none), kept as `:PART_OF: t` after `:INVERSE:`. A part-of field's values
list their holders under "Parts" until the field is given a name; each part
opens to its own fields and Parts, so the chain reads as an outline. The
search's Part of clause follows the chain (§6.7).

**Per tag** (since 2026-11-13, `docs/plans/inverse-by-tag.md`): a field on
two tags or more sets each one's name and switch apart, a row per tag under
its own, the tag's chip, its name typed in place (the field's own its
placeholder) and its switch (On, Off, or as the field). They are kept on the
definition as `:INVERSE_FOR: #reunião "Reuniões"` and `:PART_OF_FOR:
#reunião nil`, each written only while a tag differs from the field. A holder
answers to the first of its tags that carries the field, in the order it got
them: on a project, its initiatives list under Iniciativas and are its
parts, its meetings under Reuniões and are none, and a tag with no name
leaves its holders in References.

### 5.5 Properties

**Definitions are workspace-global, matched by name.** A definition is a row
under Properties; a tag binds it in its `Fields`. The same `due-date`
on two tags is one definition, with one type, and a type change from either
tag changes it everywhere. Per-tag overrides would be a separate scope. What
a tag's binding holds is its own: the Required flag and its place in the
order, and for an inherited field the nearest binding's (§5.4).

A definition is created by typing a row under Properties (placeholder
"Property name") or by naming a new field in a tag's `Fields`. A name
another field has is refused when a field is made or renamed whole (your
answer of 2026-11-07); typed into a field's row, not yet (backlog). It opens onto
its settings, rows with a hollow `◦` bullet:

- **Type**: one of the types in §5.3 (default Free).
- **Multi**: Single or Multiple (default Multiple).
- **Values**: Freeform, Fixed options or, on a Free field, Nodes (default Freeform).
- **Suggest saved**: On or Off (default On).
- **Default** (FD4): what a block takes when a tag binding the field is
  added and it has no value: None or a system variable for a Date (Block
  created, Today, Now), None or one of the options for fixed options, None,
  Yes or No for a Boolean, a typed value for Free and Number; a list that
  grows with the workspace (the options) opens as the searchable picker.
  Kept as `:DEFAULT:` on the definition (the variable's id, an option's
  link, or the text), written only when set. The value is an
  ordinary one from then on; undoing the tag takes it too. Setting a
  default on a field in use asks "Fill the empty idade values?" ("In 2
  nodes, idade is empty. Each takes 13, the new default."): Fill writes it into the empty fields of the blocks already tagged (a tag
  extending the field's tag included, a field × took off left alone), one
  undo step. Today and Now ask nothing; Block created fills each block's
  own date. A Default is left unapplied while Values is Nodes, and kept
  (2026-11-24).
- **Fill from the parent** (`docs/plans/field-from-parent.md`, built
  2026-11-14 and 2026-11-16; named Fill from the row above until
  2026-11-24, `docs/voice-and-words.md`'s word): On or Off (default Off), a Switch. On, an
  empty field takes the value of the row it stands under, or that row
  itself when it is a value the field takes (an option, or a node another
  block's value of the field names: a task on Command Center's page takes
  Command Center), once, before the Default: when a tag brings the field to
  a row (typed, a child tag, a paste of tagged rows), and when a gesture
  puts a row under a new parent (Tab, Shift+Tab, a drag, a merge's rows,
  Move to…, a cut's rows pasted back, a node pasted as a clone). A value is
  never written over, a field × took off takes nothing, and the gesture's
  undo takes the fill with it. The row moves in the first frame and its
  disc follows when the write answers. Kept as `:FROM_PARENT: t` on the
  definition, written only when on. In a field whose Values are Nodes the
  row names the parent's node itself, a node made in the parent's cell
  included (2026-11-24).

Values shows for Free and Number, Suggest saved for both while Values isn't
Nodes; Set by for every type (a Date's choices the variables and Formula,
the others' You and Formula, since FX4); Multi and Default not for a field
set by a variable or a formula, and Default not while Values is Nodes.
While Set by is Formula, Values, Suggest saved and the relation rows hide
too, and the formula row shows under Set by. Listed on the value as and
the part-of switch show for every Free field and for fixed options. A row
under Properties is always a definition and can't be moved out; a duplicate
name says "Another property has this name", and the row left on it goes back to the name it
had (since 2026-11-13); a definition left empty is trashed. Its
References show "Used by tags" and "Appears as <name>".

**Values are nodes.** Every value is a block with no placement of its own,
written in its holder's Properties outline (since 2026-11-24,
`docs/plans/fields-as-rows.md`): the holder's first child, a heading titled
`Properties` with `:KIND: properties`, holds a heading per field, titled
as one line linking its definition, and under each its
values in order. A value is written as a row is: its node's heading, with
its `:ID:`, its times, its note and its rows, or, where the node stands
elsewhere (a picked node, an option), a bare link line, `[[id:…][Lena Varga]]`.
Text beside a pill is the value heading's title
(`Directed by [[id:…][Chen Ka-wing]]`), and the pill counts as a reference
to its target. A hand-typed drawer line, `:mood: happy`, or a heading typed
under a property becomes a value, written into the outline at the next save.
A value can point at any node, a search node or a day. Value cells render
through the same row as any block: Enter adds a value (Multiple only),
Backspace removes one, and moving a row reorders values.

**A value opens onto its node's fields** (2026-10-13), as the node does
anywhere, and those fields, empty or filled, give its folded bullet the disc
(#1521, 2026-12-10). A node already
up the chain opens no second table, so two values naming each other never
nest for ever.

**A value keeps children** (FD5, 2026-10-09, `docs/plans/fields.md`):
Shift+Enter on a value makes its first child, its bullet opens them, and
they are rows like any other. In the file they are rows under the value's
heading, which a value several blocks share has under its first holder, by
id, the others writing its link line; its children show wherever it does.
The load reads the heading as the value's block, with no place in the
outline, and still reads FD5's `:KIND: value` heading of older files. A
Date value keeps none: its block holds the stamp, the value heading's title
(`<2026-11-26 Thu>`), which the agenda lists, and its bullet opens the day.

**Fixed options** (`:VALUES: fixed`) take their options from the definition's
`Options` container, which holds values of the property's own type, and the
cell keeps only a pick. The container shows under the Values row while
Values is Fixed options (2026-11-26: a setting's own rows sit under it). Typing filters the
options and Enter picks the first match; a name that is no option is offered
last as `Add "…" to options`. Typing on a pick starts a new one, and the old
pick comes back if the edit ends without one. In a Single field, a click on
the pick opens the list of the other options under it (since 2026-11-18):
↑ and ↓ move through it, Enter or a click picks, in one undo step, and
Escape or a second click closes it. The pill stays selected meanwhile, so
typing and Backspace keep their meaning.

**Nodes** (`:VALUES: nodes`, on a Free field) makes each value a node that
the definition's search finds: its search-node children, read while Values
is Nodes. Choosing Nodes writes an empty search under the definition with
its panel open, where any search is built, about tags or anything else
(2026-10-13; it used to ask for a tag and write "Nodes tagged <tag>").
The search shows under the Values row, a level in, on the field's row and
on its page; the Values row takes no fold (2026-11-26). Under another
choice it stays in the file under the definition, hidden, and Nodes chosen
again shows the same search with its query and writes no second one. A
search with no clause, like no search at all, narrows nothing: any node is
a value, found as you type. The cell keeps only a pick. When the search
asks for a tag, the other nodes whose text starts with the typed name
follow its own ("Porto" offers Porto or Porto Alegre, never Piloto no
Porto), each marked `+ #project`, reached by the arrows alone, so Enter
never tags one unasked: a pick gives the node the tag and picks it, as one
undo step (a node made inline and never tagged). The block that holds the
field is not offered. A name that matches no node is offered first, as the
@ menu's Create row is, ↑ from the first row reaching it; the highlight
starts on the field's own first match, or on it when there is none
(since 2026-11-13; it came last):
`New #project "Mercury"` when the search asks for a tag, which creates the
node with it; `New "Mercury"` with an empty search, a plain node that
lives in its field: nothing is filed in the Library, a second pick makes it
a clone, and removing its last value sends it to the Trash (2026-11-24);
nothing when the search asks for no tag. A value that is its node's only
place is edited as in a Freeform cell: typing renames the node.

In a cell that keeps only a pick (Fixed options, Nodes) the field's
list is the one picker: `@` opens no mention list, and a leading `@` is no
part of the typed name.

**Suggest saved** lists the values already used for the field. With Fixed
options it lists the options first, then the saved values; picking a saved
value doesn't add it to the options. A value is listed while a node outside
the Trash holds it, and never when it reads what the cell reads; values
reading alike are listed once, a node with a place before a value's own
text. Picking one is one undo step: Cmd+Z puts back the value it replaced.
A value typed in the cell that a pick replaces goes to the Trash as it
stood when the cell was entered, with its rows and its picture, as a
removed value does, and Restore brings it back to the Library; the
letters typed to find the pick, and a cell entered empty, make no entry.

**The `Options` container** (`:KIND: options`) appears with Fixed options,
and stays in the file, unenforced, when the setting changes back. It hides while Values is Freeform or Nodes, as the Nodes search hides off Nodes, and comes back under Values with its options as it was (2026-11-26). Enter on its row, or on the search's, drawn under Values, rings the bell and makes no row; an option's Enter makes the next option. Each of its children
is a source: a leaf gives itself and a child with children gives its
children. A search node there gives nothing, since its results would make
the values nodes, which is Nodes' job; a Nodes field's own searches give
up to 200 results each.

**Required fields.** The flag belongs to the binding: the word "required" or
"optional" on the field's row in a tag's `Fields`, where a click flips it.
`:REQUIRED:` on the `Fields` container lists the drawer keys it marks. An
empty required field says "Required" in the block's Properties. A tag that
leaves a required field empty asks for it at once: the row opens and the
caret goes to the first missing field, where typing starts the value and
Escape returns to the row's text. A tag whose fields are all optional opens
the row onto them, the caret staying in its text (#1521, 2026-12-10). On a
selection, each row the tag brings fields to opens and the caret stays.
Boolean fields never ask. Nothing waits on a required field.

**Help text.** A definition's note shows in an empty value cell of that
field, in faint ink: its first line, cut short if long.

**Ad-hoc keys** are drawer keys no definition's name matches: a key typed in
Emacs, or values left when a tag or binding went. They show with the word
"ad hoc". "Turn into property" gives the key a Free definition, and "Add to
#tag fields" does that and binds it in one step. The same entry appears on a
definition's key for each of the block's tags that doesn't bind it. There is
no gesture to give a block a key none of its tags binds, and search nodes
query definitions only; both are open questions.

**In a block's Properties**, the section under a row expands with the row.
Its fields come in its tags' order, in the order the block got them, each
tag's inherited fields first, then the fields no tag binds. An empty
required field shows a `+` row in the table. An empty optional field shows
only as a "+ Name" chip in the tray above the table: a click opens it in the
table with the caret on its `+` row, and it stays there, as does a field
whose last value goes, until the section next mounts. A field Aleph sets
shows once it has a value: Task done appears when the task is ticked, and
shows nowhere while it is open (backlog #1558). × on a tag's field
(Backspace on its name pill) takes its values and hides it on this block,
whichever tag binds it, until its chip in the tray shows it again, empty;
the tag's other blocks keep it. The block's drawer records it as
`:HIDDEN:`, so it stays hidden across launches, and through the tag coming off and going back on. A
value written to a hidden field shows it again.

Not built: default values and system variables.

### 5.6 Tasks

Any content block can be a task: a checkbox between its bullet and its text,
unticked or ticked. In the org files the state is Org's own keyword, first on
the heading (`*** TODO Buy milk`, `*** DONE Call the plumber  :home:`). Only
`TODO` and `DONE`, upper case, are read; `NEXT`, `WAIT` and priorities stay
text. Typing `[] `, `[ ] ` or `TODO `
first on a row, or in a hoisted title, makes one.

- **Cmd+Enter** cycles, as Org's own key does: a plain row gets an unticked
  box, an unticked box is ticked, a ticked one comes off. A click on the box
  ticks and unticks it. The row menu's "Add checkbox" / "Remove checkbox"
  adds or removes it. On a selection, Cmd+Enter gives every plain row a box
  when all are plain, otherwise ticks every box, or removes them all when all
  are ticked.
- **Enter on a task makes another task.** Enter on an empty task does what
  it does on any empty row: the row outdents with its box, and at a page's
  top level the bell rings. Backspace on an empty task takes its box off and
  leaves the row; the next Backspace removes it (2026-11-14).
- **A finished task** is struck through and muted. When it was ticked is
  kept on Org's planning line, `CLOSED: [2026-09-26 Sat 14:05]`, in local
  time as Emacs writes it, beside any `SCHEDULED:` or `DEADLINE:`. Unticking
  removes it.
- **A repeating task** (a stamp with Org's repeater, `+1w`, `++1w` or
  `.+1w`, written in Emacs) is not finished by a tick. As Emacs does, every
  stamp of the task's that repeats moves on, in its planning line, its Date
  values and its note; the task stays to do, with no `CLOSED:`; and
  `:LAST_REPEAT:` records the tick. Emacs's log line is not written. The row
  takes the mark an undo leaves, and one undo puts it all back
  (`docs/plans/datetime.md`, DT3). On a task's Date value, the picker's
  "+ Repeat" sets one, every N days, weeks, months or years (Org's `+`),
  or the words do ("every 2 weeks", "todas as semanas"); an icon after the
  value's pill says so, the words in its tooltip. A `++` or `.+` from Emacs
  shows as it is and is kept. A value that isn't a task's offers none
  (DT4). A repeat on a planning line is still typed in Emacs.
- **A row with tasks directly under it** shows how many are done, "2/5",
  after its text, open or collapsed. A day in the month view shows its count.
- **Only content.** Anchors, calendar levels, tag blocks, property
  definitions, containers, search nodes and value cells take no checkbox.

The box appears wherever the block renders: outlines, References, search
results and the hoisted title. A search node finds tasks with its Task
criterion, and when they were done with the Date criterion's "Done" field
(§6.7).

**Tags that make tasks** (`docs/plans/t9-tag-driven-tasks.md`). A tag's
page has four task rows under Colour and Extends: `◦ Task · On` makes every
block carrying it, or a tag below it, a task; `◦ Checkbox sets` maps the box
onto one of the tag's fields, own or inherited, one with Fixed options or a
Boolean; `◦ Done` and `◦ Not done` name the two options, Not done the first
by default and Done the last. Setting the task writes both as they resolve
then, so an option added later moves neither; a tag written with none (by
hand, or before 2026-10-09) keeps the defaults. The drawer keeps them as
`:TASK: on`, `:TASK_FIELD:`, `:TASK_DONE:` and `:TASK_TODO:`, the last
three links.

- **Both ways.** A tick sets the field to Done (a Boolean to `true`), an
  untick to Not done (`false`), whatever the field held before; undo right
  after puts that back. Picking Done in the field ticks the box, and another
  value, or none, unticks it.
- **The nearest tag decides**, up a block's tag's lineage (§5.4): a tag that
  extends another overrules it with a setting of its own, `off` included. A
  tag without one shows `◦ Task · From #task · On`.
- **The tag gives the box, the block keeps it.** A box comes when the tag
  reaches a block (applied, or turned on, or brought in by Extends), ticked
  when the field already holds Done. "Remove checkbox" takes it off that
  block and leaves the tag; the file then holds the tag and no keyword. A copy
  of the block keeps its box as it has it, none where it was taken off: a
  Duplicate, or rows copied and pasted in Aleph (2026-11-23,
  `docs/plans/every-paste-at-the-key.md`). The box goes when no tag of the
  block makes it a task any more; the field keeps its value.
- **After an edit outside Aleph** that leaves the keyword and the field
  disagreeing, the keyword wins and the field follows at the next load. A
  load gives and takes no box: a keyword on a block none of whose tags makes
  it a task (a #colega alone, a tag whose tasks are off) loads as a task, as
  on an untagged row.

### 5.7 Notes

A note is plain text under a block's heading, after its drawer: a
description, a comment, a paragraph that belongs to the row without being a
child of it.

- **Opening one**: Alt+Enter, the row menu's "Add note" / "Edit note", or a
  click on it. Alt+Enter or Escape returns to the row's text.
- **It shows** under the row's text, full width, smaller and in muted ink,
  even while the row is collapsed. The placeholder reads "Add a note…".
- **Keys inside**: Enter makes a new row below, where Enter at the end of the
  row's text would put it; Aleph never types a line break into a note, and a
  multi-line note written in Emacs is kept. ↑ at the start goes to the row's
  text, ↓ at the end to the next row. Backspace in an empty note removes it.
  A paste joins its lines with spaces.
- **In the file**, a note line that would read as Org structure gets Org's
  comma escape.
- **What a note does to its row**: it keeps an empty row from going on blur,
  and keeps a lone link from becoming a clone. A merge joins two notes with a
  blank line.
- **Where**: a property definition's note is its help text (§5.5), and a
  day's note shows under the day's title. Value cells take no note.

A note is plain text: pills and links inside one, and finding a note's text
in global search, are open items.

---

## 6. Special Block Types

Seven anchors give the workspace its shape. Each has a fixed ID, shared by
every workspace, and each is restored at every launch: taken out of the
trash, given one placement at its parent, and moved there with its subtree if
found elsewhere. An anchor's label is written when it is created; after that
the file's text wins.

| Anchor | In the file | In the app |
|---|---|---|
| Root | `* Root` | never shown |
| Home | `** Home`, Root's first child | the Notebook, second in the sidebar, after the Calendar (renamed from Home 2026-12-01) |
| Library | `** Library` | Library, folded at the sidebar's bottom |
| Calendar | `** Calendar` | Calendar, in the sidebar |
| Tags | `** Tags` | Tags, folded at the sidebar's bottom |
| Properties | `** Properties` | Properties, folded at the sidebar's bottom |
| Favorites | `** Favorites` | the sidebar's "Pinned" section, which folds from its head (2026-10-16) |

Root is never a view of its own.

### 6.1 Root

One per workspace: the single level-1 heading Aleph writes, holding the
anchors. Another level-1 heading, written by hand, loads with no parent and
is written back only if something links to it.

### 6.2 Notebook

The section the anchor `Notebook` shows (named Home until 2026-12-01; the
identity `home` and `home.org` keep their names, and a workspace made before
that date has its heading renamed by a one-off script). No section claims to be the
starting page: the app opens on Today (§6.4), and the Calendar leads the
sidebar. The user's own outline: where a permanent structure is built, as the day
nodes hold what is captured day to day. Its icon is `home`. "Move to…"
offers Today and Notebook first.

### 6.3 Library

The workspace's registry, kept by the app (§7.2, §7.3). The user writes
nothing into it directly: no new rows, and nothing moved, dragged, pasted or
indented in as a direct child ("The Library files itself: new rows go to
the Notebook."). Moving a row out, to the Notebook with "Move to…", is allowed, and inside a
Library node everything works as anywhere else. It holds tagged nodes,
clones, link targets with no place, and orphans. Its View… panel starts
with a Show row, "All · Orphans (N)" (since 2026-10-14); while Orphans is on
the View button carries its dot, the chip under the title reads "Orphans",
and Clear lists all of it again. The choice lasts while you stay in the
Library and is not written to the file. An empty list says "No orphans.
Every node in the Library appears outside it, or something links to it."
The panel has the Filter every other list has (since 2026-11-25,
`docs/plans/library-filter.md`): it tests the Library's own nodes alone,
and a node opened in place shows all of its rows. It works with Show: with
Orphans on, the list shows the orphans the filter matches, and the chip
reads "Orphans · Filtered: 2 of 12"; with the filter alone, "Filtered: 40 of
1,805", of the Library's nodes. With both on and none matching, the list
says "No orphans match the filter. Clear it to see them all." The filter's
query is kept in the workspace's settings (`library.view.where`), and
reaches the phone, which shows the matching nodes, each one's rows whole.
The Library rests on its own view, Created, newest first: there its View
button shows no dot and no chip names it, and Clear brings it back from any
other (since 2026-11-13).

Never filed: anchors, calendar years, months and days, tag blocks,
property definitions, and `Fields` and `Template` containers. An `Options`
container, its options and the rows inside a Template follow the ordinary
rule.

The Library entry is no place the user put the node, so it stays out of the
reference count, References' "Cloned in" and "Mentioned in", and the Shape
criterion. On its top-level rows, Enter, Tab, Shift+Tab and merges ring the
bell, Shift+Enter still makes a first child, and a row emptied there goes
only when it is an orphan. Deleting a top-level row dissolves the node
(§8.3).

**Its order is the order its pages were made** (since EA12a,
`docs/plans/ea12-the-folder-of-org-files.md`, question 1), and it keeps it
itself: it is always sorted, its View panel's Sort offers no "Your order",
a drag shows no drop line at its top level and lands nothing there, and
Cmd+Shift+↑/↓ does nothing at its top level (since 2026-11-23). A node
dragged out of it lands in the outline it's dropped in, a page open to the
side say, as Move to… takes it. Created, oldest first, lists
the pages as they were made. Pages made in one minute keep the order they
were filed in, since the files hold a page's creation to the minute. Each page is written in the file
of the month it was made (`library/2026-10.org`, §18.1), which no tag or
move changes.

It is folded at the sidebar's bottom, with Tags, Properties and the Trash
(TV1, 2026-10-09).

### 6.4 Calendar

Daily nodes, in `** Calendar` as year, month and day, headed as Org's
datetree heads them: `*** 2026`, `**** 2026-09 September`,
`***** 2026-09-25 Friday`, so `org-capture`'s `file+olp+datetree` target files
into the same days (`docs/plans/datetree-names.md`). Each heading is read by
its date, as Org reads it: the word after the date is not checked, so a day a
Portuguese Emacs filed (`2026-09-25 sexta`) is that day, opened and never
doubled, and keeps its words. Aleph writes English names. Days are kept in
date order, and each load sorts a file edited out of order. A calendar level
with nothing in it is not written: a day survives with children, a note,
tags, values, or a link to it.

- **Today's node** is made when the app opens, and the app opens on it.
  Today is the date on the user's clock, in local time, wherever the app
  reads it. Choosing another opening view is not built. In the continuous
  mode (below) opening makes no day.
- **A tag for every year, month and day** (backlog #59, 2026-12-12), three
  rows in Settings › Calendar, each choosing one tag or None, kept in the
  workspace's settings by the tag's id. Every node of the level, past ones
  included, then shows the tag's properties, with no chip for the tag
  beside its name. Nothing is written for a day until a property is
  filled; the day's heading in the file carries no tag. The Tags page
  counts and lists those days. Choosing None leaves the filled values
  where they are. A choice takes no undo step. **A day shows the rows of
  its tag's Template** where their copies would stand, and writes none of
  them (backlog #1586, 2026-12-16). A change to one makes its copy, with the
  rows above it in the Template, in one undo step: typing in it, a tick, a
  row added beside or under it, a move, a tag, a property. Opening its page
  makes the copy too. Deleting one keeps it out of that day for good
  (`:TEMPLATE_DELETED:`). A row written below them leaves them drawn. A
  search in the Template is drawn too, and lists its results for the day
  while the day is on screen: results are kept for no day, and a new match
  joins about a second after you stop writing. A clause on This day (§6.7)
  lists each day its own: the search reads the date of the day that draws it
  (backlog #1587). Changed on a day, it becomes
  that day's own search node. Choosing None takes the drawn rows away and
  leaves the copies. A year's and a month's Template rows, and the phone's half,
  are not built (`docs/plans/calendar-tags.md`).
- **Continuous scrolling** (VZ2, 2026-10-16; its end and folds, #1351, 2026-12-12), a switch in Settings ›
  Calendar, off by default and kept in the workspace's settings: the Calendar's own page is
  its days in one list, newest first, opening with today's heading under
  the trail. Every date shows from a week before today to a week after it.
  Past that week ahead the list holds only the days that exist, each under a
  line saying how far ahead it is ("In 4 weeks"), and its top offers "Pick a
  later day…". Before the week back it holds the days that exist and the empty
  dates between them; a run of three or more empty dates shows as one line,
  "12 days with nothing written, 3–14 September", with "Pick a day…" beside
  it. The list ends at its oldest day, with "Pick an earlier day…" under it,
  and its scroll ends with that day under the trail. A date the list doesn't
  show, picked or stepped to, shows as a day never made, and nothing is
  written until a row is. Every way to a day shows it in the list: a link or a
  mention, a Date value, a crumb, a day on a month's page, a pin, the graph,
  the sidebar's Calendar and Cmd+Shift+1 (today), and Back and Forward into a
  day's view; one list serves them, so a way to another day only scrolls it.
  Each day is its row, open, in a heading's dress: its name (a click brings it
  under the trail), its fields, its rows, a + row and its References. A date
  with no day shows its heading, muted, and a + row; writing there makes the
  day. Previous day, Today, Next day and the picker sit on the sticky trail's
  line and count from the day at it, Previous and Next as their chevrons
  alone, so the path has the room. A step glides to a day already drawn and
  lands at once on one further off; a date picked far away fades in. The trail
  names the day once its heading has scrolled under. A past version (H2) keeps
  the day's page. Select All covers the day the caret is in, every row of it,
  and no other day; with no caret it selects nothing (§11.4, Cmd+A).
- **Titles**: "Calendar", "2026", "September 2026", "Friday, 25 September".
  Today's reads as its date too, with a marker beside it, "Today" in the
  accent and outlined, on its page and on its heading in the continuous
  Calendar (2026-10-28; "Today, Friday, 25 September" until then). A row, a
  crumb or a tab reads "2026", "September", "Friday, 25 September": Aleph's
  labels, from the heading's date.
- **Moving about**: "Previous day", "Today" and "Next day" on a day, and a
  month picker ("Pick a date") with a bar under each day's number, as wide
  as the rows under the day, every level down, on a log curve to the
  calendar's busiest day, 2px tall, none for a day with no rows (since
  2026-11-13; the index keeps each day's count, migration v27). The
  sidebar's "Go to Today" shows when you are elsewhere. Previous day and Next
  day land the day at once and count from the day the last press asked for. A
  press while the page fades ends the fade.
- **Only days hold rows.** Typing under the Calendar, a year or a month is
  refused ("Cannot create blocks directly under Calendar. Use the calendar
  to navigate to a day.").
- **A day is the one original of its date.** Every date mention links to it,
  labelled with the day's title without "Today". It is never cloned and never
  filed. A day placed anywhere besides its month (a clone an older build
  made, or a link line written outside Aleph) becomes, at load, a row holding
  the day's link, as a date mention writes it; a pin stays a pin. A date property's value is an Org
  timestamp (§18.1), and the day lists it under "Appears as" by its date: a
  range on each day it covers. Its row opens nothing under it. The value is
  a pill and its bullet the diamond: a press on the pill selects it,
  Backspace takes it, the calendar icon after it opens the picker, and a
  double press on the diamond opens the day it starts on, made if needed
  (2026-10-11).
- Calendar levels take no checkbox and appear in no search results. Their
  titles take the row's menu with pin, History and Show in graph, and no
  move, kind or delete (2026-10-08). The @ menu, the node picker and a
  value's suggestions leave them out too (2026-10-14), with the Date and
  Number fields' values (2026-10-15): a date comes in through the @ menu's
  date row, which finds its day.

Dates typed in words are read in the @ menu (§11, "The @ menu") and in a Date value's
picker, which takes "amanhã 15h" or "next friday 2pm-3pm" in a field above
its month (DT2).

### 6.5 Tags

The anchor for tag blocks (§5.4), under Root. The app shows it as a section
of its own, titled "Tags", folded at the sidebar's bottom with the Library,
Properties and the Trash, and on Cmd+6. A tag's page starts its path with
the section's icon, which opens the section. Tags and Properties are never
a row (since 2026-10-14). Their lists take a view, as the Notebook's and the
Library's do, kept on the anchor's drawer (since 2026-10-20): it changes what
shows, and the file keeps the tags in their order, which picks a new tag's
colour. A tag's page and a property's page keep the schema's order, with no
View button.

Definitions are written from the index, and containers are known by
`:KIND:` (§18.1). Tags, definitions and their containers stay out of search
results and out of the graph.

### 6.6 Properties

The anchor for property definitions, under Root, a section of its own as
Tags is, on Cmd+7. A property's page starts its path with the section's
icon. Definitions, their settings and their values are in §5.5. A definition is the same row under
this anchor, hoisted, in a block's Properties and in a tag's `Fields`, and
`e2e/row-consistency.spec.ts` holds it to that.

### 6.7 Search Nodes

A search node is a block that holds a query and shows its results as its
children, live.

**Making one**: type `?` as the only character of an empty row (the space
after it is dropped), or use the row menu's "Turn into search node"; "Turn
into plain block" reverses it. An untitled one reads "Untitled search". In
the file it is `:KIND: search` with a one-line `:QUERY:` holding JSON; a
property clause names its property by name. A line Aleph can't read, no JSON
or a clause missing what it needs (an edit outside Aleph), runs as no search:
the panel says so in place of its empty state, and the line stays as written
until a clause is added, which replaces it (#1477, 2026-12-10).

A search node takes its tags' fields as any node does: its Properties show
under its title, on its row and its page, and their values sit in its drawer
after `:QUERY:` (2026-10-11).

**The panel**, under the Properties and above the results, is a "Search"
disclosure: "Match all | any of", the clauses (dragged by a grip to
reorder), "No filters yet. Add one below." when empty, and "+ Tag",
"+ Property", "+ Node", "+ Text", "+ Meaning", "+ Date", "+ Task",
"+ Shape", "+ Kind".

**The criteria:**

- **Tag**: is one of, is all of, is none of, has a tag, has no tag. A tag
  matches the blocks of every tag that extends it (§5.4).
- **Property**: by the field's type. Free takes is, is
  not, is one of, is all of, is set, is empty (a node compares by id); Number adds <, ≤,
  >, ≥; Date takes is, is not, <, ≤, >, ≥, is set, is empty, against a day,
  a moment (a day and a time), the live Today or the live Now, or This day,
  the date of the Calendar day the search sits on, the nearest day above it
  (backlog #1587): "is" matches
  a value the day or the moment falls in, "<" one that starts before it,
  ">" one that ends after it; against a moment, a value with no time runs
  from its day's start to its end, and Now is the moment the search runs.
  The date comes from the Date value's picker (§5.5), one point: a day and
  a time, "Type a date", and Today and Now buttons, which the bare words
  ("today", "hoje", "now", "agora") also give; a day picked on the grid
  stays put (2026-10-12). A search node's picker adds This day, which "this
  day" and "este dia" also give; a view's filter offers no This day. A
  search on no day (a tag's Template on its own page, a page outside the
  Calendar) finds nothing for a clause on This day, and its panel says so.
  Boolean takes is, is set, is empty. A field
  matches as Notion and Airtable match a filter (2026-11-13): "is not"
  takes a row whose field is empty, and so does a Boolean's "is false",
  which its cell draws as an unticked box; every other comparison needs a
  value. Text compares with letter case and the space around it left out,
  accents counting. The value picker lists the
  options, then the values in use with a count, spellings that differ only
  in letter case as one entry; an unused option is dimmed,
  and a value nothing holds any more is muted. A range takes free entry,
  offered as `Use "42"`. Under "Match all" with a tag clause, the property
  list narrows to the fields the tags bind.
- **Node**: child of, parent of, descendant of, ancestor of, links to,
  linked from, references, part of, against a picked node, and each negated
  after them (not child of, doesn't link to, not part of, …; 2026-11-13), a
  Not around the clause in the `:QUERY:` JSON. Clones count; pins don't.
  Part of follows the part-of fields' values to the node "within N levels",
  3 for a new clause, 1 for the direct parts, the field left empty for the
  whole chain (`"depth"` in the `:QUERY:` JSON, absent for the whole
  chain); a part in the Trash ends its branch.
  The picker offers "This node" and "This node's parent" first (FD2,
  2026-10-09, `docs/plans/fields.md`): the block the search node sits
  under (its first place's parent), and that block's parent, read where it
  runs. A Free field's value can be "this node" too ("company is
  this node"). In the `:QUERY:` JSON they are `"this"` and
  `"this-parent"` where an id would be; with no such block the clause
  matches nothing.
- **Text**: "contains" matches every word typed as the start of a word, or
  one of its forms (a plural, a singular, a 1990 respelling), in any order;
  "contains exactly" the words in that order, each whole; "does not
  contain" and "does not contain exactly" take the rows each leaves out
  (2026-11-13). They read the
  block's text as it shows, its other names and the note under it
  (2026-10-10; notes were left out before, while Cmd+F's Matches read them),
  accents and case aside, by the search rule (§13.5, S5), and neither takes
  a typo or a word inside another, so a saved search lists the same rows
  tomorrow. Since S5 the words can sit in the text and the note both, and
  "contains exactly ana" no longer finds "Mariana".
- **Meaning** (S4): the blocks closest in meaning to a text, from the
  semantic index (§13.6), whatever their words or language. The clause
  names its window — "the N closest", default 25 — and the window lands
  after the other clauses have filtered, so `#task` plus meaning "cooking"
  reads: the 25 tasks closest to cooking. Under "Match any" the arm stands
  alone, its N closest joining the union. It takes no Not: "far in meaning"
  has no edge a user could predict, so the save refuses one and a negated
  clause arriving from the file matches nothing. In the `:QUERY:` JSON it
  is `{"kind":"meaning","text":"…","count":25}`. While the index fills, the
  panel shows how far it has got and the list completes itself once a pass
  settles; without a worker the clause matches nothing and the panel says
  why.
- **Date**: Created, Edited or Done; on a day, before or after a day or a
  moment, or in the last N days. Today goes with "on" alone, since these
  times are never in the future: "after today" would find nothing, and
  "before today" all but today (2026-10-11). The date comes from the same
  picker as a Date field's clause, a time beside the day for before and
  after, none for "on", and Today offered with "on" (2026-10-12). This day
  goes with on, before and after: a day on a page can lie in the past
  (backlog #1587).
- **Task**: is open, is done, is a task, is not done, is not a task.
- **Shape**: has children, has no children, is in more than one place, is in
  one place.
- **Kind**: is or is not a search node, a code block, a quote or a trail,
  read from the block's `:KIND:`; or a link, a number or a date, read from
  its text (FD3, 2026-10-09, `docs/plans/fields.md`): a date is an Org
  timestamp or a link to a day, a link any other link (a node, a file, the
  web), a number the whole text a number. In the `:QUERY:` JSON it is
  `{"kind":"block-kind","is":"search"}`.

**Results** leave out the search node and its ancestors, anchors, calendar
levels, tag blocks, definitions, containers, trashed blocks and value blocks
with no place. They are sorted by last edit, newest first, up to 200 — and
by closeness when a meaning clause is present, scored rows first. Each
result is the node itself (its Library entry when filed), with its checkbox
and tags, editable in place. Its place in the tree is elsewhere, so a tree
gesture on it (Enter, Tab, Shift+Tab, a merge by Backspace or Delete, a move
by Cmd+Shift+↑/↓) rings the visual bell and changes nothing, and the rows
beside the results can't merge into them; Shift+Enter still makes a child
of the node, and pasted lines land in the row as text. An empty query
returns nothing.

**Live results**: the main process keeps every search node's results, and
re-tests the blocks each write changes against the queries it could change
(EA8, `docs/plans/ea8-search-kept-current.md`). A search node on screen,
open or collapsed, reads its results again when the write's change set
names it, wherever the write was made. A query that reads past a block (its
descendants, its ancestors, another block's links, a chain of parts) is
kept too, and runs whole on a thread of its own when a write changes what
it reads of that block; one by meaning, when a pass of the semantic index
changes its text's pool (P5, `docs/plans/p5-every-search-node-kept.md`). A
query that reads the clock runs whole once the writes pause, and at
midnight. While the last click or focus landed inside
it, a result that stops matching stays where it was, and leaves at the next
click or focus outside, so a row doesn't vanish under the hand working on
it. A task ticked in a result list stays there, struck through, until then.

**New since you last looked** (backlog #132, the desktop built 2026-12-09,
`docs/plans/new-since-you-looked.md`): a result that wasn't among the
node's results when its last look ended has History's "added" wash, in its
place. A look is the time the results are on screen, on the node's page or
under its open row; the first look marks nothing, and the next look clears
the mark. Each computer keeps the ids at the end of each look in its local
storage, out of the files; past 5,000 results nothing is kept or marked.
The phone's half is not built.

A search node can be an option source for a field, a property value, and a
pinned item in the sidebar.

Not built: the page a search node sits on (its top row), a table view (T8, parked), and factory-default search nodes for a
new workspace.

### 6.8 Formulas (phase 1, FX; formula rows built, FX2; picking and pointing built, FX3; formulas in properties built, FX4; formulas in a sentence built, FX5; the nodes above built, #1576)

A formula is a node of kind `formula` whose text works out a value from numbers and other nodes, written with
`=` first, as a spreadsheet writes it: `=SUM(ABOVE)`, `Yearly =[[Monthly]]*12`,
`=IF([[Left]]<0;"Over";"On track")`. It replaces Draft 18's tree-as-AST design (`#function`, `#call`, `#bind`
and `#ref` blocks, one row per operator), decided in `docs/plans/programmability.md`: spreadsheet syntax in a
row's text, held to LibreOffice by FX1's tests. FX2 (2026-12-09) built formula rows (`docs/plans/fx2-formula-rows.md`,
`docs/engine.md`, Formulas).

**Making one.** The first `=` typed in a plain row's text makes it a formula, at the key, as one undo step
("Make formula"): alone on an empty row, or right after a name, as in `Rent=` or `Monthly rent =` (backlog
#1511), the name then being the formula's. A name is one or more words of letters and digits, the first word
starting with a letter, with an apostrophe or a hyphen allowed inside a word. Any other character before the
`=` keeps the line as text (`2+2=4`, `Note: x=5`, `tax_rate=1`, a link or a web address), and so does a
paste. A line already holding its value gets its `=` the same way: `Isto 20` with a `=` typed after `Isto `,
or `20` with a `=` typed at its start, becomes the formula `Isto =20` or `=20`. The `=` is typing: undo makes the row plain and keeps its `=`, so a line such
as `E=mc2` stays text after one undo. Backspace on that `=`, nothing after it, makes the row plain again
("Make plain text"). A name and `=` work on a row of the tree; `=` alone works in an empty property value too
(below, Properties). A page's title keeps `=` as text, and so does a row with a task box or a row directly
under a property's definition. The row's bullet becomes Fluent's f(x) mark. A formula row can't be made a
task. Enter anywhere in a formula starts a new plain
row and leaves the formula whole, and a merge that would cut or join a formula rings the bell and changes nothing.
Links are made by picking or pointing (below); `/` types as a character inside a formula, and so does `#`
except where a tag fits (a list's place, ANCESTOR's), where it opens the tags alone; the @ menu doesn't open there.

**What it reads.**

- A link to a node reads that node's value: a number row's number (by the workspace's decimal mark), a date, a
  boolean, a formula's result, or else its text. A row that is one link reads its target.
- `THIS`, `CHILDREN` and `ABOVE` read the rows around the formula, in their order in the file whatever a view
  hides: a node's rows, its children, and the rows before the formula in its first place. A link to a node with
  rows stands for those rows where a list is taken, and a search node's rows are its results.
- `PARENT` and `ANCESTOR(…)` read a node above the formula (#1576, `docs/plans/formula-ancestors.md`), and
  stand where a link to it would stand: one value where one is taken (its value), its rows where a list is
  taken, and its properties through brackets. Each step up is the node's first place, its oldest that isn't
  in the Library, the Favorites or the Trash; Root is no level, and a walk stops after 100 levels.
  `ANCESTOR(2)` counts levels, 1 being the parent; `ANCESTOR([[#meeting]])` finds the nearest node above
  carrying #meeting or a tag that extends it. A value with no place of its own reads from its first holder.
  The value follows a move, a trash, a restore, a tag added or taken off and a change of Extends.
- Seventeen functions: `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `COUNTA`, `ROUND`, `ABS`, `IF`, `AND`, `OR`, `NOT`,
  `IFERROR`, `SUMIF`, `COUNTIF`, `TODAY` and `ANCESTOR`. Function names are English.
- `[@Price]` reads THIS node's Price (it is `THIS[@Price]` written short), `[[Some row]][@Price]` and
  `PARENT[@Price]` one node's own Price, and `list[Total]` a property across a list's rows (below,
  Properties). After a link, PARENT or ANCESTOR, `[Total]` with no `@` follows the link's rule: one node's
  value where one value is taken, its rows' where a list is.
- A formula never sums itself. A formula that reads itself through other formulas is `#REF!` on each of them.

**What it shows.** At rest, the row shows its name, a faint `=` and its value (`Yearly = 11 580`; backlog #1511, 2026-12-16), or the value alone when it
has no name; the name is the text before the first `=`, and a link to the formula is labelled with it. Results
group thousands with a narrow no-break space and use the workspace's decimal mark. While the caret is in the row,
it shows the formula, a faint `→ value` after it, and each link to a node as one pill holding its name and, where the node has a value of its own, that value, faint (backlog #1653). An error shows in
place of the value: its token (`#DIV/0!`, `#NAME?`, `#VALUE!`, `#REF!`, `#NUM!`, `#ERROR!`) and a few words
saying why. While a value is being worked out the row shows `…`. A value follows a change to anything the formula
reads within the same change, at every size of workspace.

**The file.** The text is kept in one stored form, whatever the Settings say: names in capitals, `;` between a
function's values, numbers with a point, and a zero-width space where Org would read a marker as markup, so Emacs
reads the heading as text and every link stays followable. The file never holds a result: values live in memory
and are worked out again at each open. A formula typed outside Aleph loads as a formula when its drawer says
`:KIND: formula`.

**Settings.** Settings › Workspace › Numbers holds the decimal mark (`1.5` or `1,5`) and, with a point mark, the
mark between a function's values (`,` or `;`). Both start from the Mac's region. A change reads and shows every
number by the new marks and leaves the files' formulas as they are.

**The phone, the MCP and search.** The phone shows each formula row's name and value, worked out by the Mac and
carried in the snapshot (`docs/formats/snapshot-and-captures.md`); it edits none. `read_node` gives a formula's
value next to its text, and a search's Kind choice has "a formula".

**Picking.** (FX3, 2026-12-10, `docs/plans/fx3-picking-and-pointing.md`.) Typing a word in a formula, such as
`=SU` or `=1+Gro`, opens a list under it of the functions, the words (`CHILDREN`, `ABOVE`, `PARENT`, `TRUE`, `FALSE`) and
the nodes that fit the place under the caret; what doesn't fit is hidden. A number place offers numbers, dates
and formulas, and a node with rows as `SUM(node)`; a test place offers booleans, numbers and formulas; a list
place (`SUMIF`'s) offers nodes with rows and search nodes; any other place offers every node. A formula is never
offered where it would read itself. Each node shows the value it would bring, or "3 nodes" for a list, and
"3 nodes · 43.55" once highlighted. A number row is found by its parent's words. ↑ and ↓ move the highlight,
Enter or Tab puts it in, Esc closes the list and keeps the word, and the list opens on typing only. `@` in a
formula opens the same list for nodes alone, over several words, and on its own lists the nodes nearest the
formula. While the caret is inside a function's parentheses, a label above the line shows the signature,
`SUM(number; …)`, with the argument under the caret in bold. Both follow the workspace's decimal mark and
separator. A formula's page title (a hoisted formula) has neither yet.

**Pointing.** While the caret is in a formula at a place that takes a value, a click on another row, on a link
in its text, or on a page's title links that node at the caret and the caret stays in the formula; the node
under the pointer shows a dashed accent frame and the link cursor when it fits. A bullet folds or opens as
ever. With ⌘, ⇧, ⌥ or Ctrl held, or a touch, the click is ordinary. Once the place is filled a click is a
click again.

**Properties.** (FX4, `docs/plans/fx4-formulas-in-fields.md`.) A property's value can be worked out by a
formula, as a spreadsheet's calculated column works out each row.

- *A property set by a formula.* On a property, Set by · Formula (on every type) puts a row with `=` under
  the setting with the caret after it; its formula, such as Total `=[@Price]*[@Qty]`, works out the value for
  every node that has the property: each node a tag it carries binds it on, and each node holding a row of
  it. The value shows in the node's Properties read only, as a time Aleph sets shows, `…` while it is worked
  out, an error's token with its words on hover; nothing is written to the nodes. While Set by is Formula
  the settings show Type, Set by and the formula; Multi, Values, Default and Fill from the parent hide. Set
  by turned back keeps the formula, hidden, and the values the nodes held before come back. The file writes
  `:SET_BY: formula` on the definition and the formula as its first formula row.
- *A value that is a formula.* `=` typed alone in an empty value of a Free or Number property whose Values
  are Freeform makes that value a formula row, with its result at rest; Backspace on `=` alone makes it
  plain again. In a Date, Yes/No, fixed-options or Nodes property `=` types as a character. THIS is the
  value's node, the first made when the value is shared.
- *References.* `[@Price]` reads THIS node's Price; `list[Total]` reads Total across a list's rows (a node's
  rows, a search node's results, or a tag's nodes: `=SUM([[#invoice]][Total])` on a day). A property is
  linked by its definition, so a rename keeps the formula. A node without the property reads it as empty,
  and a property with several values gives its first. A property in the Trash shows `#REF!`, a name typed
  in brackets with no link `#NAME?`, a property's own formula read as a value `#VALUE!`, and `[@Total]` in
  Total's own formula `#REF!` as a cycle. On screen each reference is one chip with no bracket and no `@`:
  THIS and the property, or the list (or CHILDREN, ABOVE, PARENT, `ANCESTOR(meeting)`) and the property;
  the text and the file keep the
  brackets. An arrow against a chip, or a press on it, selects it as an image's chip is selected, the caret
  hidden; a further arrow moves past it, Esc steps out, and Backspace or Delete takes it whole, beside it or
  selected. A chip is one target, its names open no node; Enter with it selected, or a double press on it,
  opens it in place as its text with the picker on it, and a pick swaps the property in one undo step.
- *Picking.* Inside a property's brackets (`[@`, or `[` after a list, PARENT or ANCESTOR) a list headed
  Properties offers the node's properties, or the list's, each with its value where it has one; Enter, Tab
  or a `]` typed on a name the list holds puts in its link, with its `@` where the brackets read one node's
  own property. With no node above to read, the list says why in the error's words. Where a list is taken the picker offers tags too, under Tags, each
  with how many nodes carry it.
- *Elsewhere.* Show on a list shows a computed value and a formula value's result beside each row; Sort and
  Group leave a property set by a formula out. `read_node` gives the value worked out, `tags_and_properties`
  the property's formula, and `set_property` and `clear_property` refuse to write it. The phone shows each
  computed value and each formula value's result, worked out by the Mac and carried in the snapshot.

**In a sentence.** (FX5, `docs/plans/fx5-formulas-in-a-sentence.md`.) A row's text can hold a formula between
`{=` and `}`: "we have {=[[Left]]} left" reads "we have 1 240 left".

- *Making one.* `=` typed right after `{` opens a pair of braces with the caret inside; the formula is typed
  there with FX3's picker, signature and pointing, its value faint after it as `→ 1 240`, worked out
  300 ms after the last key. A paste of `{=…}` as text makes one, and a `{=` with no closing `}` stays text.
  Plain rows, tasks, quotes, a value that is a plain row and a page's title take formulas; a formula row, a
  code block, a tag's name and a search node's query keep `{=` as text, and so does a zero-width space
  between `{` and `=`.
- *At rest.* The formula shows its value in place, in the row's ink with figures of one width and a faint
  dotted line under it, `…` while it is worked out, an error's token in red. An empty result shows the
  formula's text, faint. It reads like every formula (above): a link's value, `THIS` (the row), `CHILDREN`
  (its rows) and `ABOVE` (the rows above its first place); a value with no place of its own reads from its
  first holder.
- *Under the caret.* → or Delete just before it, ← or Backspace just after it, or a click opens it, showing
  its formula, `→ value` and, for an error, its words. ← at its start and → at its end close it, as do Enter
  and Esc (after the picker), Tab, ↑, ↓ and leaving the row. Backspace or Delete on an empty one removes it;
  on one that isn't empty, at its edge, they ring the bell. A selection takes a closed formula whole.
- *Copy.* Text selected in a row and copied holds each formula as its value for other apps, and as its
  formula for Aleph, so a paste in another row brings the formula. Rows copied whole hold the formula in
  both.
- *The file.* The heading holds the formula in the stored form (above) and no result, with a zero-width space
  wherever Org would read a marker as markup, so plain Emacs reads the heading as text and links, each link
  followable. A link's stored label and search read the formula's text: `{=Left*2}`. Search finds the row by
  its words and the formula's, never by its value.
- *Where the row is named* (#1641). A link's pill, a row that is one link, the link picker's rows, a search's
  results, the crumbs, a tab's title, the sidebar's names and the Graph's labels show the row as it shows
  itself at rest, each formula as its value, its error's token or `…` while pending, and follow a new value
  with no reload. The file's labels keep the formula.
- *Elsewhere.* `read_node` lists each formula in a node's text with its value or error; a text written with
  `{=…}` through the MCP is stored in the stored form. The phone draws each formula as its value or error's
  token, worked out by the Mac and carried in the snapshot.

**Not built.** The picker, the signature and pointing in a hoisted formula's title. Search, sort, group and
filter by a property set by a formula; a formula value in a Date or Yes/No property; a formula on one tag's
binding of a property; every value of a property with several values; pointing at a tag. In a sentence:
finding a row by its formula's value; a value on labels away from the row (a link pill to it, a crumb, a
tab's title); a link to the row yielding its values; following a formula's links on the phone. Later,
outside FX: `LET`, `LAMBDA`, `FILTER`, `SORT`,
`UNIQUE`, `XLOOKUP`, the text and date functions, `SIBLINGS`, number formats per formula, keeping a value
as a plain row, the MCP making formulas, and scripts (a sandboxed JavaScript function called from formulas,
decided once formulas ship). The instance never evaluates a formula: evaluation is the client's.

---
## 7. Nodes, Places and Clones

### 7.1 One Block, Many Places

A block exists once. Each place it appears in the outline is a **placement**:
a row in the index with its block, its parent and its position. Every
placement shows the same block, so an edit made through one shows through
all of them.

The words the app and this document use:

- **Node**: a block, seen as a thing in its own right.
- **Placement**: one row in the outline where a node appears.
- **Place**: a row that is the node, or a field that holds it, outside the
  Library (since 2026-11-19, `docs/plans/exact-clones.md`). The Library
  entry, a pin in the sidebar, and a placement under a trashed parent are
  not places.
- **Home**: the node's Library entry, when it has one. The file writes the
  node in full there, heading, note and children; every other placement is a
  one-line link heading (§18.1). A node without a Library entry is written in
  full at its earliest placement.
- **Stand-in** (internal): a row whose whole text is one link to the node,
  with nothing under it. Its places count as the node's places. A link with
  rows of its own under it is a row of its own that mentions the node.

A placement has a kind. A **reference placement** comes from an @-mention
that became a clone, or from a binding in a tag's `Fields`, and is written
`[[ref:…]]`. Any other placement is the node's own, written `[[id:…]]`. A node
appears at most once under any one parent.

**A link target is always a node.** A row that holds nothing but a link
stands in for its target and is never itself linked to: every write resolves
the chain first, so a link, a clone, a value or a search result always points
at the node. A link that would point back at its own block becomes plain
text, and a block cannot be a clone of itself.

**Templates are copies.** A tag's `Template` rows are copied into each node
the tag is applied to, remembering their source. Editing the source updates
the copies whose text still matches it; a copy someone edited keeps its text.

### 7.2 Filing in the Library

The Library files itself. A node is filed, meaning it gets a Library entry,
when:

- it carries a user tag;
- it has two or more places, a field that holds it among them while it has
  a row (since 2026-11-19): a value typed in a field for the first time
  files nothing, and an option, whose home is its field's Options list,
  files by no field;
- its only place is a row made with @ (written `[[ref:…]]`, a clone's
  line left with one place when the node's other row goes) or a link alone
  on a row: a mention's row is no home, so the Library stays a node's home
  until it's deleted (since 2026-11-19);
- it has no place and live content links to it (a **link target**), such as a
  node made with "+ Create" in the @ menu.

Filing happens at once, in the same step as the change that caused it, and
undo reverses both. A load runs the same rule over the whole workspace.
Anchors, everything under Tags and Properties, and calendar years, months
and days are never filed. A new entry goes where its making puts it in the
Library's order (§6.3).

Filing moves nothing on screen, and it changes how rows look: once a node
has two or more places, each place shows it as a clone (§7.4).

**A lone @-mention of a node placed elsewhere becomes a placement.** A row
whose whole text is one mention of a node with another place shows as a
pill with the diamond while you type, and on blur it turns into a placement
of the node, made with @: a clone (§7.4). **A mention of a node in no other
place is a link**, and stays one (since 2026-11-19, evening,
`docs/plans/exact-clones.md`, decision 9): a row of its own holding
`[[id:…][name]]`, drawn as a link, a click on it opening the node, its
node in the Library. It becomes a placement of the node once the node has
another place, a second link alone on a row or a field among them. A row
like it that arrives from the file with a
drawer of its own (written outside Aleph, or by an older build) turns at
load, through the same checks, when nothing else is on it and nothing links
to it; the save after the load writes it as a placement line. Such a row stands for its node: hoisting it opens the node's page, and a
hoist before the row loses focus converts it then, as the blur would. It stays a row holding the link when the target is a
calendar day or in no other place, the row has a note, a tag, a field or children, it is a task,
its parent already holds the node, it sits at the Library's top level, or it
sits under Properties. The row the clone replaces goes for good, and leaves
nothing in the Trash; an undo makes it again as it was. One something links
to goes to the trash, where an undo finds it (2026-10-28).

### 7.3 Leaving the Library

An untagged node's Library entry goes when the node is down to one place,
a row you typed: that row is its home, and the next write moves the full
heading to it. A row made with @ is no home: a node whose only place it is
keeps its entry (since 2026-11-19, `docs/plans/exact-clones.md`; the night
before it went). A link alone on a row keeps the entry too, since the node
has no placement to be written under.

A node with no place stays filed while something references it: a link in
content, a property value, or a saved search's target. A Library node with
no place outside the Library and nothing naming it is an **orphan**, tagged
or not (2026-11-14): a field value or a mention is a place a node stands.
Orphans are computed, never stored: the row carries an "Orphan" chip
("Nothing links to this node, and it appears nowhere outside the Library."), and the
Library's View… panel offers "All · Orphans (N)". A kept page is no
orphan: it stands in the Library alone by design, named by the address it
keeps, which any link to that address shows it through (since 2026-11-17,
`docs/plans/keep-page.md`); a place of it taken away leaves it filed. A
place is no orphan while a live row was made there: a row's Made at names
its place as a link does (since 2026-11-18, `docs/plans/where-made.md`),
and its last place outside the Library deleted leaves it filed.

Nothing moves into or out of the Library by hand, except "Move to…" Notebook,
which is the way out, and the undo of that move.

### 7.4 How a Clone Looks and Behaves

**The clone rule** (since 2026-11-19, `docs/plans/exact-clones.md`, revised
the same afternoon: a row either is a node or mentions one). A place is a
row that is the node, or a field that holds it, outside the Library: one of
the node's placements, a stand-in (a row whose whole text is one link to
it, nothing under it), or a value naming it. The Library entry, a pin, a
tag, a mention inside a sentence and a link with rows of its own under it
never count. With one place, a row you typed is the node: typing renames
it, rows nested under it go into it. A link alone on a row to a node in no
other place is a link: a row of its own, round, its text the link, a click
opening the node (since 2026-11-19, evening). A clone made with @ that a
delete leaves as its node's only place stays the node: deleting a row
changes only that row. With two or more places, each of the node's rows is
a clone. A field that holds a node with a row files it in
the Library, as a second row would (§7.2). A node with a home of its own (a property definition, an option, a tag, a
day) keeps the older rule: only its placement made with @, placed twice,
is a clone, so an option's row under its field's Options stays plain.

A place is a placement outside the Library and Favorites, under a live
parent, a stand-in's, or a value on a holder out of the Trash.

**A link alone on a row**, with nothing under it, is the pill typed (§7.2)
while its node has another place, with the diamond, until the caret leaves
it and it becomes a placement; while its node has none, it is a link and
stays one. **A link with rows under it** is a row of its own that
mentions the node: a round bullet, a plain row holding the link, and no
place.

A Library entry is never a clone. The rule runs in the main process for
every row it returns, and live in the row while you edit.

**At rest**, a clone's text is a pill. It takes focus and a caret drawn on
either side, and its text is read-only until a double-click. It reads like plain text. The diamond bullet is its one
permanent mark. With the caret beside it, its text breathes from its ink to
its node's tag colour (the bullet's blend for several, or the accent for an
untagged node) and back, 1.2 s each way, held while the caret is; right of
the pill, the caret stands after its tags. Selected, its row draws one box
around its text and its tags, a 1px ring in that colour just outside its
lines, centred on its bullet and on its text, with 5 to 6px of ground on
every side (since 2026-11-18). A row shorter than its line is boxed to its
last word or tag, a wrapped one to the column's width (since 2026-11-20); a
row of one link still being typed in keeps the column's width until it's
left. A press in the
blank after its tags, or on the row's margin past them, puts the caret after
them; one just left of its text, before it. A double-click opens the text
with the caret under the pointer.

**Editing through a clone:**

- **A double-click** edits the node's own text, everywhere it appears. The
  first keystroke shows "Editing in N places" for 2.5 s. N counts the
  node's places, the fields that hold it included, without its Library
  entry, so a node with one place besides the Library shows nothing.
- **Typing beside the pill** makes a new block that holds the link and the
  typed character, separated by a space. The node is untouched; the row is
  now a mention, round, and no place. Brought back to the link alone, the
  row is a placement of the node again while the node has another place, a
  clone; while it has none, the row stays a link to it.
- **Children typed under a clone** go into a local wrapper. Tab or
  Shift+Enter under a clone first turns the placement into a new block that
  links to the node and owns the local children: a row of its own, round,
  that mentions the node and is no place, so the node's other rows may go
  round. The node's own rows stay on its page. When its last child goes,
  the wrapper folds back into a placement of the node, a clone, while the
  node has another place; while it has none, it stays a link.
- **Enter** makes an empty sibling above or below, by the caret's side; it
  never splits the node. **`#`** tags the node itself.
- **Backspace** right against the pill selects it, and a second press removes
  the placement. Cmd+Backspace from its right, Cmd+Delete from its left, or
  Cmd+Shift+Backspace from either side removes it in one press.
- **A merge** never swallows a block that has tags, properties, other
  renderings or references.

Each placement keeps its own collapse state. On listing surfaces
(References and Relations entries, search results) a clone edits as text,
and keeps its diamond: a node listed through its Library entry reads as its
rows do, with the diamond while they are clones (since 2026-11-19). The
Library's own page keeps its entries round.

**Property values are places.** A value points at a block, and behaves as
a row would in its place (since 2026-11-19). Beside it the diamond marks a
node held elsewhere: two or more places, this value included, the Library
entry and pins left out, and the value is a pill. A value that is its
node's only place is the node: round, its own text, typing renames it, as
a node's only row is; Antoine de Saint-Exupéry, named in one field and
nowhere else, reads so. A field's name keeps its type icon and never takes
a diamond.

Shift+Enter under a value whose target has a place adds a
child to the node itself; under a value with no node of its own, the row
shakes (the visual bell). A double-click on the value's bullet opens the node.

**Link labels.** A mention is written `[[id:uuid][label]]`. A label that
equals its target's text follows the target's renames, in the file and on
screen. A rename typed in a row or a title relabels once, when the edit
ends (blur, or the row going), from the text before the typing to the text
after it, so a label the typing passes through is left alone; the app
closing settles a rename still being typed. A custom label (right-click →
"Edit label", or text selected before typing `@`) stays; clearing it, or
setting it back to the target's text, makes it follow again. While the label
differs from the target's text, a reset button at the end of Edit label's
field puts the text back in the field, which Enter or a click elsewhere
saves. A label holding
`]` is escaped the way Org escapes it, with a zero-width space.

**Other names** (`docs/plans/other-names.md`). A node can go by more than
one name: its text is its main name, and it can have others, "Marta
Tavares" on her page and "marta" in the journal. A label equal to one of
them follows edits of that name in the names editor, and a rename of the
main name leaves it alone. Removing a name leaves its mentions as custom
labels. **Make main** swaps an other name with the text, and no label
changes: each mention keeps its words. The main name typed to equal an
other name takes its place, and that name's mentions follow the main name.
Names are plain text, trimmed, none empty, none equal to the text, no two
alike. Values follow the same rules. A tag, a field definition, a day, an
anchor, a container, a code block and a block with no place take none.

They're set in one editor, a popover: the main name on top, read-only; a
field per other name, with "Make main" and × on the line under the pointer
or holding the caret; and a field that adds one. Enter saves; Escape or a
click elsewhere closes, keeping what was typed. Each change is one undo
step. It opens from the "Also" line under a page's title (§11.12), from the
row menu's "Other names…" (§11.13), and from "Edit label": a label that is
none of the target's names offers "Add as another name", which saves the
label and adds the name in one step.

**Days are always linked.** A date mention stays a link labelled "Friday, 25
September", and a day is never cloned. The label names no year, from the @ menu
and from Cmd+F's link alike: on screen, a link to a day of another year draws
its year after the label, and the @ menu's row names the year (backlog #1514,
2026-12-10).

### 7.5 References

Every node shows what points at it, in a References section at the bottom of
its hoisted page and, from the count on any row, inline under that row. It
groups mentions, clones, property values, tagged blocks, the tags that bind
a field, and unlinked mentions; §11.14 has the details. "Cloned in" is how a
clone reaches its other places.

---

## 8. Deletion & Link Integrity

### 8.1 The Deletion Model

A deleted block goes to the trash, a table in the index, and leaves the org
file at the next write for the trash file, `.aleph/trash.org`. Recovery is
undo, and the Trash. The Trash holds what you deleted that holds something.
An empty row, with no text and nothing on it or under it, goes for good
however it is deleted, and so does a row Aleph takes away by itself as it
tidies the outline (a lone mention swapped for its clone, an emptied wrapper
folded back) when it holds nothing more; an undo makes either again (§7.2,
§8.2; your answers of 2026-10-28 and 2026-12-01). A row an undo takes away goes for good
too: the undo of a row you made, or of the rows a paste or a Duplicate
made, leaves nothing in the Trash, and Redo makes it again with its id, its
place, its text, tags, fields and rows (`take-away.ts`; your answer of
2026-11-13). One something else holds by then (a link, a value naming it,
another place) goes to the trash as a delete takes it, and so does a tag or
a field the step made. A row of a tag's Template takes the copies it made on
the tag's nodes with it, for good while nobody built on any of them, and
Redo makes them again; with one built on or in the trash, the row and its
copies go to the trash as a delete takes them, so no copy names a row gone
for good. Rows you deleted under an emptied
wrapper don't hold it: they move out to where it stood, still in the
trash, so the Trash lists them and never the wrapper, and Restore puts them
beside the clone (your Inbox, 2026-11-15). A link to a trashed node is struck through in subdued
ink and goes nowhere.

**The Trash** (TV1, 2026-10-09, `docs/plans/trash-view.md`) is a section
folded at the sidebar's bottom. It lists every trashed block, newest first,
under a heading for the day it went ("Today", "Yesterday", "Tuesday, 10
November"), read by window as the view scrolls (EA10),
each a read-only row as wide as an outline row, with its children folded
under it, and a line above it with where it was, folded to fit, its first
crumb over the row's first letter and no chevron after its last (a path
that is a section alone names it, "Notebook"; where it was is a page before the
Library or Pinned, and an entry whose only place was the Library names it,
"Library", since 2026-11-15; a page the Library holds alone starts the path
with the Library's icon, since 2026-11-16), then, at its right, how many
copies when there are several, Restore and Delete for good as two icons
shown while the entry is pointed at (since 2026-11-13; a References entry's
path sits so too), fading in once the pointer has rested on it for 200 ms,
so a scroll under a still pointer shows none (D123, 2026-11-16), and at
once while it holds focus; its rows open under it, read-only, to see
what you are deleting. A link in them opens its target, as a link in any
row does, and Back returns to the Trash; a link to a trashed node is struck
through and goes nowhere (since 2026-11-16). Since EA4 (2026-10-22,
`docs/plans/ea4-trash-from-the-index.md`) a trashed block keeps its rows in
the index across opens, and the view lists from the index, with no read of
History. The trash file holds each entry as Org, written as the org files
write the block where it stood, with `:TRASHED:` (when it went, to the
minute) and a `:TRASHED_FROM:` line for each place it held: the parent and
the row before it there. A rebuild loads it with the org files, each entry
put back under its parent, still trashed, so another Mac or a moved folder
lists and restores the same blocks. A trashed tag is written as a tag and a
trashed field as a definition, each an entry of its own. Every row that
hangs only under a trashed block is held with it, a trash row of its own
naming its entry, so References, reference counts, inverse relations and
the Graph leave it out as the outline does, and Restore brings it back with
the entry. Deleting a tag holds its Fields and Template, and leaves the
fields they bind. A block stays until it is deleted for good or the trash
is emptied. "The Trash is empty. Nodes you delete wait here."
shows only once the list is known empty.

- **Restore** puts the block back under the parent it had, at its place, as
  undo does; a parent gone or in the trash since files it in the Library.
  One undo step. A tag whose name a live tag took meanwhile joins that tag
  instead, as two Macs' tags of one name join (§4.3): its fields, Template
  rows, settings and links go to the live tag, and the restore leaves no
  undo step (your answer of 2026-11-07).
- **Delete for good** drops the block and what only it held from the index
  and the trash list, after a confirm. Undo can't bring it back; the
  history keeps every version of the file. A Template row going for good
  takes its tie off every copy still naming it, one you built on included:
  the copy keeps its text and its rows, and no longer follows a Template
  (your answer of 2026-11-21).
- **Empty trash**, at the top, asks first, and takes everything.
- **An empty node** (no text, links, values or children) is left out, and
  trashed blocks with the same text from the same place, with nothing under
  them, show as one row with a count.
- A trashed block with no place left (a field's own value block), or with
  nothing in it, is not listed: nothing of it can be shown. The trash file
  leaves it out, and the next open drops it.
- A field whose definition is in the trash stays its definition's: it
  shows on no row, after a relaunch too, and comes back with its values
  when the definition is restored. A list sorted, grouped or showing by
  it keeps that view, and a row that hid it keeps it hidden, after a
  relaunch too, so Restore finds both as they were (since 2026-12-07). A
  definition or a tag in the trash that
  a tag's binding, Extends, child tag or task setting names is a reference
  no load keeps: the load leaves it out, and an open whose index still
  holds such a reference rebuilds, once. Restoring a field brings back its
  declaration and its bindings. A field restored after a live field took
  its name comes back as the next free one, "Venue 2", then "Venue 3",
  with its values; saved searches keep naming the live field (since
  2026-12-09).
- A field in the trash leaves its name free on the nodes that held it: a
  new field of that name takes a value on them, and another field can be
  renamed to it (since 2026-12-09). A node still holds one live field of a
  name: a rename onto a name one of its nodes holds as another field is
  refused, and a field deleted for good joins the live field of its name
  on a node that holds both, its values after that field's own.

What Delete does depends on the row:

- **A row** ("Delete block" in the menu, Cmd+Shift+Backspace, the second
  Backspace on a pill, a selection's delete) removes that placement if the
  node lives on elsewhere: another place, a tag, a property value using it,
  a mention in text outside its own subtree, or, for a PDF's row, a
  clipping of its PDF with a place outside that subtree (2026-10-18). A node left with no
  placement then lives in the Library, note and children with it. Otherwise the node is trashed, and so is a node left
  with no text. Deleting a pin always just unpins.
- **A top-level Library row** dissolves the node (§8.3).
- **A row under Tags** deletes the tag. The dialog asks "Delete #tag?",
  and says what it touches, a sentence per count (a zero leaves its
  sentence out): "12 nodes carry #tag. 2 search nodes filter on it. 1 tag
  extends it." Then what each loses: "Each node loses the tag. It keeps the
  values it holds in the tag’s properties, and what the tag’s template
  added."; "Those search nodes’ filters on the tag match nothing until you
  change them."; "That tag loses the properties #tag gave it. Its nodes
  keep the values they hold in them, and what #tag’s template added."; and
  "Undo puts everything back." A tag nothing uses says "Nothing uses #tag.
  Undo brings it back."
- **A property definition** is trashed and unbound from every tag.
- **A tag's Template row** takes with it the copies nobody edited, and
  brings them back with it.

A trashed block's children go with it, unless they are placed elsewhere
too. Every one of these undoes in one step.

### 8.2 Emptied Blocks

A row left empty goes on blur when it was emptied in that visit, or was
empty to begin with, and has no tags, no children, no note and no other
rendering. It goes through the same rule as a delete, so a node that lives
on elsewhere only loses that placement. Rows with children, tags or a note
stay, and so do search nodes and anchors; a top-level Library row goes only
when it is an orphan. An empty row that holds nothing else and has one place
goes for good, and leaves nothing in the Trash; an undo makes it again
(2026-10-28). Backspace on an empty row removes it as a delete does, for good
when nothing is on it or under it, and puts the caret at the end of the row above. A property value left empty
removes the value. A value you delete whose node lived only in its field (a
name typed there, an image pasted there) takes the node to the Trash with it
when it holds anything, filed in the Library, so the Trash lists it and
Restore brings it back to the Library; one undo puts the value back in its
field, the node with it, and an empty one goes as before (2026-11-14).

A blank row a step created and nobody used goes with that step's undo, so
undo never brings back empty rows.

### 8.3 Deleting a Node With Several Places

Deleting at one place removes that placement only. Deleting the last place
trashes the node, with no warning, unless something still uses it (§8.1);
undo brings it back. A tag alone keeps nothing (2026-11-14): a tagged row
deleted from the only page it stands on goes to the Trash when nothing names
it. When a field value or a mention names it, it stays in the Library, and
a toast says so, counting what names it by kind: "Irene Duarte stays in the
Library, named by 10 field values and 2 mentions", with Show (its page, whose
References list them) and Delete everywhere (§8.3's wipe, one undo step).

**Deleting a Library row** takes the node out of the Library, one of two
ways (2026-11-14, revised 2026-12-12, `docs/plans/keep-plain-copies.md`).
When something uses it, a dialog comes first: "Delete "<text>"?" (or
"Delete N nodes?"), a sentence per count, a zero leaving it out ("It
appears in 2 places outside the Library. 3 nodes mention it. It is the
value of 1 property."), then "Delete everywhere moves it to the Trash, with
whatever only it holds, and takes it out of every place. Keep it where it
is takes off its tags and its Library entry, and keeps everything else. It
stays in its first place. Each other place gets a copy, with copies of the
nodes under it. Delete everywhere turns each mention into plain text. Keep
it where it is keeps each mention’s link. Each of those properties keeps
its value’s name, as plain text. Undo puts everything back." **Delete
everywhere** is its main button, the one Enter presses: the node goes to
the Trash with its rows (a row of it that lives elsewhere too stays there)
and with every place it held, so its Trash entry shows the page it stood on
and Restore puts it back on each (2026-11-15); each row that stood for it
goes to the Trash with its rows, and each mention's link becomes its label.
**Keep it where it is**, beside it when the node has places: the node stays
at its first place (the one the file writes it in full at) with its id,
rows, fields, task box, links, pin and History, its tags taken off and its
Library entry gone; each other place gets a copy made as Duplicate makes
one, keeping the node's record but its tags, with copies of the rows under
it (a row that lives elsewhere too is placed under the copy); a row that
stood for it takes its text. A node whose only places are rows that stand
for it goes to the Trash, its mentions made plain. Both ways each value
points at a plain block holding its name. An orphan goes without a dialog.
Undo restores the file byte for byte.

The Library's top level takes no structure: Enter, Backspace at a row's
start, Delete at the end of the row above, and Enter in a note all ring the
visual bell there, and a multi-line paste joins its lines into the row.

### 8.4 Cycles

A move into a block's own subtree is refused ("A block cannot move inside
itself."), following every clone path; a drop there is cancelled. Where a
cycle exists through clones, the outline tolerates it: a block already on
its own ancestor chain renders collapsed, breadcrumbs stop at fifteen
levels, and the file writes the heading once. Refusing an @-mention clone of
an ancestor is an open bug.

### 8.5 Versioning & the Detachment Flow (unscheduled)

Designed, and in no phase yet.

- **Versioning.** History is git, under the hood (decided 2026-10-05; H1
  shipped 2026-10-08, `docs/plans/history.md`). Aleph ships its own git and
  owns one bare repo per workspace in app data
  (`workspaces/<key>/history.git`), committing the org files' texts from
  memory, with no work tree: the folder gains no `.git`, git never reads or
  writes it, and the user never sees git. A version is a tree of the
  folder's files; a commit hashes the files changed since the one before and
  keeps every other entry (since EA12a), and a node's history reads the node
  from the files its versions changed. A version is committed at every
  open, when a row is left (at the save its edit waits for, since
  2026-10-18), 30 s after the last save, every 10 minutes of unbroken editing,
  around an edit made outside Aleph, and at quit and at a switch. Each
  names its writer, Aleph, an edit outside it or the phone's captures (M2),
  and the blocks and pages it
  changed; a block's versions are the commits that name it, kept with no
  cap. Leaving the recents keeps a workspace's history. The folder carries
  every version in `.aleph/history/`, a bundle a month
  (`2026-11.bundle`) holding the versions the months before it lack,
  written at quit, at a switch and every 30 minutes, each write building
  the current month's alone (EA12d); an open with no repo, on a new Mac or
  after a move, rebuilds it from the bundles, read in order (V2). **A node's
  history** (H2, 2026-10-08): "History" on a row's menu or the title's
  shows the node's page as it was at each version, read-only, under a bar
  (Older, Newer, every version by day, Restore, Close), each version named
  by what it changed and where it came from ("This node and 3 under it,
  outside Aleph"); links in it stay in
  the past. A version marks the rows it added or changed and shows the rows
  it removed, struck through. Restore stays inside the page: rows added
  since stay, rows removed since come back, and a node that also lives
  elsewhere comes back as a copy, leaving the node elsewhere as it is; it
  is one undo step. Reading the whole outline as of a date (time travel) is
  parked. Once a block is published, its public history starts
  there; the earlier history stays private to the author.
- **Detached embeds.** When a published block is permanently deleted, its
  content survives where others embed it, marked as detached. The author's
  identity is stripped. Each embedder chooses which version to keep.
  Restoring it from the trash notifies embedders and offers to re-link.
- **Notifications.** Needed for those prompts and notices; to be designed
  with this layer.

"Orphan" in the app now names a Library node nothing uses (§7.3), so this
flow speaks of detached embeds.

---
## 9. Network & User Model

### 9.1 Private Graph (Default)

The private graph is fully local: no account, no server, no network
connection. The renderer's content security policy allows no remote
connections, and links to the web open in the system browser. This is the
default experience and, for phases 1 and 2, the only one.

### 9.2 Publishing: the Gateway to the Network (phase 3)

Publishing is a deliberate act: the move from private thought to public
knowledge. The flow:

1. On first publish, the author sets up a handle and an instance (default
   `aleph.so`). No password and no account: the key pair is the identity,
   generated at that moment.
2. The author right-clicks a block and chooses Publish. Unpublish and Update
   sit beside it, and a published row carries a decoration.
3. The block is signed with the author's private key and pushed to the
   instance.
4. The instance verifies the signature and serves the block at
   `https://instance/@handle/block-uuid`, as a readable page and as JSON.
5. Other Aleph users embed it by mention, with the display address
   `@alice@aleph.so/block-uuid`.

Updates are manual pushes. Unpublishing removes the block from the instance;
the org files are unaffected.

### 9.3 Identity & Handle Resolution (phase 3)

Identity is a local ed25519 key pair, with no central provider.

- **Key pair**: generated on first publish, stored encrypted in the app's data
  directory, behind a passphrase or in the Keychain (decided in stage N1). The
  public key is the stable identity. Nobody who never publishes needs one.
- **Handle**: a human-readable alias, `@alice@her-aleph.com`. The domain only
  says where the name resolves; identity stays with the key.
- **Resolution**: `@alice@her-aleph.com` resolves by fetching
  `https://her-aleph.com/.well-known/aleph.json`, which returns
  `{ "names": { "alice": "<pubkey-hex>" } }`. Anyone who controls a domain can
  host a resolver.
- **Migration**: an author moves to another instance or handle by updating
  their resolver and publishing a key-migration event signed by the old key
  (phase 5).

**Block addresses** have three forms (§17.3): the display address
`@alice@her-aleph.com/block-uuid`, the HTTPS URL
`https://her-aleph.com/@alice/block-uuid`, and the canonical
`pubkey:block-uuid`, which is what Aleph stores.

**Content signing**: a published block is signed over
`{ id, content, type, parent_id, created_at, updated_at }`, with typed
property values in the same canonical JSON. Any client can verify authorship
without asking an authority, so a cached block stays verifiable when its
instance is offline. What `parent_id` means for a block with several
placements is settled in stage N2.

### 9.4 Public Blocks (phase 3)

- Read-only for anyone with the link.
- A visitor can copy a block into their own workspace (a deep, detached copy)
  or embed it as a live read-only mirror. An embedded remote block renders
  through the same row as any other, with a read-only, remote decoration, and
  shows a tombstone when its source is unreachable.
- Edit sharing and per-user grants are phase 4's question.

### 9.5 Cross-Workspace Addressing (phase 5)

`@alice@her-aleph.com/search-term` addresses public blocks across the
network, and a user's public workspace can be browsed as a profile.
Discovery, search across instances, caching and the protocol between
instances are phase 5's decide-first list.

### 9.6 Multiplayer (phase 4)

Real-time collaborative editing, on the Loro document your devices share
(EA13, §4.3). Before any
code, phase 4 decides what is shared (a subtree, a published block with
grants, a workspace), what the org files mean for a shared subtree, how
changes travel, how grants are signed, and what undo means with a second
author.

### 9.7 The Mobile Companion (phase 2)

A slim iPhone app, native SwiftUI, for reading the graph and capturing into
it.

- **It reads the whole graph, read-only**: Home, the Calendar and the
  Library, any node's outline, its links and mentions, tags, fields and
  notes. It reads them from a snapshot of the graph the desktop writes into
  the synced folder after each save, so it never parses the org files. An
  edit made outside Aleph reaches the phone once Aleph has opened it.
- **It captures into today's day node.** A capture lands under the day it was
  made. Sorting captures means moving rows off the day node, on the desktop.
- **It never writes the org files.** Each capture is a file of its own in the
  same synced folder, and the desktop files each one under its day as it
  arrives, making the day's node if needed, then deletes it. The org files
  keep one writer. Until a capture is filed, the phone shows it as pending
  under its day.
- **Search** starts as keyword search, over an index the phone builds from
  the snapshot. Built on 2026-11-20: a Search button at the foot of every
  screen opens a page whose field finds nodes by their text, other names
  and note with the desktop's rule (S5), names first, the calendar's
  years, months and days among them. Each result is a row with what
  matched marked: its text at most four lines from just before its match,
  its note at most two, and its tags and path under it, a long path
  keeping its end. The index is built from the snapshot at each read, and M6 builds it from the
  phone's store. The embedding model stays possible on iOS through ONNX.
- **Its outline is a second renderer**, the one documented exception to
  §3.11, kept small because it never edits.
- **iPhone only, through iCloud Drive**, installed by TestFlight in this
  phase.
- **The desktop half is built** (M2, 2026-10-20,
  `docs/plans/m2-snapshot-and-captures.md`). The snapshot is
  `.aleph/snapshot.json`, its shape in `packages/shared` the contract
  between the two apps: every live node with its title, its text as runs
  the desktop has already read, its rows as the desktop lists them, its
  tags, fields, note and task state, and every search node's results. It
  is written 10 s after the last save, at most a minute behind, and at
  quit, which waits up to 2 s for its searches. A capture is `captures/<id>.json`, a capture draft and its day:
  the desktop files it at the end of that day, keeping its id and time,
  and deletes the file once the org files hold it; it is a version of its
  own in History, by the phone, and no undo step on the Mac.
- **The phone half is built** (M1, M3, M4, 2026-10-21,
  `docs/plans/m3-read.md`, `docs/plans/m4-capture.md`), in
  `packages/mobile`. The app reads the folder picked in Files, re-reading
  the snapshot when a file presenter on `.aleph/` hears it change. Its
  root mirrors the desktop's sidebar (Today, Home, Calendar, Library,
  Tags, the pins) and it opens on Today. A node's page shows its title
  with its tags, its note and fields, its rows, which the bullet opens in
  place, a place's Made here (the notes made there, newest first, as on
  the Mac; since 2026-11-19), and the nodes that link to it; a tap on a
  row or a link opens its node. A capture is one row, its `#words` its tags, with a note and a
  task's box; it shows under its day, faded, until a snapshot holds it.
  Search (M5) is next. It is signed with a personal team today, installed
  from Xcode, until the Developer Program's team brings TestFlight.

The decisions behind it are in the roadmap, phase 2 (answered 2026-10-14).

---
## 10. Editor & Interaction Model

### 10.1 Editor Approach: Plain Contenteditable Per Block

Each row's text is a plain `<div contenteditable>`. There is no editor
framework (TipTap, Lexical, ProseMirror). The browser owns the text while you
type, and tree operations (split, merge, indent, move) are string and DOM
operations on that row, followed by service calls.

Four surfaces use something else, each for a reason:

- **A resting clone** is a pill widget: focusable, with the caret on either
  side of its text, its text read-only until a double-click (§7.4).
- **A note** is a `<textarea>` (§5.7).
- **A typed value cell** (a date, a checkbox) shows its control in place of
  the editor.
- **Calendar rows** are read-only labels.

**Writing.** The DOM holds the text as you type; nothing re-renders the row
per keystroke. A save goes to the index 300 ms after the last key, and at
once on blur and before any key that acts on the row (Enter, a join, Tab, a
move, a delete, a multi-line paste). Structural edits await their writes and
then refresh the lists they touched, in one frame. The org file follows
about a second after the last write (§3.2). The editor's content is seeded
once per element and never replaced by a re-render mid-edit; it is rewritten
only by an explicit path (a pill following its target's rename, undo and
redo, a tag's name committed on blur).

**Why.** Editor frameworks own a document model that competes with the
file's. Keeping the browser's own editing, one row at a time, keeps typing
immediate and the file the one truth.

Spellcheck is off by default, with a switch in Settings › Appearance that
reaches every content editor (2026-10-10); code is never checked.
Autocorrect and autocapitalisation stay off in rows, and the system's text
replacements apply either way.

### 10.2 Mentions

Typing `@` opens a menu that finds blocks by their text, their other names
or their tags; a pick inserts a pill, `[[id:uuid][label]]`, and "+ Create"
makes a new node filed in the Library. A row that is nothing but a mention becomes a clone on blur
(§7.2). Keys and search details are in §11.10. Mentions work in rows and value
cells; the hoisted title and notes don't take them yet.

### 10.3 Collapsing & Hoisting

There is no chevron. Collapse and hoist both live on the bullet:

- **One click** folds or unfolds a row that has something to hide (children,
  properties, a search node's setup, a definition's settings), at once
  (since 2026-10-05). Opening, the row grows once what it reveals has
  loaded, its open rows' children and properties included, so it never
  snaps taller at the end.
- **A double-click** hoists the row. Its first click folded or unfolded the
  row; the hoist puts that back, so the row is as it was when you return.
  With Cmd it opens the row in a new tab, with Shift in the side pane
  (§11, tabs and split view), and the page stays as it was (2026-10-14).
- **A press and drag** moves it (§11.9).

The bullet shows the state: its glyph alone for a row with nothing hidden,
the same glyph on a faint disc when collapsed with hidden content. Content
is children, fields, a search, a definition's settings. A tag's empty fields
count: the row shows them, so folded it draws the disc (#1521, 2026-12-10;
from 2026-10-13 a field counted once it held a value). An expanded parent
draws a vertical guide line down its children. The row being edited
lights its path: from each ancestor's bullet a thread in the accent runs down the guide and curves
into the next bullet on the way, as Logseq's bullet-threading plugin draws
it; a selection of rows shows none.

Keys: Cmd+↓ expands the focused row, and each press after opens one more
level of what lies under it, ringing once nothing under it is left to open
(2026-11-19); Cmd+↑ collapses it whole; Cmd+Opt+→ and
Cmd+Opt+← expand or collapse one level at a time across the view; a level
that would show more than 1,000 rows (children and field values) asks
first, in a toast, with Proceed (the same keys again) and Hoist into this
row (Cmd+.), any other key or press sending it away (2026-10-20,
`docs/plans/expansion-guard.md`). A search node, whose open fold shows its
query, and a row showing its Properties section are each a level to
Cmd+Opt+←, rows under them or none, so a page closes in as many presses as
its levels; a search node closes whole, its query panel keeping its own
state, and Cmd+Opt+→ opens rows alone (since 2026-11-13). Cmd+.
hoists and Cmd+Shift+. goes up a level. Collapse all, on the palette with
no keys of its own (Settings › Shortcuts can give it some), folds every row
of the page in front, a hoisted row's, a day's or the continuous
calendar's, mounted or not, so a row opened after shows its rows closed;
the continuous calendar's days stay open, and another page's rows keep
their state (2026-10-18). Collapse all but this branch, beside it on the
palette with no keys of its own either, does the same but for the caret's
branch: the rows over the caret's row stay open, its own rows stay as they
were, and the caret stays (#149, since 2026-12-09); with no caret in a row
it folds every row. Moving a collapsed row moves its
hidden children. Deleting one removes them too, with no prompt; undo brings
them back whole.

Collapse state is kept per placement, so each clone folds on its own, and
per view, in local storage. It never enters the org files. The main outline
starts with rows collapsed.

---

## 11. Outliner UI

### 11.1 Block Anatomy

One row, in order:

- **Gutter**: a 20 px column holding the bullet, which is also the drag
  handle.
- **Bullet**: a glyph that says what the block is: a dot; a diamond for a
  clone, a row of a node with two or more places, its rows and the fields that hold it (§7.4); a magnifier for a search node; a tag outline for a
  tag; for a field, its type's icon (Free, Number, Date, Boolean; a field whose
  values are Nodes draws Free's, 2026-11-24). Tags, fields and search nodes show no clone form.
  A faint disc behind the glyph when collapsed with hidden content; a hollow
  `◦` for a definition's settings rows. It takes the accent tint on a tagged
  row, and a second tint on a row copied from a template.
- **Checkbox**, on a task.
- **Text**: the editor, with pills inline.
- **After the text**: the task count ("2/5") and the tag chips, inline after
  its last word; then, at the row's right edge, trailing chips (a
  definition's type and multi flag, "Orphan", "Another tag has this name"), a sorted list's
  values and the reference count.
- **The note**, on its own line under the text.
- **Below the row**: a definition's settings rows, with its search or its
  Options under the Values row (§ Nodes, Fixed options), a search node's setup
  panel, a peek into a linked node, the block's Properties, the References
  opened from its count, then its children, indented 24 px.

### 11.2 Block States

| State | How it shows |
|---|---|
| Default | — |
| Hover | nothing on the row; what it reveals (the reference count, a chip's cross) switches instantly |
| Focused | the caret, drawn 2.5px wide on a Retina display and 2px on a 1× one, with rounded ends in the accent colour and as tall as the selection band, breathing as iA Writer's does (solid for half a second, a soft fade out, gone for a moment and a soft fade back, once a second; solid while you type or move), and the bullet one ink step up; no background. Every caret in the app is the same drawn one, in rows, titles, pills, notes and text fields |
| Selected | the accent at 12% behind the row |
| Collapsed | a faint disc behind the bullet |
| Hoisted | the block becomes the page's title, under its breadcrumbs |
| Clone | a diamond bullet; the text is a pill (§7.4) |
| Pill selected | a pill amid text fills with the accent toned down; a row resting as a pill draws a box around its text and tags, hugging a row shorter than its line, in its node's colour |
| Editing through a clone | "Editing in N places", for 2.5 s; N counts the fields that hold the node and leaves out the Library entry, so a node with one place besides it shows nothing |
| Task done | struck through and muted |
| Template copy | the second bullet tint |
| Orphan | an "Orphan" chip (§7.3) |
| Link to a trashed node | struck through, subdued, inert |
| Refused gesture | the row shakes (the visual bell); a brief tint under reduced motion |
| Row an edit adds | fades in while the rows below make room |
| Row an edit removes | its space closes and pushes the rows below up, while it fades; at once under reduced motion |
| Undone or redone | the rows the step touched take the accent wash and lose it over 600 ms |
| Being dragged | the source rows dim to 40%; with Option held, they keep their ink and the cursor is a copy |

### 11.3 Focus and Cursor Management

The caret goes where the gesture points:

| After | Focus and caret |
|---|---|
| Enter mid-text (split) | the new row, at its start |
| Enter at the start of a row | the new empty row above |
| Backspace merge | the row above, at the join (measured in visible text; a pill counts as its label) |
| Tab / Shift+Tab | the same row, same column |
| Cmd+Shift+↑ / ↓ | the same row, same offset |
| Deleting a row (any way) | the end of the row above; with a pill above, its right side; at the top of a hoisted view, the title |
| Shift+Enter | the new first child |
| A multi-line paste | the end of the last new row |
| A mention picked | after the pill |
| Typing beside a clone | after the typed character; keys typed meanwhile are held and replayed |
| `[] ` | the start of the text |
| Cmd+. / Cmd+Shift+. | the title / back on the row |
| Undo | where the caret stood when the step began (an undone Tab at the same offset, a split at the split, a paste where it went in); for typing, where the text changed; else the end of the row the step touched, if it is on screen |
| Redo | where the text changed, or the end of the row the step touched, if it is on screen |
| A row selection | nowhere: the caret leaves while rows are selected |

**↑ and ↓ keep the x position.** Inside a wrapped row they move a visual line
at a time, and leave only from its first or last line, landing on the next
row's nearest line at the same x. A run of presses keeps that x past short
rows. The hoisted title is the row above the first row; notes are skipped.

**Focus continuity.** Aleph remembers the last focused row. If focus falls
away by accident, it comes back: the same element, else the same placement,
else the same block, else the row above. With nothing focused, ↑ and ↓ and
Enter resume on the remembered row. It stays out of the way for 300 ms after
a click or Escape, while rows are selected, and while an overlay is open.
Escape in a row ends the edit.

Most focus lands a frame after the gesture; a merge lands at once. A page
of 200 top-level rows or more renders through a window (VZ1,
`docs/plans/virtualization.md`): the rows around the view are mounted,
the focused row's and the dragged rows' top-level entries stay mounted
whatever the scroll, and a focus asked for a row off the window scrolls
its entry in. The continuous calendar (§6.4) windows its days the same
way, each day one entry, and reads the days a few past the mounted ones
ahead, so a day mounts with its rows, fields and References.
A selection reaches the top-level rows the window leaves out: Select All,
Delete, Move to…, Copy and Cut, Duplicate and the task cycle act on every
selected row, mounted or not, and a selected row shows selected as the
view reaches it (2026-10-18, `docs/plans/select-all-windowed.md`). Rows
under an unmounted top-level row join once VZ3 windows every depth.
A selection's Delete goes as one call and one transaction
(`delete_renderings`), and its undo and redo bring back or take again the
rows it trashed in one call each (`restore_blocks`, `trash_blocks`): 1,200
rows reach the file in about three seconds, the save's wait included
(2026-11-15).
Since EA10 (2026-10-27, `docs/plans/ea10-long-lists-by-window.md`) a list
longer than 500 rows is read by window: the first 500, then the rows the
scroll reaches, its scrollbar the whole list's from the first frame, a
row not yet read standing at a row's height until it lands, in place. A
list a view sorts or groups keeps its order in the main process, each
write moving the rows it changed. Select All reads the rest of the list
first. A focus asked for a row no window holds reads the rows around it.
A long list opened inside a row shows its first 500 rows, then "Show 500
more", a stop for the arrows, until it is whole (until VZ3); a Tab under
a closed row with such a list lands at once, the row last, the list open
on its first rows, the press for the rows between, and its end.

### 11.4 Keyboard Model

Keys are shown as on the Mac. Elsewhere Ctrl takes Cmd's place. On the Mac,
Ctrl chords go to the text as Emacs keys (Ctrl+F, Ctrl+K, Ctrl+Y), and
Ctrl+click is a right-click.

#### Structural

| Key | Where | Does |
|---|---|---|
| Enter | mid-text | Split: the text after the caret moves to a new row, without its leading spaces (an Org heading can't start with one). The new row is the first child if the row shows children, else the next sibling. |
| Enter | end of text | A new empty row: first child if the row shows children, else next sibling. |
| Enter | start of a non-empty row | A new empty sibling above. |
| Enter | empty row | Outdent; each further Enter outdents again. At the view's top level, nothing. |
| Enter | task | The new row is a task; on an empty task, as on an empty row, with its box. |
| Shift+Enter | any row | A new first child; the row opens. Under a clone, the row becomes a local wrapper first. |
| Alt+Enter | row, pill, title | Open the note, caret at its end. |
| Backspace | start of a row with text | Merge into the text row above, in visible order. Refused, with a shake, when the row above is a pill or the title, or when this block has tags, properties, other renderings or references. |
| Backspace | empty row | Remove it (§8.2). With children, a note or other renderings, the row stays and the caret moves up. |
| Backspace | empty task | Take its box off; the row stays, and the next Backspace removes it. |
| Backspace | empty search node title | Back to a plain row; the results stay as its children. |
| Delete | end of text | Merge the next visible row into this one: its children follow, notes join. Same guards as Backspace. |
| Cmd+Backspace / Cmd+Delete | in text | Delete to the start / end of the line; at the row's edge, merge. |
| Cmd+Shift+Backspace / Delete | row or pill | Delete the row (§8.1). |
| Tab | row | Make it the last child of the sibling above, which opens. Under a clone, a wrapper first. The bell on a first sibling, on a value, on a listing row, on a definition, and on a tag's Fields or Template. |
| Shift+Tab | row | Move it to just after its parent. The bell at the view's top level, in a day, across the Library's top level, on a value's first row, on a value (in the Properties table too), on a listing row, and where the move is refused (out of a tag's Fields or Template, a definition out of Properties, a tag's Fields or Template off its tag). |
| Cmd+Shift+↑ / ↓ | row or pill | Move it among its siblings, or a value among its field's; the bell at either end, and on a listing row. |

#### Collapse, hoist, navigation

| Key or gesture | Does |
|---|---|
| Cmd+↓ / Cmd+↑ | Expand the focused row, then one more level under it at each press / collapse it (the first row when nothing is focused). |
| Cmd+Opt+→ / ← | Expand / collapse one level across the view. |
| Cmd+. / Cmd+Shift+. | Hoist the focused row / go up one level. |
| Cmd+[ / Cmd+] | Back / Forward. |
| Bullet: click, double-click, drag | Fold / hoist / move (§10.3). |
| Click a pill | Go to its target. |
| Cmd+click / Shift+click a pill | Open its node in a new tab / the side pane: a link in text, a row resting as a pill, a clone's or a value's pill. Cmd / Shift+double-click on a bullet does the same for its row. |
| Alt+click a link | Peek at the node in place, under the row; Escape closes. |
| Cmd+click a web address or a web link | Open it in the browser. |
| Right-click (Ctrl+click) | The row menu (§11.13). |
| Cmd+F | Global search (§13.5). |

#### Moving the caret

| Key | Does |
|---|---|
| ↑ / ↓ | By visual line; leave the row from its first or last line (§11.3). On the first row with nothing above, ↑ goes to the start; on the last row, ↓ goes to the end, then on to References. |
| Opt+↑ / Opt+↓ | By paragraph, a row being one: to the start of the row above, the end of the row below. |
| Cmd+← / Cmd+→ | Start or end of the line; on a pill, its left or right side. |
| Opt+← / Opt+→ | By word; a pill counts as one. |
| Escape | Close the open menu; otherwise end the edit. |

#### Selection

| Key or gesture | Does |
|---|---|
| Shift+↑ / ↓ | Extend the text selection. At the start or end of the text, the next press selects the row; after that each press grows or shrinks the selection by a row. On a pill, the row is selected at once. |
| Cmd+A | Select the row's text; each press after that widens the selection a step: the row's siblings, their parent, the parent's siblings, and so on up to every row of the page, References and the Properties table left out, rows a window leaves out included. In the continuous calendar the ladder stops at the day the caret is in. A selected row paints with its open children. An empty row starts at the siblings; with rows selected, the steps start from them and keep them; with nothing focused or selected, every row at once (in the continuous calendar, nothing). On a pill, the first press selects the pill. The Edit menu's Select All carries it, since the menu takes the key on macOS. |
| Shift+click | Select the range from the anchor, across levels. |
| Cmd+click | Add or remove a row. |
| Drag from empty space, or from a row's text into another row | A marquee; Cmd+drag adds one. A drag past the text's start or end, on its line, stays a text selection. |
| ↑ / ↓ / Enter | End the selection; the caret returns to the row it started from. |
| Escape, or a plain click | Clear the selection. |

#### On a selection

| Key | Does |
|---|---|
| Backspace / Delete | Delete every selected row, as one step (§8.1). |
| Tab / Shift+Tab | Indent or outdent each run of selected siblings. |
| Cmd+↑ / ↓ (with or without Shift) | Move the selected rows one slot. |
| Cmd+Enter | Cycle their checkboxes (§5.6). |
| Cmd+C / Cmd+X / Cmd+V | Copy, cut, or paste after the last selected row (§11.7). |
| Cmd+D | Duplicate the rows: each run's copies right after it. |

#### Typed triggers

| Typed | Does |
|---|---|
| `@` | The mention menu (§11.10). With text selected, links the selection. |
| `#` | The tag menu (§11.10). On a pill row, it tags the pill's target. |
| `/` where a word starts | The row's actions, the palette's Row and Text ones, filtered by what follows (K1). Enter takes the `/` and its text out and runs the pick; when nothing matches the menu shuts and the text stays. A `/` inside a word, a date, a URL, or a query holding a `/` (a path), is text. |
| `?`, alone on an empty row | Turns the row into a search node. |
| `[] `, `[ ] `, `TODO ` at the start | Makes the row a task. |

#### A resting clone pill

A clone pill has three stops: the caret on its left, the pill selected, the
caret on its right. ← and → step through them and then leave to the next
row; Cmd or Opt+←/→ jump to either side. From the right, Backspace selects
the pill and a second press removes the placement; Delete does the same from
the left. Enter on the selected pill edits the node's text; from either side
it makes an empty row there. A printable key makes a local wrapper holding
the pill, a space and the character. Tab, Shift+Tab, Cmd+Shift+↑/↓ and
Alt+Enter act as on a row. Shift+Enter and Cmd+Enter act as Enter today,
which is filed as a bug.

A field's name in a properties table is a read-only pill: it has one stop,
and typing does nothing. Its bullet takes the colour of the tag that brings
the field: the first tag the block got whose fields hold it, an inherited
field its own tag's. → and Tab move along the table row to the field's
value, the caret at the start of its first value, or on the + row of an
empty field, where typing starts one. ← at the start of any of its values
(from the left of a value's pill), or ← and Shift+Tab on the + row, goes
back to the name. Shift+Tab on a value rings, as Tab does.

A row holding only a link (a lone link that isn't yet a clone) behaves as
text with a pill in it: Backspace right after the pill, or Delete right
before it, selects it, with any text between deleted first, and a second
press deletes the row.

#### Undo

Cmd+Z undoes; Cmd+Shift+Z and Cmd+Y redo (§11.6).

Cmd+D duplicates the row right after it, the caret on the copy where it
stood (§11.7).

#### The command palette

Cmd+K opens the palette (K1, `docs/plans/command-palette.md`): the box
Cmd+F opens, listing actions by name, each with its key. Grouped while
nothing is typed (Row and Text for the row being edited, Go to, App,
Settings), best matches first once something is. The Row actions are the row's own menu and
its keys (Indent, Move up, New child row, Open the row, Expand…); Text is
the emphasis and code; Go to the sections, Today, Random node (a node of
the Library by chance, Cmd+Shift+L), Back, Forward and Search; App Settings,
the sidebar, Undo and Redo. Settings is every setting (since 2026-11-13,
`lib/settings-catalog.ts`, whose words Settings' rows read too): a switch or
a choice sets its value at once, one action per state it can take, its
current one left out ("Theme: Dark", "Turn spellcheck off", "Hide Recent
from the sidebar"); a value typed or slid opens Settings at its row, its
control focused ("Chrome hue…", "Nodes in Recent…", "Default tag for
clippings…", "Workspace name and emoji…"). They take no keys of their own.
An action with a key runs as the key does, on the row the palette opened
over, its caret and selection given back. Cmd+F stays the box for nodes.

#### Custom shortcuts

Settings › Shortcuts lists every action the palette can offer, by group,
with its keys (K2, `docs/plans/custom-shortcuts.md`). A press on the keys
records new ones: the next chord with Cmd, Ctrl or Option, or a key like
Tab or an arrow; Backspace leaves the action with none, Escape keeps what
it had. Keys another action had move, and a line says so. Reset puts an
action's default back, Reset all every one. The new keys run the action;
its old ones do nothing. The row menu holds no key of its own: an entry shows
the keys the catalog gives the action `row.<entry id>`, as the person has bound
them, so an action with keys shows them in the menu with nothing said there
(backlog #1665). Settings' own Cmd+, belongs to the app menu. The
keys live in app data, the person's wherever they work. A key named by a
symbol matches the character the layout types, with Option or not, so
Cmd+[ and Cmd+] work on a Portuguese layout (Cmd+Option+8 and 9).

Cmd+Home and Cmd+End (#151, since 2026-12-09) put the caret at the start
of the page's first row or the end of its last, the last row under an open
row too, from a row's text or with nothing focused; on a long page the
window brings the row in. In a row's text they were its start and end. The
palette lists them as First row and Last row, and Settings › Shortcuts
gives them other keys.

#### A key with nothing focused

A printable key typed with nothing focused, or with a sidebar or titlebar
button focused, starts a row at the page's end and lands in it: the first
keys are held for the row, so `#`, `@`, `?` and `/` act there as typed, and
the row takes the undo mark's wash (D44). Space scrolls, as before. A page
with no + row (a tag's, a search node's, the Library's, a year's or a
month's, a past version) offers nothing, and the key stays the page's
(TASKS.md, "Make Aleph readier for input", 2026-10-10).

#### Links from outside

`aleph://id/<uuid>` opens a node from Mail, a calendar event or a script,
as a link in a row would; "Copy link" on a row's menu writes one. It opens
and writes nothing. A link that launched the app opens its node once the
window is up (`packages/shared/src/url-scheme.ts`). This is the first part
of the API, the rest of which is parked (TASKS.md, "An API").

Pasted alone into a row, an address links the node it names, as a mention:
`[[id:…][name]]`, the node's name as its label, or the selected text over
a selection a link can take. Paste as Clones makes a clone of the node
where it places rows: the row itself when it's empty, a row before or
after it otherwise. Cmd+Z right after either leaves the address as text,
as a plain paste leaves it. An address no live node has stays text, and
so does one pasted into a note (2026-10-18, `useBlockEditor.ts`,
`pasteNodeAddress`).

### 11.5 Split and Merge Semantics

Split and merge are string operations on the row's text, with links intact:
a pill is atomic and never cut.

Every row gesture paints at its key (P4, `docs/plans/p4-instant-row-move.md`):
the window computes the edit from the lists it shows and lands it in the
key's own commit, before the main process answers, which applies the same
edit in one transaction and confirms it. An edit the main process refuses
travels back, with the bell. A gesture the window can't make from what it
holds (the plan's list: most gestures on configuration rows, rows a view
sorts, rows with tags or fields in a paste) lands as every structural edit did before: the
lists it touched fetched together and shown in one React commit. Either
way no frame shows a row in two places, in none, or its text twice
(`docs/plans/u3a-one-commit-edits.md`). The same holds for undo and redo.

**Split (Enter mid-text):**

1. The typing step closes and the pending save goes.
2. The text splits at the caret into head and tail. The row keeps all its
   text until the new row is on screen; in that frame it keeps the head and
   the new row shows the tail.
3. A new row takes the tail, without its leading spaces: the first child if
   the row shows children, else the next sibling. A task passes on an
   unticked box. Tags, properties and the note stay with the head.
4. Both writes are one undo step.
5. The caret goes to the start of the new row, in the key's commit. On the
   main process's way (above), text typed before it gets there goes into
   the new row too, and any other edit in that wait is dropped. The same
   for Enter at a row's start or end.

**Merge (Backspace at the start):**

1. The target is the text row directly above in visible order. A pill or the
   title above stops the merge.
2. The merge is refused when this block has tags, properties, other
   renderings or references. A refused merge shakes the row (the visual
   bell), as other refused keys do.
3. The join point is the length of the row above, in visible text.
4. The row above takes both texts, with no separator, and the caret goes to
   the join at once, before the writes. This row hides at once, keeping its
   height; the rows below close up once the writes are done.
5. This block's children move to the end of the row above's, which opens to
   show them, in the frame the rows close up; the two notes join with a
   blank line.
6. This block goes to the trash. An emptied wrapper folds back into a clone,
   the wrapper gone for good (§8.1).
7. One undo step.

Delete at the end of a row merges the next visible row into it, the mirror of
the above.

### 11.6 Undo / Redo

Undo is a command log over the data service (`src/services/history/`). The
undo layer wraps the data service and records a typed inverse for each
change; a change whose inverse needs the state before it is recorded where
it is made. A step may batch several commands. The log holds 500 steps, lives
in memory, and ends with the session or a workspace switch. A step that fails
to replay is skipped, and its batch still moves between the stacks.

**Typing is one step per visit to a row, ended where a Mac text field ends
one.** A step opens on focus and closes on blur, before undo or redo, when
another row's step opens, before any key that acts on the row, when the
caret moves by a click or an arrow key, when typing in turns to deleting
or back, and after a pause of two seconds, at the next keystroke (since
2026-10-05). A pause inside a composition, such as an accent typed with a
dead key, doesn't split it.

**How steps group:**

- Undo takes the key's step first, then the typing before it.
- A mention is part of the typing, and a node it created goes with it; the
  same for text turned into a link to a new node.
- A `#tag` picked leaves no `#query` behind in history.
- A blank row a step made and nobody used goes with that step.
- Tagging undoes the tag, the tag's block if it was new, and the Template
  rows it seeded.
- Renaming a tag is one step. A pick in a fixed-options cell is the step; the
  typing that filtered it isn't.
- Undoing a rename puts back exactly the labels it changed (mentions, values)
  and an other name it took, and touches no label the user wrote.
- A note keeps its own step per visit, and while focused it uses the
  textarea's native undo, as the tag field and pickers do.

The native undo of rows is off: Aleph takes Cmd+Z before the browser, and the
Edit menu has no Undo item.

An undo's text changes land in the frame its rows come back or go: the
replay holds the text it writes into editors until every list on screen has
been fetched again.

Covered by `e2e/undo-gestures.spec.ts` (49 gestures, each undone, redone and
undone again, then read back from the file after a reload) and
`e2e/undo-coverage.spec.ts`. Pinning, unpinning and a tag's colour are steps
since 2026-10-05, a rename's labels since 2026-10-06, and taking a field off a
block since 2026-10-08. The Graph's node places are no undo step (since
2026-11-12, at the author's word): Cmd+Z after a drag leaves the node where it
was let go, and Reset layout asks first (§12.5).

### 11.7 Clipboard and Paste

Rows travel as the org files would write them
(`docs/plans/rows-on-the-clipboard.md`).

**Copy and cut of rows.** With rows selected, Cmd+C copies the top-most
selected rows, each with its whole subtree, closed rows included. The
clipboard gets three flavours: Aleph's own (`application/x-aleph-rows`: the
rows as Org with their drawers, and where they came from), Org headings
without drawers as plain text (stars, `:tags:`, links as `[[id:…][label]]`;
Emacs reads it as Org), and an HTML list for rich apps. A row that shows as
a clone copies as its placement line; any other row in full. Inside a row
copied in full, a node that lives elsewhere too (a tagged node, which the
Library files, or a node placed twice) goes in as a placement line, so a
paste keeps it the same node. Cmd+X is a copy and then the selection's
delete, one step; it takes tree rows only.

**A paste of rows** (Aleph's own, Org headings, indented text, Markdown
lists and headings, `[ ]`/`[x]` boxes as checkboxes) reads as a load reads
the file, in one transaction and one undo step:

- **IDs** (rule 3): an `:ID:` the index holds, live or trashed, makes a copy
  with a fresh ID and new times; one it doesn't hold is kept. A cut's rows,
  pasted in the same session, come back with their IDs, tags, fields and
  backlinks; a second paste of the same cut makes copies.
- **Placement lines** place the live node they name; a node already under
  that parent rings the bell for the row. A node the workspace lacks becomes
  a row holding its label, and so does a link to one in text.
- **A copy carries** text, note, tags, field values (a free-text value gets a
  value block of its own, and so does a value typed on the row, with its
  rows, so the two rows' values are edited apart; a node placed anywhere,
  and a value of a field whose values are nodes, stay the one node), its
  kind (a code block, a search node with its
  query), its task state, and template marks that come with their tag. It
  leaves behind other names, graph positions and pins. Links between copied
  rows keep pointing at the originals.
- **Where it lands**: with the caret in a row, as whole rows, the row's text
  untouched: after it, before it from its start, in its place when it is
  empty. With rows selected, after the last of them, and the pasted rows
  become the selection. With nothing focused, at the end of the page. Rows
  pasted onto a tag go into its Template; the Library's top level, Calendar,
  a year or a month, Properties and a tag's Fields refuse them with the bell.
- **After**: rows come in open or closed as they were where they were
  copied; text from outside arrives open. The caret goes to the end of the
  last top-level row made.

**Paste as Clones** (Shift+Cmd+V, the Edit menu's item in place of Paste and
Match Style) places the copied rows themselves, as references.

**Duplicate** (Cmd+D, and the row menu's Duplicate) copies the row, or each
run of selected siblings, right after itself, by the rules of a paste; a
clone row duplicates as a copy.

**Text without depth** keeps the older rules:

- **One line** goes in at the caret, replacing any selection.
- **Several lines**: the row keeps its text before the caret plus the first
  line; the other lines become new siblings after it, and the text after the
  caret ends the last one. The caret ends at the end of the last new row.
  One undo step.
- **Where lines can't be rows**, they join with spaces: a top-level Library
  row, the hoisted title, a value cell, a note.
- **Links**: `[[id:…][…]]` text pasted in is saved as typed, so it is a real
  link in the file, and a copy of text holding a pill or a chip keeps its
  links (A3). A web address pasted alone is a web link to itself, its
  label the text as pasted and edited in place as any label (2026-10-16):
  `[[https://…]]` in the file, Org's link with no description, or
  `[[https://example.org][example.org]]` for an address with no scheme;
  one holding a bracket stays text. A web address pasted over a
  selection links it (§5.2).

Not built: reading `text/html` from other apps (Notion's or Docs' lists),
Logseq's `key:: value` properties, and `#word` as a tag in plain text.

### 11.8 Multi-Block Selection Model

Selecting rows and editing text are separate modes: while rows are selected
there is no caret, and the caret coming back into a row ends the selection.

**By keyboard**, Shift+↑/↓ runs out of text and on into rows (§11.4). **By
mouse**, a drag from empty space, or from a row's text into another row,
draws a marquee after 4 px, scrolling at the view's edges; a drag that runs
past the text's start or end on its own line, the row's or the title's,
stays a text selection (2026-10-28); Cmd+click toggles a row; Shift+click
takes the range from the anchor; Cmd+drag adds a marquee. A Cmd or Shift
click on a link, a tag, a bullet or a button keeps that element's own
meaning. Escape or a plain click clears, and a hoist or a section switch
clears too. A field's name in a block's properties table is never part of a
selection: its row is the definition's place in Properties, so a selection
over a table takes its values only.

**Acting on a selection**, each as one undo step:

- **Delete**: a value row loses its value; a top-level Library row dissolves
  (with one dialog for all); any other row follows §8.1.
- **Tab / Shift+Tab**: each run of selected siblings goes under the nearest
  unselected sibling above, or out past its parent. Every list touched
  repaints in one frame.
- **Move**: Cmd(+Shift)+↑/↓ moves the rows one slot.
- **Checkboxes**: Cmd+Enter (§5.6).
- **The row menu**: "Move N blocks to…" (a picker offering Today, Notebook and
  recent blocks. It leaves out the rows themselves, their descendants, anchors other
  than the Notebook, the Library or search nodes; the rows go to the end), "Add tag
  to N blocks" (opening rows that miss a required field), "Delete N blocks".
- **Copy, cut and paste** (§11.7): Cmd+C, Cmd+X, and Cmd+V after the last
  selected row.
- **Duplicate**: Cmd+D, or "Duplicate N blocks" in the row menu.
- **Repeat**: Cmd+Shift+Y does the last tag added or taken off, Move to…, Bring back on… or
  property set from the rows' toolbar again on the selection (or on the caret's row), as one undo
  step; a repeat that changes nothing rings the bell.
- **Dragging** a selected row's bullet drags them all.
- **The rows' toolbar** (backlog #112, part 1 built 2026-12-09, parts 2 and
  3 on 2026-12-12, `docs/plans/rows-toolbar.md`): over two or more selected
  rows, however they were selected, on the floating toolbar's surface above
  the first one shown: Move to… (the menu's picker, in the toolbar's place),
  Add tag (the tag on every selected row that lacks it), Remove tag (every
  tag a selected row carries, with how many carry it), Set property (every
  property a selected row has, with the value they hold or "Mixed", then
  the value, set on each row that has the property; a toast counts the rows
  when some lack it), Duplicate, Indent, Outdent, Tick done while a
  selected row is an open task (every open task ticked, the rest left as
  they were), and Delete, each one write and one undo step. It stays away
  while a sweep or a drag runs, and its buttons never take the focus.

### 11.9 Drag and Drop

A row drags by its bullet, after 4 px; a press without a move is a click.

- **The drop line** is 2 px, its depth following the pointer, 20 px a level.
  Resting 200 ms on the middle of a collapsed row with children switches to
  a highlight: drop inside, as the last child. Hovering 500 ms over a
  collapsed row opens it.
- **Several rows**: dragging a selected row drags the selection; the ghost
  shows the first row's text and a count.
- **While dragging**, the source rows dim, the view scrolls at its edges, and
  Escape cancels.
- **Refused drops**: into the dragged subtree, a cycle through clones, and
  into or out of the Library's top level (reordering inside it is fine).
- **After a drop**, the new parent opens and the first row takes focus.
  Dropping on an empty view puts the rows at the end of the hoisted block,
  the line on its add row. The drop and the typing before it are two undo
  steps, the drop undone first.
- **Where a drop lands**: beside the page's own rows. A row shown away from
  its place (a References entry, a search result, a value) and the rows
  under it take no drop (2026-10-14).
- **Across panes** (W3): a row dragged from the side pane into the page, or
  back, drops as within one; it appears in place, with no flight from the
  other pane.
- **Option held at the drop** (backlog #142, 2026-12-09) places the node
  again where it drops, as the Finder copies, and the row stays where it
  was: one node in two places, each the node's own, `[[id:…]]` (the Library
  files it, §7.2). While Option is held the cursor is a copy and the source
  rows keep their ink, at once, with no motion. A node the list holds
  already, or a list that refuses it there, takes no clone; dropped under a
  clone, the rows go under the wrapper it becomes, as a move's do. One undo
  step; it never goes at the key, as Paste as Clones doesn't.

Not draggable: value rows, rows on listing surfaces (References entries,
Properties keys, search-clause targets), and anything in the sidebar. Search
clauses reorder by their own grip, live; graph nodes drag to a new position.
Rows make room under the pointer only in U3's live drag (phase 1).

### 11.10 The @ and # Menus

**The @ menu** opens when the text before the caret has an `@`. Its query is
the text after that `@`.

- **Search**: by the search rule (§13.5, S5): every word typed starts a
  word of a block's text as it shows (a link by its label) or of one of its
  other names, in any order, accents and case aside, a plural, a singular
  or a spelling from before or after the 1990 agreement finding its other
  form (2026-10-27: as one phrase, "pedido da marta" missed a row whose
  "Marta Miranda" is a link), or a word of a tag's name; no note. The block
  named what was typed first, then those whose text starts with it, then
  newest edit first, 20 results, clones folded into their node, the trashed left
  out, and so are the calendar's years, months and days and the Date and
  Number fields' values (2026-10-14 and 15: a weekday or a digit matched
  them). It waits 150 ms after a key. Each result shows its title, tags
  and a breadcrumb to where it lives, never through the Library or Pinned
  (§11.12). A field's value with no place of its own lives in its field:
  its breadcrumb names the node and the field that hold it ("Ximena ›
  idade"), in the node picker and Cmd+F too (2026-10-15). An empty query lists the nodes edited last, as Move to… opens (2026-11-24): up to 12, read at the `@` and shown when the read answers, without the row typed in and the row whose field it is; Create stays highlighted, so Enter makes a new node as before, and ↓ reaches the list; a character after the `@` searches, and the list read for an empty query is never offered for a typed one. The list counts a field's value with no place of its own as a place, so it shows with the breadcrumb above and in Connect…'s list.
- **The list** starts with "+ Create "<query>"" ("+ Create new block" when
  nothing is typed, named "Untitled"), then the results, or "No nodes match.". A
  node an other name matched lists its own row, then a row per such name,
  the main name beside it in faint ink; that row's pick is labelled with the
  name. A node whose own name matches too lists its own row alone. With
  room left, the rows what was typed may have meant follow under "Close to
  what you typed" (S5, your answer of 2026-10-27): a typed word that starts
  no word finds the words one edit from it ("@lusomra" lists Lusomar), and
  a typed word every row holds also finds the words holding it inside. While
  only those show, Create stays highlighted, so "@Sofie" and Enter create
  Sofie though Marta is one edit away; ↓ reaches them.
- **A date in words**: a query that is a date and nothing else, in English
  or Portuguese ("next friday", "tomorrow", "amanhã", "próxima sexta", "25
  dez"), puts that day first, labelled as a date mention is; picking it
  links the day, made if it doesn't exist (`docs/plans/datetime.md`, DT2).
  It is the one way a day reaches the menu.
- **Keys**: ↑/↓ move, ↑ from the first result reaches Create; Enter picks,
  or creates when nothing is highlighted; Cmd+Enter always creates; Escape
  closes.
- **A pick** inserts `[[id:uuid][label]]` as a pill, labelled with the
  block's title ("Friday, 8 May" for a day). One undo takes the pill and any
  node it created.
- **With text selected**, `@` opens a picker with a "Search" field, filtered
  by the selection, and "+ Create "<label>""; the selection becomes the
  pill's fixed label.
- `#` typed right after a lone mention tags the mentioned node.

Not built: weighting tagged nodes, and `@alice@` search across workspaces
(phase 5). A typo's neighbours came with S5 (2026-10-27).

**The # menu** opens on the last `#` before the caret, after any `@`.

- **Search**: the tags under Tags and any tag in use, by the search rule's
  match alone (S5): every typed word starts a word of the name, accents and
  case aside, a `_` read as a space; named exactly and named from what was
  typed first, then alphabetical. No typo's neighbours: Enter applies the
  first. A bare `#` lists every tag.
- **The list**: "+ Create #name" first when the name is new, then "#name"
  items shown with spaces, or "No tags yet. Type a name to create one.".
- **Keys**: the first match is highlighted, or Create when there is none;
  Enter applies it; Escape closes. With nothing typed after a `#` inside a
  word ("C#"), nothing is highlighted until ↓, and Enter is the row's; after
  a `#` that starts a word, Enter applies the first tag (your answer,
  2026-11-22). If the results are behind what was typed,
  Enter searches what was typed and takes its first match, or creates it,
  and keys typed right after wait for the tag.
- **The effect**: the `#query` leaves the text and a chip appears; a new tag
  makes its block under Tags and seeds its Template rows; a required field
  left empty opens the row's Properties with the caret in it; on a row that
  is only a link, the tag goes to the target. One undo step.

The same menu serves the hoisted title and the "Add tag" field ("tag
name…", "tag N blocks…").

### 11.11 Clones and Links on Screen

How a clone looks and edits is §7.4. Two gestures reach a linked node
without leaving the page:

- **A click** on a link hoists to its target.
- **Alt+click** opens a peek: the linked node's row, children and
  properties, editable in place under the row, with a close button and an
  add-child row. Escape or a second Alt+click closes it, and Alt+click on
  another link swaps it. It works inside References too. It opens one
  level: the node's own rows, each closed, as rows on a page start, and
  its Relations and References groups closed, a click opening each; it
  remembers what you open in it apart from the page (2026-11-19: a peek
  that opened every row under Aleph hung the app for 46 s).

An inline link is accent text on a hairline underline that fills in on
hover. A link to a tagged node takes the tag's colour instead, the blend for
several, as the node's bullet does, and follows its tags as they change.

### 11.12 Hoisting & Breadcrumbs

A hoisted page shows, in order: the breadcrumbs, the title, the block's
other names ("Also marta · Sofi", at the caption size, hidden when there are
none; a click opens the names editor, §7.4), the block's Properties (or a
search node's setup), its children, and References.

**Ways in**: a double-click on the bullet, Cmd+. on the focused row, a click
on a pill, a References entry, a global search result, a tag chip (its page),
a pinned item. Anchors don't hoist. **Ways out**: Cmd+Shift+. up a level, a
breadcrumb, Back.

**The breadcrumbs are the way you came** through the outline, its path
(`docs/plans/library-out-of-paths.md`, since 2026-10-06). A hoist from a row
continues the page's path with the row's; Cmd+. reads it from the rows
around the focused one. A References entry's crumb, or a hoist under the
entry, takes the path the entry showed. A gesture with no "from" in the
outline is a jump: a pill or link, a value's bullet, Cmd+F, the graph, a
pin, Recent, a node picked in a search clause, a row in a link's Alt+click
peek, Cmd+. with no row, the side pane. A jump opens a node the Library
holds with no breadcrumbs, whatever its other places: Command Center, a
#projecto made under a row of a day's task, opens from a meeting's projecto
with no path (since 2026-10-29). A node outside the Library with one place
outside it and the pins opens through that place, with it as the path, as
Tarefas does under Home, and a path stops at the nearest node the Library
holds, so a row of Kickoff, filed in the Library with a link line under its
day, opens under Kickoff alone (since 2026-10-10, revised 2026-10-29,
`jumpPlace`). A node with no such place, or several, opens with no
breadcrumbs. Two frames stay on a jump: a year, month or day keeps Calendar ›
year › month, and a tag's or a property's page keeps Tags or Properties. After the title's Move to…, the path runs to where the block
went.

The path names the Library only for a page you walked to from the Library
page, where "Library" is its first crumb and the way back to the list. No
other path above a page names it: a jump has none, and one you saw in
References starts past it. A path beside a node, in a list, names the
Library before a page the Library holds alone, as its icon (since
2026-11-16; below). Pinned and Root are never shown. The hoisted
block is the title and has no crumb. Crumbs are cut at 30 characters, with
the full label in a tooltip only when cut. A path stays on one line, above a
page and in References alike: when it doesn't fit, the crumbs after the first
fold into a `…`, as many of the last as fit stay, and a click on the `…`
lists the folded ones; a pick opens the place. Days read "Friday, 1 May", a
day of another year with its year, "Thursday, 27 December 2012", as it reads
wherever a day is named (since 2026-10-29), but under its year's crumb; tags
read with spaces. A path that starts at the Notebook, the Calendar, the Library, Tags
or Properties starts with the section's icon, its name in the tooltip (ST1, since
2026-10-09), above a page and in References alike. At a section's root, and
on a jump, there is no bar and it takes no space.

**The sticky trail** (ST1, 2026-10-09, `docs/plans/sticky-trail.md`): once
the page scrolls, the path holds at the top of the view, under the
titlebar's buttons, and the frosted band grows by its line. It grows as you
read: the title joins it once it scrolls out, then each row of the page's
outline whose own line has gone under it while its children are still in
view, outermost first; scrolling back, they leave in turn. A page with no
path shows the trail only once its title has gone. The title's crumb
scrolls back to the top, and a row's to that row; the path's crumbs open
their places as before. Rows in References and the fields don't join.

Unhoisting returns along the path, and the title flies back into its row (a FLIP on a spring that looks
settled at 220 ms, both ways; under reduced motion it appears). The text
leaves from the words it was and grows or shrinks to its new size on the way,
above the rows it crosses. On a page with no path, Cmd+Shift+. goes Back.

Behind a jump with no path, the node opens through its home path, so the
title's row menu acts on its home placement as before, and References lists
every place, the one the page sits on included. A jump into a node the
Library files marks no section in the sidebar.

**The title is a row** for ↑/↓, with the row's menu, Alt+Enter for its note,
Cmd+Enter and `[] ` for a checkbox, and the # menu. Enter does nothing there
and a paste stays on one line. It is its own renderer today (audit R12).

**Back and Forward** (Cmd+[ and Cmd+], and the titlebar's buttons) step
through the views visited this session: sections, graph focus, hoisted
blocks. A new visit clears Forward. Each step back or forward
returns the page to where it was scrolled (since 2026-10-05). Clicking a
section in the sidebar returns to the last view you walked to there; a
jump is no visit.

**The Calendar** titles its levels (§6.4). A day adds Previous day, Today,
Next day and the date picker.

### 11.13 The Row Menu

Right-click on a row (Ctrl+click on the Mac), with the entries its role
allows: Edit label · Add tag / Add tag to N blocks · Add note / Edit note ·
Other names… · Add checkbox / Remove checkbox · Move to… / Move N blocks to… · Bring back on… · View… · Pin to
sidebar / Unpin from sidebar · Turn into search node / Turn into plain
block · Show in graph · Duplicate /
Duplicate N blocks · Put under a new row / Put N blocks under a new row ·
Unwrap · Delete block
/ Delete N blocks / Remove from search. The browser's own context menu
never appears.

It draws in two columns (backlog #1625, 2026-12-16,
`docs/plans/row-menu-columns.md`): what changes the block on the left (what
it holds, what it is, where it sits), where to see it on the right (View…,
the Open entries, Pin, Show in graph, Connect…, History, Copy link), each
entry always in its column. A pill's or a web link's own entries lead
across both columns, and the surface's own entries and Delete close across
both. A menu with entries on one side only, and any menu in a window under
560 px wide, is one column. The palette and `/` list the entries in the
same order as before.

**Bring back on…** (backlog #128, 2026-12-09) opens the date picker on
today, the days before it closed. The day picked gets the row as its last
row, its page made if it has none, and the row stays where it was: one node
in two places, so a tick on the day is the row's tick everywhere, and the
Library files it as any node with two places (§7.2). The day's line is the
node's own link, `[[id:…]]`, which Emacs follows. A day the row is on
already takes nothing. One undo step takes it off the day and leaves the
day. Offered on one row with a place of its own, not on a selection, a
value, a day or an anchor.

**Put under a new row** (backlog #143, 2026-12-09) makes an empty row where
the row stands, or the first of a selection's rows, and puts the row, or
every top-most selected row, under it in their order, the new row open and
holding the caret. A selection's rows must share one list; rows of several
lists ring. **Unwrap** (backlog #150) lifts a row's own rows into its place,
in their order, and deletes the row, as its Delete would (an empty one for
good, any other to the Trash). It is offered on a row with rows of its own
that stands in one place and carries no tag: a clone's rows are every
place's, and a tag's Template rows are the tag's. Each is one undo step,
offered where Duplicate is (a row of the tree, not a tag, a field, a day or
the Library's top), and neither is in the window's rules at the key: both go
the main process's way. A page's title offers Unwrap on the row it stands for,
on the same terms (backlog #1550): the node is gone, and the page goes to its
parent, where its rows now stand, as after Delete. It offers no Put under a
new row, which a page has no use for (backlog #1577, 2026-12-12).

On a pill, the menu opens with Edit label and, after it, "Set as <field>"
for each of the row's fields that accept the pill's node (FD1, 2026-10-09,
`docs/plans/fields.md`): a field whose values are Nodes, whose search
finds the node or that has none; a field with fixed options, one of them the node. A field
already holding the node isn't offered. Picking one sets the value (a
single-valued field's value is replaced), one undo step; the pill stays in
the text. Aleph guesses nothing: the menu only lists.

### 11.14 References

A node's References sit at the bottom of its hoisted page, hidden when there
are none, under the heading "References". The count on any row (the number
of other references) opens the same section inline under that row.

Groups, each a disclosure with a count, in order:

1. **Tagged with this**, on a tag: the blocks carrying it or a tag that
   extends it, newest edit first, every one of them, its count the whole
   count.
2. **Mentioned in**: blocks whose text links to the node, newest edit first.
3. **Cloned in**: each other place, drawn as its parent's row, under a
   breadcrumb to the grandparent. It leaves out the place you came from, the
   Library, Favorites, trashed parents, and a field's places in tags'
   `Fields`, which Used by tags lists (2026-11-24).
4. **Appears as <property>**, one group per field: the blocks whose value is
   the node, or holds a pill of it. A field with an inverse name has its
   holders listed under the node's Properties (§5.5's inverse relations);
   they leave this list.
5. **Used by tags**, on a definition: the tags whose `Fields` bind it.
   **Extended by**, on a tag: the tags that extend it.
6. **Unlinked mentions**, collapsed by default: the node's text or one of
   its other names, its words whole and in order, in the text of blocks that
   don't link to it yet, as they show (a link read as its label; the one
   full-text index, S5), each with "Link this", which links the first name the row holds
   (the longer where two start at one place) with its words as written.
   A tag and a definition have none: their names are schema.

Each entry is a clickable breadcrumb above the full row, editable. The
breadcrumb says where the entry lives: a node filed in the Library reads its
place outside it, and a path in a list never names Pinned (§11.12). It names
the Library only before a page the Library holds alone, as the Library's
icon, so a row under a tagged page reads "Library › José" (your word of
2026-11-16); a node the Library holds itself shows no path, but in the
Trash. Entries start collapsed, can't be dragged or indented, and don't show as pills. A
double-click on an entry's bullet hoists along its path. Under a row each
group shows 20 entries at a time (Tagged with this 200), with "Show
more…" under it: nothing windows a list there, so each entry mounts as a
row (a named section showed 500 until 2026-11-19, 340 ms to open Phase 1's
row). At a page's foot a longer group scrolls through
every entry, read by window as the view reaches it (EA10, 2026-10-27).

The search criterion "references" (§6.7) matches the same links, clones and
values from the other side. Under References sits Related (§11.17).

### 11.15 Trails and the activity log

- **Trails** (TQ, Phase 1, `docs/plans/trail-queries.md`). A trail starts
  from a question, "connect X to Y": the paths through the graph between
  two nodes, ranked, a few that differ, each hop saying why it exists.
  Built (TQ1, 2026-10-19): **Connect…**, on a row's menu, the title's and
  the palette, takes the block as X and opens the block picker for Y. It
  offers only the blocks a question from X reaches by what you wrote within
  six hops (2026-10-20), never structure (an anchor, a year, month or day,
  a tag node, a container), never X, and never what X holds one place down,
  a path to which is the single step "holds" (2026-11-18); with nothing typed, those edited
  last, and when X reaches nothing it says "Nothing connects to it within 6
  hops.". Connect… opens in a tab of the side pane (TQ5, 2026-10-20; The side
  pane's tabs, below), on a line asking the question, "X → Y", its second end a field
  that opens the picker again. Under it, up to five paths of at most six
  hops, cheapest first, each a group that folds ("3 stops"), each path the
  rows Keep writes: a row per stop reading the hop into it, an arrow and
  the stop's link ("participantes → Duarte Vaz", the first "from"), drawn
  read-only, as rows, from blocks not written yet. A link opens its node in
  the main view and the pane stays. With none, the pane says nothing joins
  them within six hops. The hops are a field's
  value (its name one way, its inverse name or "is the … of" the other), a
  link in a row's text ("mentions", "mentioned in"), a row and the block it
  sits under ("under", "holds") and a node's other places ("also under",
  "also holds"). What says only what kind of thing two blocks are joins
  nothing (2026-10-20): a tag they share, a value of a field with fixed
  values. An anchor, a year, month or day, a tag node or a container is
  never a stop in the middle; a stop in the middle costs more the more it
  connects, and passes no path along a relation it has with more than 20
  blocks (a company most people work at, a list of 67 rows), though X may
  start along any of its own. A hop between two pages you went
  from one to the other lately costs a little less. Meaning hops (TQ2,
  2026-10-20) join a block near X to one near Y, the 300 nearest each end
  through what you wrote, when their rank vectors (§11.17's, a block's own
  and its rows') reach 0.88 and nothing ties them yet (a hop between them,
  a parent in common, one above the other); each is among the other's three
  best on its side. A meaning hop reads "close in meaning" with its score in
  its row's text, and costs more the further apart the two
  are; a group's label counts them ("3 stops · 1 by meaning"). When nothing
  you wrote joins X and Y within six hops, the page says so ("No explicit
  path joins them. The closest by meaning:") and shows the best path by
  meaning alone. The picker offers no such pair, so that page shows only
  on a kept trail's Answer again, once what joined its ends is gone. While
  the index builds, a line says meaning hops may be
  missing. With no semantic index the answer has explicit paths only. The
  answer is read when the page opens, and again after a dismissal.
  Built (TQ3, 2026-10-20): **Keep**, at the right of each result's line,
  keeps the path as a trail, a node last on today's day titled "X → Y":
  `:KIND: trail`, the question in its drawer (`:FROM:` and `:TO:`, each a
  link whose label follows a rename as a mention's does), and each stop a
  row reading the hop into it, an arrow and the stop's link ("from →
  Carolina Pires", "Reuniões → Kickoff Aurora", a meaning hop with its
  score), the rows the answer showed, so only the button changes. The pane
  stays: the result's button reads Kept, which opens the trail in the main
  view, and a toast says "Kept as a trail on today’s page"; a result whose stops a kept
  trail holds reads Kept whenever it shows. **Dismiss**, beside
  Keep (2026-10-20: the two act on the whole path, so each result's line
  offers them together, once), asks again without that path and its
  near-copies, for as long as the page is open: the other results stay as
  they were, and the next way takes its place; with every way dismissed,
  the page says no other path joins them. A kept path offers Kept alone.
  Paths the same way as a result (2026-11-14), their new stops standing
  where its stops stand with the same tags and the same kinds of link to
  the same neighbours, fold under its rows: "and 3 more like it", closed
  at first, opens them, each a result of its own, in by an outline level.
  A trail's page is a row's
  page, and under its rows **Answer again**, folded until opened, asks the
  question live, its paths drawn as the pane draws them: the kept path's line reads "· kept", and another's Keep
  replaces the trail's rows with that path in one undo step, each row
  taken as Delete takes it; its Dismiss works as the answer page's. A kept trail and its own rows are no way of
  their own: an answer never passes through them, nor through the rows of
  anything in the Trash (2026-10-20). Kind finds trails
  (§6.7). Built (TQ4, 2026-10-20): Connect…'s picker searches the blocks
  it offers as Cmd+F searches the workspace (§13.5), the blocks named from
  what is typed first, then the text search and meaning as one list, so a
  phrase finds the block it means though no heading reads it; with none
  among them, "No connected nodes match." Parked: the blocks between X and Y that
  nothing links yet (`docs/plans/trail-queries.md`, TQ4).
- **The activity log.** Aleph records where you go and what you do there,
  in `activity.db` beside the index: a file of its own, which no rebuild
  touches, and never the workspace file. Each view with the gesture that
  opened it (a hoist, a link, Cmd+F, Back, a section…), each peek, the row
  holding the caret as a span, each write as the IPC call it was (the
  channel, its block, what it made, the page on screen; a repeat folds into
  one event, an undo's writes are marked), the window's focus, idle
  stretches of 10 s or more, lock and sleep, and the workspace opening and
  closing. Events older than 14 days go when the workspace opens. The
  sidebar's Recent reads it (§13.3). Settings › Storage › Record activity
  turns it off (on by default; an app preference).

### 11.16 Sort, Filter and Group

V1, 2026-10-09 (`docs/plans/views.md`). How the list under a block shows:
a view, set on a parent or a search node and kept in the file on it
(`:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`, `:LAYOUT:`, §15). The file keeps your order.

- **View…**, on the row menu, the page title's and the palette, and on a
  button at the title's top right (shown while the pointer is over the
  title, with a dot while a view is on), opens its options: on a page's
  title (its button, the chip above its list, its menu, and the palette's
  View… while the title holds the caret) in line under the title, above its
  Properties, where they stay open while you work in the rows and the
  button again, Esc or leaving the page closes them; from a row's menu or
  chip, in a panel under the row. Sort (your order, text, date created, date edited,
  or a field; ascending or descending), Group (none, or a field) and
  Completed (show, hide), Show (the fields each row shows at its end, each
  a chip with its ×, more added from a select) and, on a search node,
  Paths (a switch), and Clear, which takes the whole view off at once. Each change saves at once, one undo step. The view applies
  wherever the list shows, and to a search node's results.
  The fields offered are those that apply to the list's rows (their tags
  bind them, inherited ones included, or a row holds a value in one), and
  the one set, by name even once it is in the trash. The panel follows
  the view while it is open, an undo included.
- **Sorting** compares text as it reads, numbers by value; a field by its
  first value: an option by its place among the field's options, a number
  as one, a date by its day. Rows with no value come last either way; ties
  keep your order.
- **Grouping** by a field's first value, in the value's order, the rows
  with none last under "No <field>". A value that is a node (an option,
  a mentioned node) heads its group as the node's row in a header's
  dress: the caption size, semibold, its bullet hidden, its menu kept; a
  click hoists the node along the list's path, so the trail reads where
  you came from. Any other value, a value block of the row's own
  included, heads it as a plain label, and equal values share one group.
- **Hide completed** leaves done tasks out of the list.
- **Filter** (since 2026-11-16, `docs/plans/view-filter.md`) keeps the rows
  under the list that a search node's criteria match, each under its
  parents up to the list, edited with the search node's own criteria
  editor. The list's line says "Filtered: 3 of 12". A row you type in that
  stops matching stays until you leave it, and so does a row new to the
  list. Kept in the drawer as `:FILTER_QUERY:`. A search node lists by its query
  and has no filter. The Library's filter picks its own nodes alone, works
  with its Orphans, and keeps its query in the workspace's settings (§6.3,
  since 2026-11-25). The phone shows
  the list as filtered, with its line under the page's title or the open
  row (since 2026-11-19): the Mac runs each list's filter beside its search
  nodes' queries, and the snapshot carries the rows it shows under each
  node.
- **Show.** The field the list sorts by shows on each row by itself, muted
  at the row's right edge, its tags following its text, so a sorted list's
  values end on one edge; Show adds other fields or takes that one off. Values read as their
  cells show them (a date "Friday, 16 October", an option by its text), a
  field's joined by commas and fields by " · ", each field's name in the
  tooltip; a row with no value in a field shows nothing for it.
  `:SHOW:` holds the whole list once it differs from that default
  (`:SHOW: field tempo, field pessoas`; `:SHOW: none` to hide the sort's
  field), and nothing otherwise.
- **Paths**, on a search node: each result's path above it, as a
  References entry's: its place outside the Library, the oldest if it has
  several; a crumb opens that place. `:SHOW: path` in the file.
- **Layout** (since 2026-12-12, `docs/plans/document-view.md`): Outline
  or Document, last on the options' line; `:LAYOUT: document` in the
  drawer, nothing for the outline. In Document the node's rows read as
  continuous text under its title, every row open: a row with rows under
  it is a heading at its depth (smaller at each level, the body's size
  from the fifth), a row with none a paragraph, with no bullets, indent or
  guides. A task keeps its box, a code block and a quote their look, and a
  clone reads as its node's text with its rows. Each paragraph is the row's
  own editor: typing, Enter, Backspace at the start and Tab or Shift+Tab
  act as on the outline, saved and undone as everywhere. A search node's
  results read as paragraphs of their own text, their rows left closed,
  under their groups' heads when the view groups them. The chip names it
  "Document". Since 2026-12-12 (`docs/plans/document-view.md`, parts 3
  and 4) the File menu and the command palette offer Print, Export as PDF,
  Export as Markdown and Export as Word for the page in front. Print and PDF
  draw the page in a print stylesheet (the window's chrome left out, the
  light theme's colours, a long page whole); Markdown and Word write the
  node's rows as the document reads them (`#` headings by depth, paragraphs,
  tasks, fenced code, quotes; a search node's results as paragraphs). Each
  asks where to save and writes only that file. Since 2026-12-12
  (`docs/plans/page-layouts.md`) Layout also offers Tabs and Cards, `:LAYOUT: tabs` and `:LAYOUT: cards`. In
  Tabs the node's children are a strip of tabs under its title, each by
  its text ("Untitled" for none), ending in + Add tab, which makes an
  empty child at the end and opens it. The chosen child's row shows open
  under the strip as a heading, its rows under it; Enter at the heading's
  end makes its first row. The choice is kept on this computer, by node,
  and the first tab shows when none is kept. In Cards the children are a
  grid of cards, at least 220 px wide, each the child's own row, closed,
  with its fields a line each: Show's list when it names some, otherwise
  the card's own first three fields that hold a value; `:SHOW: none` shows
  none. A click on a card's empty part or its bullet opens its page; its
  text edits in place; a card drags to a new place in reading order. A
  long list of cards goes through the window by lines. The chip names
  each. Since 2026-12-17 (`docs/plans/page-icons-and-covers.md`) each
  card shows a picture in a band across its top, above its bullet and
  text, 16:9 to its width, cropped at its centre: its node's cover. View…
  › Picture, after Layout's row and only under Cards, takes it instead
  from a field holding an image on one of the rows (a #person's Photo,
  its first image), or None; Fit beside it shows each picture whole.
  Written as `:CARD_PICTURE:` (`none`, `field <key>`, then ` fit`), kept
  under every layout; a card with no picture shows no band. A big
  picture is drawn small once, at a card's size, kept in the app's data
  folder and never the workspace's.
  The phone carries the layout in its snapshot and still draws the
  outline.
- **Editing in a view.** Every edit reads your order: Enter makes a row
  after this one in the file, shown where the sort puts it; Tab indents
  under the row shown above, in its group. A move by hand (Cmd+Shift+↑/↓,
  a drag within the list) in a sorted list asks "Turn the sort off?"
  first: yes turns it off, keeping the group and filter, and moves. Rows
  dragged in from elsewhere land in their sorted place.
- **The chip.** A row whose list has a view names it on a line of its
  own under its text, muted ("Created ↓ · By status · Done hidden · Paths
  · Shows tempo, data"), the
  sentence in its tooltip, while the row is open; on a page and under an
  open row, on its own line right above the list, under the Properties.
  A click opens View… (on a page, in line under its title); "Clear" beside it, centred on the chip, takes the
  view off.

A copy of a row, by a Duplicate or a paste, keeps the row's view (since
2026-11-20, `docs/plans/every-paste-at-the-key.md`); a field its keys name
that the workspace lacks drops out of it, as a load drops it.

Not built: a second sort key, grouping by tag. The sidebar's pins and a link's peek show the filter in
your order.

### 11.17 Related

Since 2026-10-19 (RB1, `docs/plans/related-blocks.md`), a hoisted page ends
with **Related**: the blocks closest to it in meaning that nothing ties to
it yet, nearest first, five at most, from the semantic index's model and
stored vectors (§13.6). A leaf ranks by its stored vector, which already
reads its parent and grandparent, tags and fields; a page with rows adds
the mean of its rows' vectors a level at a time, three levels, each half
the one above, computed per query with no model call. A row inside a
tagged item (a Status line, an answer, a meeting's note) is listed as the
item, once however many of its rows matched (RB1b, 2026-11-16). Left out:
the page, its ancestors and descendants, every sibling in its own places
in the outline (so a day's rows don't suggest each other, nor a list's;
the Library's filing counts for none since 2026-11-21, so a page filed
there can suggest a tagged item or a named page), what it or a row under
it links to, what links to it, a field's value either way, the Trash, the
anchors and the calendar's headings, a row that is only a file, and a row
of fewer than 12 characters, and what Unlinked mentions lists; an item is
left out when it is tied to the page, whichever of its rows matched, and
when the page lists one of its rows already, under Mentioned in, Appears
as or Unlinked mentions. A result inside another gives way to the nearer
one. A day's heading shows none; its rows do. A page whose own text and
rows hold fewer than 48 characters shows none: a few words sit near
anything holding them. Nothing scoring under 0.88 is listed, so a page
with nothing close shows no Related (2026-11-16): chance alone reaches
0.85 to 0.88 in a workspace of a few thousand blocks.

Each entry is a References entry: its path above, its row through the
outline's row, and **Copy Link** after it, which copies the block's link
(a paste makes it a link where it lands) and says so in a toast, "Link
copied"; Related
writes nothing. The group folds as a References group does, its state
kept for the session whatever the page. Hidden with nothing to suggest; a
muted "Search by meaning is getting ready…" line while the index builds and nothing is listed yet.
The tunables (`RELATED_CONFIG`) are judged with `pnpm related-eval`, a
dev-only script that prints the dense ranking beside tf-idf cosine and
weighted Jaccard; a lexical signal (RB2) waits on what it shows.

---
## 12. Visual Graph

### 12.1 Overview

A full-window view of the workspace as a network, opened from the sidebar's
"Graph" (icon `hub`). The canvas runs behind the translucent sidebar, and the
titlebar stays frosted over it. While loading it reads "Loading graph…"; with
nothing to show, "No connections yet — tag or link some blocks to see them
here."

Since 2026-10-15 (`docs/plans/graph-canvas.md`) the graph is drawn on
canvases, a frame at a time and only when something changed; hover and
click find the node by hit-testing. Since EA14c (2026-11-09,
`docs/plans/ea14-the-graph-at-a-million.md`) the GPU draws the edges and
the nodes, with WebGL2, on the lower canvas, and the canvas above it keeps
the labels and what a hover raises, with the look the 2D canvas had. The
controls card, the stats badge, the tooltip and the Alt
preview stay HTML above both. The colours are the tag and ink tokens,
resolved against the view and again at a theme change.

Since EA14b (2026-11-09, `docs/plans/ea14-the-graph-at-a-million.md`) the
graph is kept in the index as each write changes it: each node and each
edge holds a slot, and the Graph opens by reading their records in chunks,
1–2 ms at 100,000 blocks, where each read projected the whole workspace.
Each write sends the windows what it changed of the graph, and a window
showing it takes that without reading the graph again; the nodes' ids and
labels are read by slot.

### 12.2 What It Shows

One global graph.

- **Nodes**: every tagged block, every block at either end of a link, and one
  node per tag in use, labelled `#name`. A fixed field's option (an untagged
  row under a definition's `Options`, to two levels) is a node of its own
  kind, which Show options hides (since 2026-11-12,
  `docs/plans/graph-values.md`).
- **Left out**: anchors, trashed blocks, rows whose only content is one link,
  anything touching a tag's `Fields` container, and a value that lives only
  in its field (no place in the outline and no tag: a Commit hash, a Plan
  path, a Date value's stamp), which is drawn as its row (since 2026-11-12,
  your answer: always, with no switch).
- **Labels**: the block's text, links read as their labels, cut at 80
  characters; days read "Friday, 25 September", and a Date value's own
  block (§7, DT1) reads as its cell does, "Thursday, 8 October, 14:00"; an
  empty block reads "(empty)". On the canvas a label wraps onto at most two lines and ends in
  "…" past them; the tooltip holds the whole of it.

"Show in graph" in the row menu opens the same graph centred on that node,
zoomed in until its label shows, and selects it, so its connections light
up. It is offered only for a block the graph draws (2026-10-16): a plain row
with no tag and no link has no node, and a tag's own row shows its tag's
node. With the local graph on (§12.7) it moves the local graph's focus to
that node instead.

**The local graph** (EA14e, 2026-11-13,
`docs/plans/ea14-the-graph-at-a-million.md`): the nodes within 1, 2 or 3
steps of a focus, drawn alone and laid out around it. The walk goes through
what the switches show; a node with more than 50 such links stops it, drawn
with the count of the links it leaves out as a line under its label in the
faint ink ("+709" for Phase 1 seen from a backlog item), the focus apart.
The focus holds still where it stood, ringed with its label in the accent;
the rest start where they stood and settle around it, each node with its
label kept apart from the others as one box, so every label is in once the
layout rests and the neighbourhood fits the screen at zoom 1. Past 400
nodes labels come in by zoom, as on the map, and past 2,000 the
neighbourhood takes the map's layout. Its places are its own, kept for the
session: a drag in it moves the node there alone, and the map's places, the
files and the other devices never see them.

### 12.3 Edges

- **Links**: property values that point at a block, inline links,
  reference placements (clones), and Date values to every day they fall in
  (a range, each day of it the calendar has), all drawn as plain lines,
  undirected. A value drawn as its row lends it its links: "Directed by
  [[Chen Ka-wing]]" draws the film's line to Chen Ka-wing, and a link to
  the value lands on the film.
- **Tags**: a dashed line from a block to each of its tags.

Every line bends slightly, all one way (2026-11-14): it arcs a tenth of its
length off the straight at its middle, turning to the same side going from
the block that holds it to the one it names. The GPU draws it in eight
pieces, and a raised line (a hover's) is the same curve on the canvas above.

Nesting draws no edge, and neither do pins or Library filing. Counting a
child's links as its parent's was assessed and waits on a decision.
Edges across workspaces come with phase 5.

### 12.4 Node Visuals

Size follows connections, by one curve for every node (2026-11-15,
`lib/graph-node-size.ts`): each doubling of a node's links adds the same
step, about 7px, from 4px to 96px, so a node with one link draws at 9px and
a hub of 721 links at 68. A tagged block is a disc in its first tag's
colour, a tag a ring in its colour, an untagged block a disc in faint ink
(§5.4, tag colours). An edge between two coloured
nodes runs a gradient from one colour to the other; with one untagged end
it fades from the colour to the edge's grey; between untagged nodes it is
grey. The resting weights sit on the ink steps the greyscale graph used, so
the canvas reads as a calm topology with colour in it. Hover lifts the
hovered node, its neighbours and their edges into their full colour, the
accent where there is none, and the rest fades dim.

The far view keeps its frames (EA14c's part 6, 2026-11-11,
`docs/plans/ea14-the-graph-at-a-million.md`). A node a few pixels across is
drawn as one GPU point, the same disc. Links fade by their length on screen
only while the screen holds more of them than a frame draws: the longest
fade first, ramping in, and come back as the camera moves in and fewer are
on screen. The budget fits the machine, from the GPU's own timer; showoff's
graph sits far below it and draws every link. With more than 400,000 nodes
on screen the links draw across a few frames into a picture kept between
them, which follows the camera as an image while it moves and cross-fades
to the new one over `quick` once the camera stops; the nodes stay live.

### 12.5 Layout

Link, charge and collision forces; collision keeps the discs apart, and
labels make their own room by zoom (§12.6). Two engines run them (since
2026-11-11, EA14d, `docs/plans/ea14-the-graph-at-a-million.md`): what moves
the whole graph (a first layout, a flipped switch, a force slider) runs on
the GPU with cosmos.gl (pinned at 3.5.1 and patched), each step cut into
jobs a frame's budget holds, a busy node's links (a tag's, with "Show tags"
on) walked a range a job, so the Graph keeps 60 frames a second at every
size while it lays out; a neighbourhood's settle (a drag's release, a few
new nodes beside placed ones) runs d3-force on a thread of its own, the
nodes around it held. On first open, nodes are placed from a hash of their
ID on a disc sized to the graph, so the same workspace opens the same way.
Past 20,000 nodes with none placed, the first layout runs in levels (since
2026-11-12, EA14d part 4): a summary of 2,000 nodes, the best-connected and
the nodes that join them, lays out first, in about a second and a half;
each level after takes about eight times as many, each new node starting
beside its placed neighbours, and a short run settles the whole level. A
node whose level hasn't come isn't drawn yet. At 100,000 nodes the shape
shows at 1.5 s and the runs end at 7 s, where one run took 10.4 s, its
linked neighbours nearer. Each run of the whole graph ends with a finish on
a thread of its own that parts the discs it left piled: today's forces up
to 50,000 nodes, the collision alone past them, about 2 s at 100,000 nodes
and half a minute at a million (since 2026-11-13, EA14d part 6), the Graph
in use throughout. While a first layout goes on past 300 ms, the
badge at the bottom right names it, "Laying out" and how far it has come,
in percent; a reflow or a slider's run too, when it's expected to take 3 s
or more.
Positions are saved when the layout settles, and a saved node holds where it
was; a new node starts at the centre of its placed neighbours.
Dragging a node moves it alone: the rest of the graph holds still under
the pointer, a layout still settling too. On release the layout finds the
node's new place: its links draw the neighbours after it, a neighbour's
neighbours follow more softly, and collision pushes whatever lies under
the drop out from under, so a node never comes to rest on another. The
rest of the graph stays pinned, and a drag never drifts the layout. Then
everything settles, re-pins and what moved is saved (since 2026-11-09; the
neighbours followed the pointer during the drag before, and wobbled under
it). A press that doesn't move moves nothing.

Leaving the Graph keeps it as it was, the camera included. A layout still
settling stops where it stands and nothing is painted while the view is
away; back, the layout goes on from there (since 2026-10-22, EA3).

Positions live in the index, and in the kept graph's records for the open.
A run of the whole graph's places are its layout, kept by node slot; a
drag's, and the nodes its settle moved, are each node's own, keyed by its
ID, and stand over the layout until a run places the node again (since
2026-11-12, EA14d part 5). A copy of each lives in the workspace folder's
`.aleph/graph-places/`, 64 files, `00.json` to `63.json`, a group of the
shared document's buckets each, a node's own place over its layout's: a
change rewrites only its group's file, its text made off the main process,
a second after. So they survive a reload, a rebuild, a workspace switch
and a lost index. Own places travel between computers in the shared
document; a layout only in the files, which never reach the document's
history: a group's file another computer wrote is taken as that group's
layout, and of two computers laying out at the same moment the later
layout wins. A node the graph stops drawing keeps its place as its own,
for when it comes back. A node's place goes when its block leaves the
index for good, or its tag is neither carried nor named. "Reset layout"
clears them all, once you confirm it: places are no undo step (since
2026-11-12), so nothing brings them back.

### 12.6 Interaction

- **Hover**: once the pointer has rested on a node for a moment (120ms),
  a tooltip with the label and the first tag ("Tag" for a tag) comes up,
  the node, its neighbours and their edges fade into the accent, and the
  rest fades dim. The tooltip goes when the pointer leaves, and the rest
  fades back.
- **Alt+hover** on a block opens a preview: the node and its first level as
  real rows. It stays while the pointer is inside it; Escape closes it.
- **A click** keeps the highlight; a click on empty canvas clears it. **A
  double-click** goes to the node, or to a tag's page.
- **Zoom** with any vertical scroll — mouse wheel and two-finger swipe
  alike — around the pointer, as Obsidian reads a graph, and with a pinch
  or Cmd+scroll. A mostly-horizontal scroll pans sideways (the wheel tilt,
  Shift+scroll). Panning is dragging: the canvas, or the middle button from
  anywhere, a node included. The range is 0.2×
  to 16×; a graph that doesn't fit at 0.2× lowers the floor until it does
  (EA14c). Zooming in stretches the space between nodes far faster than the
  nodes: a node grows with the camera up to 1×, then as about the fifth root
  of the zoom, and a label is 11px, growing to 14px by 3×. No label shows
  below 0.6×. From there each label fades in at the zoom from which it
  clears every node on screen and the label of every better-connected one,
  so labels on screen never overlap, and of two that would, the more
  connected node's shows first. While the layout moves, the labels follow
  a few times a second, placed on a thread of their own, so the frames
  between go on (since 2026-11-09). Labels are placed for the nodes on
  screen and around them, and placed again as the camera moves past them;
  at most 400 show at once, the most connected first (EA14c). "Always
  show labels" went on 2026-11-11 at your word: at 100,000 nodes it wrote
  every label on screen in 420 ms a frame.

### 12.7 Controls and Filtering

A frosted card at the top right, titled "Graph", folds away. It holds a
"Search" field ("Find a node…") that highlights the nodes it finds and
frames them: by the one search rule (§S5), a row by the words of its text
and its other names, a day, a Date value, an empty row and a tag by the
names the Graph gives them, found in the main process (EA14c); the
switches "Show tags" (off as the graph first
opens; a tagged block stays in view whatever it links to), "Show options"
(a fixed field's options and their edges, off as the graph first opens,
since 2026-11-12), "Show untagged"
and "Show days" (the calendar's days and their edges, since 2026-10-29),
and the buttons "Zoom to fit" and "Reset layout".
Flipping a switch re-arranges the graph, not just what is drawn: a hidden
node leaves the forces and holds its spot, pinned, and the visible layout
re-settles — tags cluster their blocks, so the layout without them is a
different layout. A Tuning section (temporary, while the graph's constants
are chosen) folds open to sliders — text fade threshold, node size, link
thickness, centre, repel and link force, link distance. They act in real
time: a force slider re-settles the layout as it moves, which then re-pins
and saves, and the values persist locally. Search skips what the switches hide, and "Show in graph"
on an untagged block turns "Show untagged" on, on a day "Show days", and on an option "Show options". A badge at the bottom right
reads "N nodes · M edges". The four switches and the card, open or
folded, are this computer's and come back as left after a relaunch (since
2026-11-18). The search and the camera last for the session.

Under Search, the switch "Local graph" (EA14e, §12.2) focuses on the
selected node; with none selected a line reads "Click a node to focus on
it". On, the line names the focus ("Around Command Center") and a row
"Depth" offers 1, 2 and 3 (2 to start); a click on a node moves the focus
there, and a double click opens it, as on the map. The badge counts the
local graph, Reset layout hides, the camera frames the neighbourhood clear
of the card as it settles, and the local graph keeps a camera of its own.
Off, the map comes back as it was left, the last focus selected with its
links lit, centred if the camera doesn't show it. What leaves the picture
fades over `quick` (the frame before, laid over the next and faded), then
the neighbourhood travels; leaving fades into the map over `slow`.

Not built: filtering by tag or date.

---

## 12a. Map

`docs/plans/map-section.md`, planned 2026-11-17 with your three answers;
part 1, the ground, built 2026-11-18. A fourth section in the sidebar, after
the Graph, with Fluent's `map` icon, filling the window as the Graph does,
under the sidebar's and the titlebar's frosted glass.

- **The drawing** is MapLibre GL's, from OpenFreeMap's vector tiles
  (OpenStreetMap's data). The window asks Aleph's main process for every
  piece by `aleph-map:` and reaches no web address of its own. The main
  process answers from the world built into the app, then from the pieces
  this computer keeps, then from the web after a yes.
- **The built-in world**: zooms 0 to 5, the whole world down to a country
  filling the window, with the label fonts for Latin, Greek and Cyrillic, in
  the app's resources (42 MB). Countries, coasts, borders and big cities
  draw with no network; past zoom 5 with no yes, the map draws zoom 5's
  pieces larger.
- **Asked once**: the first open shows the built-in world and a card,
  "Draw streets and detail from the web?", saying OpenFreeMap sees each area
  looked at and the internet address, and that notes and places never go.
  Either answer is kept, this computer's, and Settings › Places › Map
  changes it. Until a yes, nothing about the map reaches the web.
- **Kept on this computer**: every piece fetched is kept in app data
  (`map-pieces.db`, never in the workspace folder), so an area seen once
  draws again with no request and no network; 500 MB at most, the pieces
  unused longest going first; a piece older than 30 days is asked again as
  it's drawn, the kept one shown meanwhile. Settings › Places › Map says how
  much is kept and clears it.
- **The look**: two styles from OpenFreeMap's positron, in a neutral
  palette from Aleph's tokens (`--map-*`), every label 4.5:1 or more; place
  and water names in the system's language where the tiles carry it. A
  theme switch repaints the map inside the window's cross-fade.
- **The credit**: "© OpenStreetMap" in the bottom right, unfolding to
  OpenFreeMap, © OpenMapTiles and © OpenStreetMap.
- **Kept and let go**: the map comes back as it was left, its camera kept
  in the window. Hidden past 15 s, it lets go of what it holds (about
  260 MB after a look at seven places) and is made again on return, where
  it was, in about half a second.

- **Pins** (part 2): every place is a pin with the count of its notes,
  those made there and those that name it (a link in their text, the
  place as a field's value), each note once; a place holding none is a
  small dot, and a place is no note of another. The counts are kept as
  notes change, so opening the Map reads the places alone, and a note
  written beside it moves its count. The first open fits every place on
  screen. A click selects a pin, in the accent, draws the place's reach
  as a circle growing from it, and opens its page in the side pane's Map tab, whose page the next
  pin replaces; a
  double click opens the page in the main view; a click on the map lets
  the selection go. With no places, a card says how Places records them.
  A name the map writes where a pin or a group stands hides while the
  marker covers it, and shows again, with the map's own fade, as soon as
  a zoom or a pan gives it room (2026-11-18): Porto's pin stands on the
  word Porto at every zoom.
- **Made here**: a place's own page lists the notes made there, newest
  first, as the first group of its Relations.
- **The lookup's places** stand at the lookup's own centre for each: the
  country's, the city's, the neighbourhood's.

- **Grouping** (part 3): pins that would touch at the zoom join into a
  group showing the sum of their counts, with a second ring; zooming in
  only splits groups and zooming out only joins them, a pin gliding out of
  the group that held it and into the one that takes it. A click on a
  group moves the map in to where it splits; places that share one point
  never split, and a click on their group lists them. The selected place
  keeps its own pin.

- **The search** (part 4): a field at the map's top left. Your places come
  first, at once, matched by the rule every search uses, each with the
  places above it. Places in the world come under them after a pause in
  typing, from Photon (komoot), only after a yes the search asks for the
  first time (Settings › Places › Map has the switch), with what was typed
  and the map's centre to about a kilometre. Picking one of yours flies the
  map to it and selects it; picking one of the world's flies there and
  marks it, with Add to my places, which makes it as Places makes a place,
  the places above it named by OpenStreetMap's lookup and made once each,
  in one undo step. A pick on a place you have, by name or another name,
  nearby, selects that one.

- **With no network** (part 5): with the web's detail on, an area never
  seen past zoom 5 draws cut from the built-in world above it, coarse, its
  coast, borders and big roads under your pins, and the credit says
  Offline; the web's own pieces replace the cut ones once it answers.

---

## 13. UI & Layout

### 13.1 Tabs and Windows

W1, 2026-10-09 (`docs/plans/tabs-and-windows.md`). A window holds tabs, a
view per tab, each with its own Back and Forward and the places it
remembers in each section (§11.12).

- **The tab bar** shows in the titlebar, after Back and Forward, once a
  window has two tabs: each tab named by its page ("Project", "Friday,
  9 October", "Today"), the one showing filled; a tab's × shows under the
  pointer and on the active one; + opens the search box for a new tab.
- **Opening**: File › New Tab (Cmd+T) and the + open the search box, as
  Arc's new tab does (2026-10-16): what it opens goes to a new tab beside
  the one showing, and Escape leaves no tab; a row's
  menu "Open in new tab", Cmd+click on a pill, or Cmd+double-click on a
  bullet, opens that node there.
  File › Close Tab (Cmd+W) closes the tab, and the window with its last;
  Ctrl+Tab and Ctrl+Shift+Tab step to the next tab and the one before.
  Cmd+Opt+T brings back the tab closed last, where it stood, with its page
  and its Back and Forward, and again the one closed before it, as far as
  twenty; the command palette offers "Reopen closed tab" while one waits
  (backlog #141, 2026-12-09). Settings › Shortcuts lists it, rebindable.
  Switching tabs cross-fades, as a section switch does.
- **A second window**: File › New Window (Cmd+Shift+N) opens one beside
  the focused one, with its own tabs; only the first keeps its size and
  place. A write in one window reaches the other: it reads its lists and
  rows again once the writes pause, the rows and titles not being typed in
  taking their text from the index. The theme is the app's: set in either window,
  both take it at once, sidebar and page (2026-10-09).
- **Kept across launches** (backlog #141, 2026-12-09; until then tabs
  lasted the session): the first window opens on the tabs it had, each on
  the page it showed, the same one in front, and the side pane on its tabs
  and pages, or closed. Back and Forward start empty. A page whose node is
  gone meanwhile (deleted on another computer, or in an edit outside Aleph)
  opens on the nearest node above it, as a reload moves it. They are kept
  per workspace on this computer, out of the workspace's files, as the
  collapsed rows are. A second window opens on Today and keeps nothing.

**Split view** (W3, 2026-10-09). "Open to the side" on a row's menu, a
Shift+click on a pill, or a Shift+double-click on a bullet, opens a side pane on the right of the window: a view
of its own, with Back, Forward, its page's name and × on the titlebar's
line, as a tab has its own Back and Forward. A row shown in both panes, or
a page shown in one as its title and in the other as a row, is one block:
what is typed in one shows in the other once the typing pauses, and a write
elsewhere (a Template's row, a delete or a replace rewriting a link) shows
in every editor not being typed in (2026-11-21). A bullet, a crumb, a pill or a
reference inside the pane walks the pane; opened again from the page, its
Page tab walks to the new node. Inside the pane Shift means the other pane
(2026-11-18): a Shift+click on a pill or a Shift+double-click on a bullet
there opens the node in the main view, as "Open in main view" on the pane's
row menu does, and Cmd opens it in a new tab of the window. The row menu
shows the keys: ⌘ on "Open in new tab", ⇧ on "Open to the side" and on
"Open in main view", as it shows ⌘D on Duplicate. The sidebar and
the titlebar drive the page on the left. Cmd+[ and Cmd+] step back and
forward in the pane while the caret is in it, and Cmd+W closes the tab in front. The pane
takes 42% of the window, 320 to 640px; one per window, kept across tabs;
the graph stays in the page, and its view switches don't cross-fade.

**The side pane's tabs** (2026-11-21, backlog 01a1f00e). The side pane
holds a tab per feature: the Page tab (Open to the side), the Map tab (a
pin's location) and a tab per tool, Connect… the first (§11.15). With
one, its bar is as above: Connect's names the tool and has ×. From the
second, Back and Forward, which walk the tab in front, then the tabs, as
the window's look, each closing on its own ×. A page opened to the side
walks the Page tab, and Back returns; a pin replaces the Map tab's
location; Connect… again replaces the question. A new tab opens in front
at the end; closing the one in front shows the one shown before it, and
the pane closes with its last. A tab behind keeps its page, scroll and
answer. Cmd+W with the focus in the pane closes the tab in front, and
Escape closes Connect's. A link in Connect opens its node in the main
view and Connect stays; a Shift+click does the same, Shift meaning the
other pane.

**Quick capture** (W2, 2026-10-09). A global key, Ctrl+Option+Space
unless Settings › Shortcuts gives it others, opens a small panel over
whatever app is in front, on every Space and over full-screen apps: one
row, a draft until Enter or the panel's Add button lands it at the end of
today's day node (today made if needed), under a line naming the day. The
draft has what any row has, `#tags`, `@mentions`, a note and a task box;
the fields and template its tags bring come when it lands. Until then
nothing else sees it, the day, search, References, the Library or the file
(`docs/plans/capture-draft.md`); it is saved with the app as it is typed,
so a quit or a crash keeps it. Escape, Cmd+W and a click elsewhere put the
panel away and keep the draft for the next press, an open menu closing
first; emptying it, or the row menu's Delete, throws it away. The row's
menu keeps what the row holds (a tag, a note, a checkbox, a file) and
Delete; Shift+Enter makes no second row. The panel's clear part lets clicks
through to the app below. The panel never brings Aleph forward: pressed
over another app, that app has the keys again when the panel goes, and an
Aleph window that had them gets them back; Aleph's windows stay where they
are. A global key needs Cmd, Ctrl or
Option, or is an F key; Settings says when macOS or another app holds the
ones given. The palette offers "Quick capture" too.

### 13.2 Launch and the Default View

At launch the app reads its config. With no workspace it shows "Welcome to
Aleph", with a missing one "Can’t find the workspace", with one open in
another copy "Open in another copy of Aleph", and with one it can't load
"Couldn’t read the workspace" (§4.2). Otherwise it opens the workspace's index, caught up with
the file (§3.2), and opens on today's day node. The window opens where it
was left, at the size it had, maximized if it was (kept in
`window-state.json` beside `config.json`); the first time, or when the
display it was on is gone, it opens at 1200 × 800. Choosing another opening
view is not built.

### 13.3 The Window

**The sidebar** is a region of the window, under macOS's sidebar material:

- **The workspace switcher** at the top (§4.2): the workspace's emoji and
  name, and a menu of recent workspaces.
- **Sections**: Calendar (with "Go to Today" beside it when you are
  elsewhere), Notebook, Graph, Map (§12a, since 2026-11-18). Each remembers the last
  view you walked to in it (§11.12). Cmd+1 to Cmd+4 open them in this
  order (since 2026-11-18; the Map took Cmd+7 before; the Calendar took Cmd+1 and the Notebook Cmd+2 on 2026-12-01). Settings › Features
  turns the Graph or the Map off on this computer (since 2026-11-19, your
  answers of 2026-11-18): a section off leaves no trace, no sidebar row, no
  Go to in the palette, no Show in graph on a row's menu, no Map group in
  Settings › Places, and the Cmd+digit keys close up over the sections
  left (with the Graph off, Cmd+3 opens the Map). The Graph off is kept no
  more as you write; turned on, it's built from the index before its
  switch answers, its row reading "Building the Graph…", each node where it
  was. The Map off stops nothing, since it reads nothing until it opens.
- **Pinned**, when anything is pinned: a tree of pinned blocks, collapsed by
  default; a pinned search node lists its live results. Since R4
  (2026-11-16, `docs/plans/r4-pinned-rows.md`) each row is the outline's
  own row in the sidebar's dress: its kind's glyph and its tags' colour on
  the bullet, its name alone on one line, a press on the name opening the
  node (Cmd in a new tab, Shift in the side pane), and under an open one
  its rows or a search's results alone, with no query panel, fields or
  references. Its right-click menu is the node's own row menu, Unpin among
  its entries; on a pin itself Delete is left out, since the pin is the
  place it would remove. "Pin to sidebar" in the row menu adds one. A pin
  drags to a new place along Pinned, from anywhere on its own row, the
  others moving aside, as a tab does; the move is one undo step. A pin is
  a placement under the Favorites anchor, and never counts as a place
  (§7.1). A pin opens its node with no breadcrumbs (§11.12). Deleting a
  node's last place outside the Library takes its pin too, in the same
  undo step (since 2026-10-06).
- **Recent** (2026-10-18): the last nodes opened, five by default, the
  page in view included, the latest first, in Pinned's rows (their menu
  keeps Delete, as the outline's rows do); the
  sections' anchors and the calendar's years, months and days are left
  out, and so is a node in the Trash. It reads the activity log (§11.15),
  so with Record activity off it keeps what it had. It folds as Pinned
  does and hides while empty. **Settings › Sidebar** sets how many it
  lists (3, 5, 10 or 15), on a row right under Recent's switch and only
  while Recent shows (since 2026-11-17), and shows or hides Pinned and
  Recent. Their order is set on the sidebar itself (since 2026-11-19): a
  list dragged by its head follows the pointer, held inside the lists, and
  the other moves aside on the row spring as it passes its middle; let go,
  it settles into its place, as a pin does, and a press that dragged folds
  nothing. The settings are the workspace's, in its `.aleph/settings.json`.
- **Folded at its bottom**: Library, Tags, Properties and Trash, behind a
  chevron button (TV1, 2026-10-09; Tags and Properties each a row since
  2026-10-14). Open or shut is remembered on this machine, and the group
  shows while one of the four is in view. Cmd+5 to Cmd+8 open the
  Library, Tags, Properties and the Trash, folded or not (since
  2026-11-18); the palette offers all four under Go to. Settings, a gear, sits across from the chevron on its line
  (2026-11-09), and opens and shuts the Settings pane.

It resizes from 180 to 420 px (default 220), and hides and shows from the
titlebar. Its icons take the accent; the selected row gets a fill and a
semibold label.

**The titlebar** is one frosted band across the window, shown once content
scrolls under it: the sidebar toggle, Back (⌘[) and Forward (⌘]) on the left,
then the tabs; their tooltips write the keys as the system does (Ctrl+[ off
the Mac). It grows by a line to hold the sticky
trail (§11.12). The traffic lights sit in the sidebar's
top strip, and the gap they need opens and closes with the sidebar. On
Windows and Linux, where a hidden title bar has no controls of its own, the
system's minimize, maximize and close stand at the band's right end, as tall
as the band, on no ground of their own and in the page's ink, taking the
theme with it; the titlebar, the side pane's bar, a full-screen image's close
and the PDF viewer keep clear of them. With no lights to clear there, the
sidebar's switcher stands on the titlebar's line and a hidden sidebar opens
no gap (2026-12-01, design-system D143).

**Settings** is the gear at the sidebar's foot (2026-11-09), and Cmd+,.
A profile menu at the titlebar's right held it until then, and the Library
and the configuration from 2026-09-26 until TV1 folded them at the
sidebar's bottom (2026-10-09); the account will get a place of its own
when it comes. Either way in, it opens the Settings pane: a floating window with a section rail, Appearance
(2026-10-01, `docs/plans/appearance-settings.md`), Storage, Shortcuts
(§11.4), Previews (§4.2a) and About, last (2026-11-14): Aleph's version,
"0.1.65 (1720 · 1b7aac98)", 0.phase.stage until the first public release
(1.0), then the build's count of commits and its commit, with where it
stands ("Phase 1 of 5, stage 65"); macOS's About panel and the phone's root
list show the same. It casts no scrim, since the app behind it shows what it
changes, and it behaves as a window: a click outside does nothing, its
title bar drags it, its corner resizes it, and only Esc or its close button
dismiss it. It is laid out as macOS's System Settings (2026-10-16,
design-system D98): the rail is glass, with the window's three controls at
its top (close works; minimize and zoom show disabled), and the page beside
it is solid, its section's name on the controls' line. Off the Mac the
controls take the look and the place the system gives the main window's, at
the page's top right, and the rail's first row stands on the title's line
(2026-12-01, D143). The popovers it
opens draw above it. Every section reads as one form (2026-10-14,
design-system D92): a line on what it holds, then groups of rows, each row its label (with what it does under
it) on the left and its control on the right; a yes-or-no is a switch,
two to four choices a segmented control, and a row's own remove a trash
icon.

**Popovers** (the menus, the pickers, the calendar, the label and names
editors) close by one rule: a press anywhere outside one, the title bar
included, or Escape. A press on the control that opened it closes it too,
and only one is open at a time. One holding typed text keeps it: the label
editor saves on a press outside (Escape leaves the label as it was), and the
names editor saves on any close. The @ and # menus follow the caret, and
close when it leaves (since 2026-10-06, design-system D49).

**Native menus**: Aleph, File, Edit, View, Window and Help. The Edit menu
leaves out Undo and Redo on purpose (§11.6).

**Chrome takes no selection.** Only what you type into selects, by drag or
Cmd+A. Every `title` in the app shows in its own tooltip.

### 13.4 Appearance

Light and dark, following the system by default (Auto), with the choice in
Settings → Appearance, applied before the first paint and passed to the
system so native controls match. The app's icon is the dark one, the bundle's,
in every theme: macOS gives its highlights, shadows and size only to the
bundle's icon (2026-10-07). Light and dark icons wait on an Icon Composer
icon (`TASKS.md`, App & settings). The same section holds the colours as
five strips (since 2026-10-19, `docs/plans/appearance-settings.md`, Five
strips): the chrome's hue, vividness and depth, and the accent's hue and
vividness. One choice drives both themes and every chromatic token derives
from it live. The depth steps the light chrome down from white, which is
its default at any vividness, and takes the dark chrome's greys deeper. The
accent keeps its designed lightness until a vivid chroma doesn't fit there,
and then moves to the nearest lightness that still meets the AA floors
(4.5:1 for the label on it and for links, 3:1 for the accent on the
chrome). The strips are mutually safe by construction — the inks keep
their designed chroma whatever the tint, and the floors are met against
the chrome at its least favourable depth — so no strip ever constrains
another. The twelve tag colours keep their fixed values and names under any
chrome; only their derived washes follow the surface. A change applies
live and stays (since 2026-10-24; Save is gone): a strip keeps it as its
press or drag lets go and at each key step, and closing the pane keeps
what it shows. "Use defaults" puts back the designed palette; "Revert"
returns to the colours the pane opened with, enabled once they differ.
The theme applies at once, as a discrete setting: the whole window fades
into it over 400 ms, every part together, the sidebar's native material and
the traffic lights included (design-system D116, 2026-11-13). The colours are the workspace's, kept in its
settings (V2), the theme this Mac's; neither enters the org files
(`docs/plans/appearance-settings.md`).

**Text settings** (E2, 2026-10-09, `docs/plans/text-settings.md`), in the
same section, each a step that applies at once, kept in the workspace's settings (V2):
Text size, Small, Default or Large, the body at 14, 15 or 17px with every
size and icon following; Page width, Standard (720px), Wide (960px) or
Full. Each is a token tokens.css reads from an attribute on the root. The
View menu's zoom still scales the whole window. There is one typography
(design-system D141, 2026-11-23): the window in Geist, code in Geist Mono,
and titles (a page's, a hoisted row's, a day's, the Calendar's day
headings) in Source Serif 4; the choice of face these settings offered,
Default, Serif (New York) or Mono, is gone.

Motion follows
`prefers-reduced-motion`: travel and
scale stop, and fades stay, short. Menus, pickers and dialogs grow from where
they were opened and fade back towards it as they close. A switch of section,
Back and Forward, and the Calendar's days cross-fade the main column into
the new view once it has loaded, so it arrives whole; a hoist's rows fade in
under the title's morph. Tokens, primitives and the motion language are in
`docs/design-system.md`.

### 13.5 Global Search

**The search rule** (S5, 2026-10-27, `docs/plans/s5-one-search.md`) is
what every place a search is typed calls, from one module of
`@aleph/shared` (`search-words.ts`) and one full-text index
(`search_words`, §18.2). A row's words are what it shows, cut into words of
letters and digits: a link by its label, its address left out; emphasis
and code marks gone; a code block's whole code; its other names; Chinese,
Japanese and Thai cut by the system's word breaker. Each word folds:
accents and case off. A row matches when each word typed starts one of its
words, in any order, or is one of its forms: a plural, a singular, or the
spelling from before or after the 1990 agreement ("projeto" finds
"projecto", S1's fold). The pickers and unlinked mentions read the text and
the other names; Cmd+F, Connect… and search nodes the note too. A list
orders the rows named exactly what was typed, then those named from it,
then those holding the words in that order, then the rest. A list with
room left takes, after them, the rows a typed word's typo finds (the words
one edit from one that starts no word, in the index's dictionary of words)
and the rows holding a typed word inside a longer word ("banco" in
Multibanco). A one- or two-letter search reads the newest rows it lists,
never every match (E19). The lists held in memory (a field's names, a
select's choices, a clause's values, the palette, the Graph's search) rank
by the same functions.

Cmd+F opens a search over the workspace ("Search blocks…"), ahead of the
browser's find, with one list under the box (S3, one list since
2026-10-14). It merges two searches:

- **The text**: by the rule, over a block's text, its other names and its
  note: the blocks named exactly what was typed, then those holding its
  words in that order, those one of whose other names holds them, the
  carriers of a tag whose name does, those holding every word; then, with
  room left, what a typo may have meant ("lusomra" finds Lusomar) and the
  words holding a typed one. A tier the index lists in more rows than a walk
  reads takes its rows newest first.
- **The meaning**: the blocks the semantic index finds closest (§13.6),
  once the query has three characters.

A block named exactly what was typed comes first. Then, since 2026-10-20,
the blocks named from what is typed: their own text, or one of their other
names, starts with it, word by word, its last word as a prefix, so "noe"
names Noemi Sandoval from the third letter and "n" from the first; tagged
before untagged, the shorter name first, the one edited last breaking a
tie. Years, months and days, Date and Number values, anchors and
containers name nothing here. The rest rank by meaning,
lifted by how many of the query's words they hold, a plural aside, and
further by a query of two words or more found whole in them, in their own
text most (since 2026-10-16); between two that score the same, a tagged one
first; up to 10, anything far below the best left out. Under three
characters, or with no index, the text alone after the names. While the index fills, a line
above the list says how far it has got. Each result marks what the rule
found: as much of each word as was typed ("Noe" in Noemi Sandoval, "Reuni"
in Reuniões), the query found whole as one run, its short words included, a
plural or a respelling whole, the word a typo was read as whole.

The arrow keys move through the list. Enter opens a result:
it hoists to its block, or opens a tag's page. Shift+Enter or a Shift+click
opens it in the side pane, Cmd+Shift+Enter or a Cmd+click in a new tab, as
a pill does (2026-11-18). Opened while a row is being edited, the box offers
Cmd+Enter, which inserts a link to the result at the caret, as an @-mention
does; undo takes it out. The bottom of the box lists the keys whenever it
shows results. Results leave
out the trash, each shows its tags and path, and clones fold into their
node. A result's title marks what the rule found, as above; one found by
meaning alone marks none. The @-mention, node and value pickers search by
the same rule, keyword only (2026-09-30), and list what a typo may have
meant under "Close to what you typed", where Enter alone never picks it
(S5, your answer of 2026-10-27).

### 13.6 Semantic Search (phase 1, S1–S4)

Natural-language search that matches on meaning: a note reading "i'm beat.
off to bed" comes back for "tired", and for "cansado".

- **Local and generative-free.** Embeddings only, run on the user's machine,
  offline, inside the app: nothing to install separately and no API calls.
- **Multilingual**, across languages: a Portuguese query finds an English
  note, and the reverse.
- **The model** is granite-embedding-97m-multilingual-r2 (IBM, Apache 2.0,
  its tokenizer pruned from GPT-OSS's, Apache 2.0 too), an int8 ONNX
  build run through `onnxruntime-node` behind the `Embedder` interface
  (`packages/embeddings`). It ships in the app: the build fetches it at a
  pinned revision, checked by SHA-256. S1 chose it on a query set written
  blind against a test workspace
  ([`plans/s1-semantic-evaluation.md`](./plans/s1-semantic-evaluation.md)).
- **The index** (S2, built; by change since EA9,
  [`plans/ea9-semantic-index-by-change.md`](./plans/ea9-semantic-index-by-change.md)):
  a utility process per open workspace reads the index and keeps one
  vector per block in `vectors.db`, a file beside the index that no
  rebuild touches, twice: as int8, which it holds and searches in a WASM
  SIMD loop, and as float16, which ranks a search's best candidates as
  the float vectors would. A block's document is its heading and note, its
  parent's and grandparent's headings, its tags and field values; anchors,
  calendar nodes, containers, schema, rows with no letter and short
  untagged containers are left out. Once the saves settle (10 s after the
  last, 60 s at most) it builds by id the documents the writes reached:
  the blocks named, the rows under a block renamed or moved, the holders of
  a value naming a renamed node; it embeds those whose text changed. A
  whole pass, a slice at a time and resumed across launches, runs for a
  new store or model, an index built again, or a crash. A block in the
  Trash keeps its vector out of the search, for its restore. The worker
  works in macOS's background band, as Spotlight indexes, and on half the
  cores while the Mac is on power and has had no input for two minutes;
  Settings › Workspace shows how far it has got. The model unloads after
  ten minutes with nothing to do.
- **Search** answers over what is indexed so far, with how far indexing has
  got (Cmd+F's `search_all`, and the `semantic_status` channel).
- **Where it shows**: global search's one list (§13.5, S3, built),
  and the search-node Meaning criterion (§6.7, S4, built): the executor
  asks the worker for a scored candidate pool, compiles the clause into
  the one SQL statement, and orders the results by score. The box shows two groups for
  two reasons: in S1, every ranking that fused keyword and meaning scored
  below meaning alone, and a model can't read a name typed as it comes.

---

## 14. Auth (phase 3)

Authentication is cryptographic. Identity is an ed25519 key pair, generated
on first publish and stored encrypted on the user's machine: behind a
passphrase that never leaves the device, or in the Keychain. When publishing,
the client signs each block with the private key and the instance verifies
the signature. No password, no session token, no third-party provider.

Backing up the key is the user's responsibility; exporting an encrypted key
bundle, and recovery from a lost passphrase, come later. Nothing is built.
The instance skeleton has no auth check; stage N3 adds the signature's.

---

## 15. Export & Import

### 15.1 The Org Files

The workspace's org files are the primary export. A user can copy or move
the folder at any time, and read the files in Emacs or any Org tool. Aleph
rewrites the files a burst of edits changed, and at a launch that rebuilt
the index, in its own canonical layout (§18.1). The graph's layout, the
trash (`trash.org`, EA4) and the workspace's settings live beside them in
`.aleph/` (V2); view state (collapse, sidebar width, theme) stays on the
Mac.

### 15.2 Manual Export (X1, deferred 2026-09-30)

On demand, any block or subtree, to org, Markdown (Obsidian-flavoured), OPML
and HTML. The planning pass settles what each construct becomes in each
format (clones, mentions, tags, fields, notes, tasks, date links, search
nodes), where the command lives, and where the export goes.

### 15.3 Archival Export (unscheduled)

Silent and hourly in the background: an Obsidian vault on disk derived from
the org files, with day files, tagged blocks as files in `Library/`, an index,
and untagged blocks nested in their parents' files, linked with `[[links]]`
and `![[embeds]]`.

### 15.4 Import (not built)

From Obsidian, Tana, Workflowy and Notion, each through its own reader into
the org files. It fits the first release's onboarding (phase 3).

---

## 16. AI Features (undecided)

Since 2026-11-14 (your answers, `docs/plans/mcp-and-api.md`): AI stays out
of Aleph itself, and an AI app you turn on reaches the workspace through
the Aleph MCP alone, reading and writing directly, each write an undo step
named for the app and kept by History, each block it writes carrying its
origin (`:ORIGIN:`). Built 2026-11-16: Settings › Connections turns on the
MCP (an app runs the bundled `aleph-mcp` command, which passes its calls to
the running Aleph over a socket in app data, with a token) and the local
API (the same tools over HTTP on localhost, the token as a bearer), each
off until then. Since 2026-11-25 (`docs/plans/mcp-guide.md`) an app reads
Aleph's guide at the connection, how a workspace is organised (the
Calendar's days, the Notebook, the Library, tags and properties, places, tasks,
search nodes), and 22 tools in Aleph's words. Ten read: the guide itself,
for a client that keeps the connection's guide from its model (Claude
Desktop does), search, search by meaning, a node's page (a day by its
date), its places and references, today, a tag's nodes, the tags and
properties, a property's values, and what a search node lists. Twelve write: nodes added (with tags,
properties, a checkbox and child nodes; a node whose whole text is one
link to a node in another place becomes a place of it), edited, moved,
deleted; properties set and cleared; tags added and removed; tasks marked
done and open; search nodes made and their searches changed. A search is
written in the shape the file keeps, and one that names a property, a tag
or a node the workspace lacks is refused with each problem named. Each
write is a step of the window's undo named for the app ("Claude: 2 nodes
under Home"), recorded in the activity log.

AI is parked, undecided, since 2026-09-29, and no phase plans a generative
feature. Draft 18 planned four tiers over a provider-agnostic layer with
user-supplied keys:

- **Inline block AI**: writing help, filling fields, suggesting tags,
  generating structure.
- **Graph-aware chat**: chat about a block, with read-only access to the
  graph and every write through a sandbox.
- **Semantic search**: now a search feature, local and generative-free
  (§13.6).
- **Agentic functions**: triggered by schedule or event, watching the
  network, output to a sandbox for approval.

If AI returns, the principles in §2 and `CLAUDE.md` rule §8 hold: a provider
behind one interface, and nothing committed without the user's approval.

---

## 17. Deployment & Openness

### 17.1 Hosting Model (phase 3)

Aleph is hosted by its author and open to any user, and self-hosting is
supported and documented. Self-hosted deployment is Docker Compose, running
the same `packages/api`. The desktop app needs no server at all; an instance
matters only to publishing. Today's `docker-compose.yml` runs the skeleton
beside a development Postgres and gets rebuilt in stage N3.

### 17.2 Open Block Format

The block format is Org syntax, an established, documented open standard.
The org file is the export, and any developer can read a workspace without
Aleph. §18.1 documents what Aleph writes; a standalone specification of the
format is phase 5 work.

### 17.3 Public Block Addressability (phase 3)

| Form | Example | Used for |
|------|---------|----------|
| Display address | `@alice@her-aleph.com/block-uuid` | Mentions, sharing as text |
| HTTPS URL | `https://her-aleph.com/@alice/block-uuid` | Browser navigation, HTTP fetch |
| Canonical address | `pubkey:block-uuid` | Stored inside Aleph, stable forever |

**Mapping**: strip `@domain` from the handle and prepend `https://domain/`,
so `@alice@her-aleph.com/block-uuid` becomes
`https://her-aleph.com/@alice/block-uuid`. The URL returns a rendered page
and JSON, chosen by content negotiation. The wire format is plain JSON with
a documented schema; JSON-LD is a later layer.

### 17.4 Federation (phase 5)

The address syntax, the well-known resolution and ed25519 signing are
structurally compatible with federated identity: no instance is
authoritative for identity, and any compatible server can host any user's
blocks. Phase 5 decides the protocol between instances (Aleph's own,
ActivityPub, the AT Protocol, or Aleph's own with a bridge), discovery and
search across them, caching and tombstones, and key migration.

### 17.5 Licence

GPL-3.0-or-later, for every package. Source comes with every binary, and
derivative works stay GPL. Selling Aleph is permitted. Running
`packages/api` as a hosted service is not distribution under GPL-3, so a
hosted instance or a managed service stays open to any model.

---
## 18. Data Model

### 18.1 The Org Files

The format contract is `packages/org/src/serialize.ts` and, for the
folder, `packages/org/src/folder.ts`; this section describes what they
write. A small workspace (since 2026-10-29, EA12a,
`docs/plans/ea12-the-folder-of-org-files.md`):

```text
Notes/
  home.org               Home: its own lines at the top, its rows
  library/2026-09.org    the pages made in September 2026
  calendar/2026-09.org   September 2026: its own lines, its days
  tags.org  properties.org  favorites.org
  assets/  captures/  .aleph/
```

`home.org`:

```org
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-09-11 Fri 09:00]
:END:
#+title: Notebook
* Projects
:PROPERTIES:
:ID: 7c41…
:CREATED: [2026-09-12 Sat 18:02]
:UPDATED: [2026-09-28 Mon 22:40]
:END:
** [[id:5b0c…][Mercury]]
* Ideas for the offsite
:PROPERTIES:
:ID: 019a4e2f-6c10-7b3e-9a41-…
:END:
```

Home's drawer has no `:UPDATED:`, since it was last edited in the minute it
was made. "Ideas for the offsite" was made after EA12c: its ID holds when,
so its drawer holds the ID alone.

`library/2026-09.org`, a page tagged `project`, with a field and a task under it:

```org
* Mercury  :project:
:PROPERTIES:
:ID: 5b0c…
:CREATED: [2026-09-20 Sun 16:40]
:UPDATED: [2026-09-27 Sun 11:05]
:END:
A launch planned for the spring.
** Properties
:PROPERTIES:
:KIND: properties
:END:
*** [[id:4d2e…][estado]]
**** [[id:9e1a…][activo]]
** TODO Draft the brief
:PROPERTIES: …
```

`calendar/2026-09.org`:

```org
:PROPERTIES: …
#+title: 2026-09 September
* 2026-09-25 Friday
:PROPERTIES: …
** Call Rafael about [[id:5b0c…][Mercury]]
:PROPERTIES: …
```

`tags.org` holds each tag with its `Fields` (`*** [[ref:3f2d…][estado]]`
under `** Fields`, whose drawer says `:KIND: fields`) and `properties.org`
each definition (`* estado`, its drawer with `:MULTI: false`,
`:VALUES: fixed`, then its `** Options`). `:PROPERTIES: …` stands for a
drawer like the one under Projects; a month's and a day's hold `:ID:` alone,
with no times. The headings with no drawer,
`** [[id:5b0c…][Mercury]]` under Projects and the `Fields` binding, are
placement lines (§7.1).

**The layout.** Each of Root's anchors, each year and each month starts a
file named for it. The file's top holds the node's own lines: its drawer,
which Org reads as the file's own properties, then its heading's text as
`#+title:`, then its planning line and its note; its children follow as
level-1 headings, and a heading's level is its depth under that node.
The Calendar, the Library and a year have a file of their own
(`calendar.org`, `library.org`, `calendar/2026.org`) only while it says
something a load wouldn't make anyway, such as a note (EA12c): their ids are
fixed or their date's, their times say nothing, and a load makes them where
no file holds them, the Calendar and the Library dated by Home, a year by
its first day. The Library's view is no file's: it lives in
`.aleph/settings.json`, Created, newest first, until you change it. A Library month is no node: it holds the pages whose `:CREATED:`
falls in that month in the workspace's home zone, each at level 1, oldest first; a page
keeps its file, since its making never changes. Root has no file: the
folder is Root, and a load makes it with its fixed id and Home's times. A
row Root holds beside its anchors is written at the end of `home.org`.
Lines before `home.org`'s drawer (a `#+startup:`) are the workspace's
preamble, kept and written back first. A file with nothing left in it goes:
a month whose days all emptied, a Library month whose pages all left. Each
file ends with a newline; blank lines appear only inside notes. A load reads
the files joined into one text, in this order: Home, the Library's months,
the Calendar's years and months, Tags, Properties, Favorites. A heading
found a second time, in a file read later, is a copy. Files the layout
doesn't name are left out, and named (§3.2).

**A heading** is `{stars} {TODO |DONE }{text}{  :tag1:tag2:}`: one space after
the stars (an empty row is `*** ` with its trailing space), an optional task
keyword, the text, then tags after exactly two spaces, sorted. Tag names
allow letters, digits, `_`, `@`, `#` and `%`. The reader takes tags after one
space too, as Org does, when every name in the run is a tag name. Spaces the
text ends in are its own: a row saved with the caret after a space keeps it,
and a load reads it back (2026-11-14). A heading that is one link and spaces
loads as the link alone, as a save stores it.

**The planning line** sits directly under the heading: `CLOSED: [YYYY-MM-DD
Dow HH:MM]` in the home zone on a done task, then any `SCHEDULED: <…>` and
`DEADLINE: <…>`, kept as written.

**The drawer**, in a fixed key order:

```
:PROPERTIES:
:ID: <uuid>
:CREATED: [YYYY-MM-DD Dow HH:MM]        the home zone
:UPDATED: [YYYY-MM-DD Dow HH:MM]        the last edit, the home zone
:ALIASES: marta "Marta T."              its other names, org-roam's quoting
:ORIGIN: mcp Claude, edited             where it came from, when not typed in Aleph
:CHANGED_BY: Claude                     the app that changed it since your last edit
:MADE_AT: [[id:<uuid>]]                 the place it was made in
:GEO: 38.7486,-9.1452                   a place's coordinates
:RADIUS: 1000                           a place's radius, in meters
:QUIET: t                               a place of yours whose notes record nothing
:KIND: search|code|quote|trail|fields|template|options|value
:QUERY: <one-line JSON>                 search nodes
:FROM: [[id:<uuid>][X]]                 a trail's question (§11.15)
:TO: [[id:<uuid>][Y]]
:SORT: text|created|edited|field <key> [desc]   a list's sort (§11.16)
:GROUP: field <key>                     a list's groups
:FILTER: hide-done                      done tasks hidden
:FILTER_QUERY: <one-line JSON>                 a list's filter, as :QUERY: holds one
:SHOW: path, field <key>, …|none        what a list's rows show, when not the default
:TEMPLATE_TAG: <tag>                    template copies
:TEMPLATE_SOURCE: <uuid>                template copies
:REQUIRED: <key> <key>                  Fields containers
:HIDDEN: <key> <key>                    tag fields hidden on this block
:TEMPLATE_DELETED: [[id:…][…]] …         its tags' Template rows taken out of it
:<key>: <value>                         one line per value
:LAST_REPEAT: [YYYY-MM-DD Dow HH:MM]    a repeating task's last tick, the home zone
:END:
```

A property definition's drawer holds `:ID:`, `:CREATED:`, `:UPDATED:`,
and `:TYPE:`, `:MULTI:`, `:SET_BY:`, `:VALUES: fixed`, `:SUGGEST: false`,
`:DEFAULT:` and `:DATE_SHOW:` only when they differ from the defaults. The
reserved keys are `ID CREATED UPDATED ALIASES ORIGIN CHANGED_BY MADE_AT GEO RADIUS QUIET TYPE MULTI
REQUIRED HIDDEN VALUES SUGGEST DEFAULT SET_BY DATE_SHOW LAST_REPEAT KIND
QUERY FROM TO SORT GROUP FILTER FILTER_QUERY TEMPLATE_TAG TEMPLATE_SOURCE`, and a tag's `COLOR EXTENDS CHILDREN TASK
TASK_FIELD TASK_DONE TASK_TODO CLIPPINGS`, case-sensitive. `:ALIASES:` separates names
by spaces and quotes a name holding whitespace, `"` or `\`, escaping those
two, as org-roam writes `:ROAM_ALIASES:`. The two times read in four
forms (with or without the time, RFC 3339, epoch milliseconds) and are
written in the first. Every time in the files is a moment, written on the
clock of the workspace's home zone (2026-11-04,
`docs/plans/home-time-zone.md`): `timeZone` in `.aleph/settings.json`,
which an open sets to the Mac's zone when the folder records none. A trip
rewrites nothing: abroad, Aleph shows each time in the Mac's zone, and the
file keeps the home zone's. Nothing in Settings shows the zone yet. A
`:CREATED:` written in UTC before 2026-09-29 reads in the home zone,
shifted once by the UTC offset.

**Every block heading carries a drawer**, since 2026-09-29
(`docs/plans/row-ids-and-times.md`): plain rows, tag blocks, calendar years,
months and days, containers, definitions and anchors. A heading typed in
Emacs with no drawer loads with a fresh `:ID:`, and the next save writes its
drawer; with no `:CREATED:`, it takes the date of the calendar day above it,
at midnight, or the time of that load. A second heading carrying an `:ID:`
already loaded, which only an edit outside Aleph makes (a subtree copied in
Emacs), loads as a copy with a fresh ID. `CLAUDE.md` holds the rules.

**A note** is the body text under a heading, after its drawer and before its
children. A line that would read as structure (`* …`, `:PROPERTIES:`, a
planning keyword) gets Org's comma escape. Notes are written with LF line
endings, no trailing spaces, and no blank lines at either end.

**Inline markup** in a heading's text is Org's: `~code~` (or `=verbatim=`
as Emacs wrote it), `*bold*`, `/italic/`, `_underline_` and `+strike+`,
nested as Org nests them, read and written by Org's rule for markers; a
zero-width space is Org's escape where the rule would read the text
otherwise (§5.2).

**Links:**

- **Inline**: `[[id:<uuid>][<label>]]`. A `]` that would close the label gets
  a zero-width space after it.
- **Placement lines**: a heading with no drawer whose whole text is one link
  is a placement of the linked node: `[[id:…]]` for the node's own,
  `[[ref:…]]` for a reference placement (§7.1). It loads as a placement only
  when it has no note, task keyword, planning line or children; otherwise it
  is a block of its own holding the link. Aleph writes the node's name as its
  label. One typed with no label, `[[id:…]]` alone, loads the same, and the
  next save writes the name in (2026-11-26).
- **Dates**: `[[id:<day-uuid>][Friday, 25 September]]` in text. A date
  property's value is an active Org timestamp, which Emacs's agenda reads:
  `:hora: <2026-09-25 Fri>`, `<2026-10-08 Thu 14:00-15:30>`, and a range
  across days as two joined by `--`. A day link written there before
  2026-10-09 is rewritten as the day's stamp at the next load.

**Property values.** The key is the definition's drawer key: the slug of its
name (lower case, separators collapsed to `_`); `slug@<the start of the id>`
when two names share a slug, as much of the id as tells it from the others',
8 characters at least (a UUIDv7 starts with its time, so two made within a
minute share their first 8; 2026-11-07), and when the slug is a key Org gives a
meaning or one of Aleph's own, in any case, since Org compares keys without
case (`org-special-properties`, `org-default-properties`, Effort; 2026-10-11);
`prop@<uuid>` for a name that won't slug. Ad-hoc keys are written as found. A value line is a link (a reference
value), or text holding pills, written whole. A field's later values are
written `:key+:`, as Org adds to a property; a repeated key, plain or `+`, is a
multi-valued field. Older files with several links space-joined on one line
read back as several values.

**The anchors' files:**

- **Home**, `home.org`: the user's outline.
- **Library**: filed nodes, in full (§7.2), each page in `library/` by the
  month it was made.
- **Calendar**: a file per month (`calendar/2026-09.org`, its days at level
  1, `* 2026-09-25 Friday`), Org's datetree names, in date order; a year has
  no file while it says nothing of its own, a month with nothing in it has
  no file, and a day with nothing in it isn't written.
  A row goes in a day: a move or a place straight under the Calendar, a year
  or a month is refused, a date's heading can't be retyped, and a year, a
  month or a day can't move from its place.
- **Tags**, `tags.org`: one heading per tag, holding its `Fields`
  (bindings as `[[ref:<definition>][name]]`, with `:REQUIRED:`) and its
  `Template`.
- **Properties**, `properties.org`: one heading per definition, written
  from the index, with its note, its `Options` container and any other
  content.
- **Favorites**, `favorites.org`: pins, as placement lines.

**Read from older files, and no longer written**: level-1 `* Tags` and
`* Properties`, and anchors in the wrong place (moved to their parent with
their subtrees). These go as
`docs/plans/no-legacy-paths.md` is worked through: Aleph keeps no reader
for what an older build wrote.

**Repairs at load.** Loading runs a fixed sequence of repair passes: blocks
present in the file come out of the trash; each tag gets its Fields, and
a heading typed under a tag goes into its Template; templates reach every
tagged block; link
targets with no heading are rebuilt; duplicate placements collapse; schema
and calendar blocks leave the Library; the calendar is sorted; and the
Library's filing is reconciled. Each one is idempotent. They run on a
rebuild alone: an open that keeps the index (§3.2) runs passes 5 to 7 on
what the last write left out, and settles field sources.

### 18.2 The SQLite Index (Derived)

`index.db` in the workspace's folder under `workspaces/` in the user-data
directory, opened by better-sqlite3 in WAL mode, with a second read-only
connection for the org writer. Each workspace keeps its own (§4.2).

| Table | Holds |
|---|---|
| `blocks` | `id`, `content`, `note`, `kind`, `task_state`, `closed_at`, `planning`, `template_tag`, `template_source_id`, `code_header`, `aliases` (a JSON array, NULL for none), `created_at`, `updated_at`, and `type`, what the text holds (`date`, `link`, `number`, or NULL), written by triggers whenever the text is (FD3) |
| `placements` | `id`, `block_id`, `parent_id` (a block), `position` (TEXT), `is_reference`, `created_at`; one per block and parent |
| `block_tags` | `block_id`, `tag` (the name) |
| `block_properties` | one row per block and field holding a value (an empty field is read from the block's tags): `key`, `property_id`, `source` (`tag` when a tag of the block binds it at the last load or open, `adhoc` otherwise) |
| `block_hidden_fields` | `block_id`, `property_id`: tag fields × hid on one block, written as `:HIDDEN:` |
| `block_template_declines` | `block_id`, `source_id`: a row of a tag's Template whose copy you took out of the block, written as `:TEMPLATE_DELETED:` (v39) |
| `block_property_values` | the values of a block property, in order, each with its `ref_block_id` |
| `property_definitions` | `id` (the definition's block), `type`, `multi`, `values_mode`, `suggest_saved` |
| `tag_properties` | `tag`, `property_id`, `position`, `required`: derived from each tag's `Fields` |
| `block_search_queries` | a search node's query JSON |
| `block_views` | a list's view: its sort, its group's field, whether it hides done tasks (V1) |
| `search_words` | the one full-text index (S5, v18): FTS5 holding no copy of the text, each row's words as the search rule cuts them in three columns (text as it shows, other names, note), with entries for one- and two-letter beginnings; kept by triggers that call `aleph_search_text`, `aleph_search_names` and `aleph_search_note` (at rest through a load, which fills it, and a template broadcast, which indexes its rows in bulk). `search_dictionary`, `fts5vocab` over it, lists its words by column, for a typo's neighbours and a word held inside another |
| `block_links` | every link a block's text, a value's text and a search node's query name, by target: `[[id:]]`, `[[ref:]]`, `[[file:]]` and the query's names, with whether the text is that one link whole (a stand-in, a file node); kept by triggers that call `aleph_links` and `aleph_query_targets`, which every connection that writes the index registers. Who links to a block is a lookup in it (EA5) |
| `org_preamble` | the lines before the first heading |
| `trash` | trashed block IDs and when, and for a row held with a trashed block, that block (`root_id`); their rows stay across opens, and a rebuild loads them from `.aleph/trash.org` (EA4, §8.1) |
| `graph_node_positions` | graph layout; survives the rebuild |
| `org_files` | each file the last writes put in the folder, by its path: its git blob id, size and time (EA12a); an open whose listing matches them reads no file |
| `org_file_state` | the last write: a hash over the files' records, their size, the time, the build, and whether the index changed since (P1) |
| `org_unwritten` | the blocks the last write left out of the org files and the trash file, dropped at the next open (P1, EA4) |

**The schema** starts from one baseline (`electron/main/db/schema.ts`,
2026-10-13), which replaced the 47 development migrations: an empty index
is made from it whole. Its version is SQLite's `user_version`, the baseline
1. A schema change from there is a migration at the end of the list in
`electron/main/db/migrations/index.ts`, forward-only. An index at a version
the build can't upgrade (one from before the baseline, or from a newer
build) is rebuilt from the files and the trash file, keeping graph positions
and image widths. A kept index outlives a new build whose load builds what the
last one did (EA11), so a migration carries the index's rows forward, or raises
the load's version.

### 18.3 Special Block IDs

| Anchor | ID | Parent |
|---|---|---|
| Root | `00000000-0000-0000-0000-000000000001` | none |
| Library | `…000002` | Root |
| Calendar | `…000003` | Root |
| Tags | `…000004` | Root |
| Properties | `…000005` | Root |
| Favorites | `…000006` | Root |
| Home | `…000008` | Root, first |

The constants live in `packages/shared/src/constants/index.ts`. Every
workspace shares them.

### 18.4 Positions

Sibling order in the index is a TEXT key from the `fractional-indexing`
package, compared bytewise, so a move writes one row. At load, keys come
from heading sequence (`a0`…`a9`, `b00`…`b99`, …). Positions are never
written to the file: heading order is the truth.

### 18.5 Published Graph Schema (phase 3)

Stored by the instance server. PostgreSQL for hosted deployments, and maybe
SQLite for self-hosted ones (stage N3 decides). The starting point:

```sql
-- published_blocks: blocks pushed to this instance
CREATE TABLE published_blocks (
  id            TEXT PRIMARY KEY,         -- UUID v4, matches the block's :ID:
  author_pubkey TEXT NOT NULL,            -- ed25519 public key (hex)
  content       TEXT NOT NULL,            -- org syntax block content
  type          TEXT,                     -- reserved
  parent_id     TEXT,                     -- canonical parent (pubkey:uuid or null)
  signature     TEXT NOT NULL,            -- ed25519 signature (hex)
  created_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL
);

-- handles: short name → pubkey, served at /.well-known/aleph.json.
-- An operator may serve a static file instead; the instance verifies
-- publishes by pubkey regardless.
CREATE TABLE handles (
  name          TEXT PRIMARY KEY,         -- e.g. "alice"
  pubkey        TEXT NOT NULL UNIQUE,     -- ed25519 public key (hex)
  created_at    TIMESTAMPTZ NOT NULL
);
```

Typed property values join the signed canonical JSON (stage N2), and the
schema grows with phases 4 and 5.

### 18.6 Indexes

Placements by block and by parent, with a unique pair; tags by block and by
name; block properties by block and by definition, unique per block and key;
values by property and by referenced block, unique per property and
position; tag properties by tag; trash by date; blocks by last edit; and the
FTS5 table with its three triggers.

---

## 19. Open Questions & Deferred Decisions

**Settled:**

| Topic | Decision |
|---|---|
| Desktop framework | Electron (2026-09-11) |
| Block ID format | UUID v4, on every block heading (2026-09-29) |
| Canonical store | One org file per workspace |
| Local index | SQLite through better-sqlite3, one per workspace, rebuilt in place when the file changes outside Aleph (LR1, 2026-10-19) |
| Org parser and serializer | Hand-written, in `packages/org` |
| Block editor | A plain contenteditable per row |
| Location model | Blocks and placements, with reference placements |
| Undo | A command log over the data service, per session |
| Graph library | cosmos.gl's layout on the GPU and d3-force's for a neighbourhood (EA14d), drawn by Aleph's own WebGL2 |
| Multi-workspace | Several workspaces, one open at a time |
| Identity model, handle resolution, address forms, signing | Decided in Draft 17; built in phase 3 |
| Author in private blocks | None |
| Mobile | A native SwiftUI iPhone app that reads the graph and captures into today (phase 2) |
| Semantic search | Local embeddings, hybrid with keywords, no vector database at first (phase 1) |
| Licence | GPL-3.0-or-later |
| History (versioning) | Git, one repo per workspace in app data, never shown to the user (2026-10-05) |
| Embed modes and clones | A clone stays the node; pinned and watched apply to remote embeds and to copies that remember their source (2026-10-05) |
| Typed links | Fields of type Search result (2026-10-05); since 2026-11-24, Free fields whose Values are Nodes |

**Open:**

| Topic | Where it gets decided |
|---|---|
| Key storage (passphrase or Keychain) | Phase 3, N1 |
| Instance DB split, migration tool, file storage | Phase 3, N3 |
| Key backup and recovery; keys across devices | Phase 3 and later |
| What `parent_id` means for a block in several places | Phase 3, N2 |
| What the org files mean for shared blocks (the CRDT is Loro, EA7) | Phase 4 |
| The federation protocol, JSON-LD, the open format spec | Phase 5 |
| AI | Undecided (§16) |
| Virtualisation library, and how much is virtualized | Decided 2026-10-09: the page's top-level rows, with `@tanstack/react-virtual` (VZ1, `docs/plans/virtualization.md`) |
| Functions, archival export | Unscheduled |
| Which git, when it commits, what it tracks | With versioning (`archive/roadmap-shipped.md`, Versioning and history) |
| Live reload of outside edits; a single-instance lock | `TASKS.md` |
| Block-level types; ad-hoc keys on any block and in search | `TASKS.md` |
| Aleph-managed sync | In no phase |
| aleph-mode (a headless Emacs client) | A community target |
| Contextual per-instance children | Not yet designed |
| Notifications | With versioning |
