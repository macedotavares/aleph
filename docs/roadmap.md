# Aleph Roadmap

The program-level plan: the phases ahead, in what order, and why. It
complements `spec.md` (the *what*) and the backlog, the issues of
`macedotavares/aleph-backlog` since 2026-12-02 (every bug, idea and queued
item; the user writes in the Inbox under 🔘 Aleph › ✅ Tasks, in Aleph). This file
holds no item lists. Shipped write-ups are archived verbatim in
[`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md).

## Aims

In the author's words, 2026-10-25:

> I wanted Aleph to be closer to what Vannevar Bush and Ted Nelson
> envisioned than any other tool-for-thought (namely Notion, Obsidian,
> Logseq, Tana… or the www for that matter). And i want it open, federated
> and free. Ward Cunningham and Dave Winer are also big influences as you
> can imagine.

## Dependable ideas

The author's brief of 2026-10-19, "Feature Brief: Dependable Ideas", kept
in the workspace beside its backlog item (`assets/dependency-brief.md`).
Its idea: a block you can depend on. Aleph knows what a block rests on, where
it came from, and whether anything it rests on has changed since you last
looked, as code knows its dependencies. Its rules: a dependency is derived
from the links and clones already there, and nobody declares one; the payoff shows
without being asked for; and it earns its place on material from outside
your own head (clippings, imports, other people's blocks, text an AI app
wrote). Its test: if its first three steps don't help one person on their
own graph, the network steps wait.

Each of its steps, mapped onto the phases (2026-11-14):

| Brief | What it asks | Phase | State |
|---|---|---|---|
| 1. Derived dependencies | What a block rests on and what rests on it, with no setup | 1 | Built in part. Links, clones and field values are edges in the index; References lists what names a node; the search criteria Links to and Linked from list either way; TQ's edge reader (`services/trail-graph.ts`) walks link, clone, field and parent edges. New: a "rests on" list beside References, and the transitive query (everything X rests on). |
| 2. Where a block came from | An origin on every block that wasn't typed in Aleph, kept in its drawer, and a search over it | 1 | Planned: F6, `:ORIGIN:`, with the MCP and the API (the author's answers of 2026-11-14). An MCP app's writes carry the app's name; AI inside Aleph stays out, so no provider stamps one. A PDF clipping names its source already (`:NOTER_DOCUMENT:`); Keep page (planned) names its page's address. |
| 3. Passive staleness | A quiet mark on a block when something it rests on changed since you looked, a "reviewed" mark that clears it, a search node listing them | 1 | New. Its history is there: H1 and H2 keep every version of a node. Where "reviewed" lives in the file, and what change counts, are the brief's open questions 2 and 3. |
| 4. Pinned and watched embeds | An embed frozen at a version, or live with a mark when its source changes | 3 | Planned: F1. Locally, a copy that remembers its source (Outliner, with F1 and F3). Its prerequisite, versioning, is built (H1, H2). |
| 5. The network | Who builds on a published block; forks that track their source; pinned and watched embeds of other people's blocks | 3 and 5 | Planned: F2 (phase 5, Decide first), F3 and F1 (phase 3, Open decisions); remote addresses with N5. |

What it leaves as it is: Related blocks stays a signal of its own
(similarity, RB); typed relations are fields (decided 2026-10-05), so a
field value naming a node is an edge of its own kind, which the Graph's
field lines draw (planned); trails read the same edges (TQ). Its principles
are Aleph's already: the files are the source of truth, and nothing outside
the user's hand changes a block unasked (rule §11). The new rows join no
queue; each becomes a backlog item when the author takes it.

## The plan

Set 2026-09-29. Five phases, in this order:

1. **Local single player.** The desktop app, polished to the standard of an
   Apple Design Award winner, with the features that complete it for one
   person.
2. **A mobile companion.** A slim iPhone app that reads the whole graph and
   adds to it through today's day node.
3. **Publishing, and the first public release.**
4. **Multiplayer.**
5. **The Aleph Federation Network.**

Decided with the plan (2026-09-29):

- Phase 1 ends when the app meets the bar in the author's own daily use.
  Nothing ships to anyone else in it. Amended 2026-10-12, at the author's
  word: a friend tests a private build, to suggest features and catch bugs.
  It is ad-hoc signed and sent by hand as a disk image; Developer ID,
  notarization and auto-update stay in R1.
- The first public release comes with publishing, in phase 3, so the first
  build other people see already has the network half. Signing,
  notarization, auto-update and onboarding move there.
  Amended 2026-11-21, at the author's word: the project's website goes
  public early, as a project page, and the code goes public on GitHub with
  it, to read and to build. Its "how to try Aleph" points at the first
  public release, which keeps the signed downloads, notarization and
  TestFlight; testers come by invitation until then, as the friend's build
  does. The site is planned in `plans/website.md` from the author's brief
  (the Website initiative in the workspace, its text and images in its CMS
  node). The code's history is scanned for secrets before it goes public.
  Amended 2026-12-18, at the author's word: the code goes public before the
  website, in one repository that also holds the releases
  (`plans/public-repository.md`). The old downloads-only repository is
  archived, and the friends' test installs download once by hand.
- "Apple Design Award grade" names the quality bar. There is no plan to
  enter, so distribution stays a direct download with Developer ID signing,
  outside the App Store's sandbox.
- Phase 1 takes four features beside the polish: tag inheritance,
  tag-driven tasks, export, and semantic search. A fifth, the table view in
  search nodes, was parked the same day.
- The phone reads the whole graph, read-only. Its inbox is today's day node.
- The phone never writes the org file. Its captures go to a separate file in
  the same synced folder, and the desktop files them.
- The phone app is native SwiftUI.
- Generative AI is parked. No phase plans it, and the spec keeps §16 as
  undecided.
- **Amended 2026-12-14, at the author's word:** server work (phase 3's N1 to N3
  and what follows, phase 4, phase 5) starts only after every bug fix and
  improvement to current functionality is done. Local single player has to be
  right for the author's own use first, and for other users'. This reverses
  the 2026-11-19 and 2026-12-01 orders that put N1 to N3 and the shared node
  ahead of the local backlog. The backlog's open bugs and improvements to
  existing features rank above every server item (`docs/backlog.md`, Next up).

## Where things stand (2026-12-14)

- **1 — Local single player**: every stage shipped by 2026-12-11. The open work
  is the backlog's bugs and improvements to current functionality, led by the
  Phase 1 exit milestone. Nothing in phases 3 to 5 starts until it is done.
- **2 — Mobile companion**: V2 and M1 to M5 shipped (search over the snapshot);
  M6 to M8 follow phase 4's shared node.
- **3 — Publishing and release**: held until the local backlog is done. Then N1
  to N3 come first, built once for publishing and sharing; N4 to N6 and R1 keep
  their place.
- **4 — Multiplayer**: held. Its first slice, a shared node, follows N3; its
  Decide first is open.
- **5 — Federation**: held. A Decide first list only.

What's next is the backlog's Next up (`docs/backlog.md`). Each stage ships as its
own PR with a planning pass first. **Don't batch stages.**

### Standing invariants

Two promises hold in every phase.

**The same block shows the same affordances on every surface that renders
it.** This has been broken five separate times and found five times, each
time by screenshot; no test caught one. The five: `TagsSection`, `TagView`,
the hoisted title, the value cell's context menu, and a tagged block's
properties pane (which rendered a definition's `Options` container while
hiding its settings rows). Two mechanisms now hold it:
- `packages/desktop/e2e/row-consistency.spec.ts` drives the packaged
  app and asserts a property definition offers the same settings under
  the Properties anchor, hoisted, in a block's properties pane, and
  inside a tag's `Fields` container.
- `listingRow({ editors })` takes the decision as a REQUIRED argument,
  so the compiler asks at every call site. A test only covers the
  surfaces someone remembered; this reaches the one nobody thought of,
  which is always the one that breaks.

When adding a surface that renders blocks, add its case to that spec. That
is the cheapest place to keep this promise. Phase 2's SwiftUI outline is
the first renderer outside that reach, so it gets its own checklist (M3).

**No production path loses data.** Set 2026-09-22, when the Electron port
retired byte-for-byte parity with the Rust. Earlier versions of the org file
carry no weight: a one-way format transition that drops something is
acceptable. A path that can drop something during normal use is a bug. Guard
each one with a test as it is found. `org-sync/tag-schema-roundtrip.test.ts`
is the pattern: four properties covering loader, serializer, a second pass,
and a dangling reference. Phases 2 and 4 put a second writer near the org
file for the first time, and this is the rule they answer to.

---

## Phase 1 — Local single player

**Goal.** The best tool for thought one person has used: every interaction
at the level of Things, iA Writer and the Mac's own apps, and the
single-player feature set complete.

**Exit.** When the Phase 1 exit milestone is closed and two weeks of daily
use have added nothing that loses what you made or breaks a daily gesture
(since 2026-12-13, at the author's word, `docs/plans/phase-1-exit.md`). The
milestone holds the items of five tests: nothing you made is lost, changed
or misplaced; the gestures used every day work; the budgets pass at 100,000
blocks; the full suites pass on main; two weeks of daily use add nothing to
the first two. A new item joins it only if it fails the first or the second.
A million blocks stays the target, measured between stages, outside the
exit. Since 2026-12-14 no server work runs beside the exit: N1 to N3 wait
until the local backlog is done (the plan's amendment of that date). No
release happens in this phase; that is phase 3's.

**Stages, all shipped** by 2026-12-11: U2 to U3c, T7, T9, P1 to P5, S1 to S5,
C1 to C3, TR1 to TR3 (removed in TQ0), H1 and H2, DT1 to DT4, E1, E2, K1, K2,
TV1, ST1, V1, FD, MD1 to MD3, W1 to W3, VZ1, VZ2, LR1, RB1, TQ0 to TQ5, EA1 to
EA15, CH0 to CH4, and FX1 to FX5. Their write-ups, the queue they ran in and its
rationale are in [`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md)
(moved whole on 2026-12-13, with the phase's scope as it stood).

**What is left of it**, beside the exit:
- **VZ3**, rows windowed inside a day
  ([`plans/virtualization.md`](./plans/virtualization.md)). It is local work, so
  it comes before any server stage (2026-12-14); the attempt of 2026-10-19 is
  on the branch `vz3-nested-windows`.
- **RB2**, only if RB1's evaluation asks for it
  ([`plans/related-blocks.md`](./plans/related-blocks.md)).
- **A million blocks**, EA's target: every gesture a quarter second or less,
  measured between stages; what misses it is in the backlog.
- **The ledgers' open findings**, filed as backlog items labelled by ledger
  (since 2026-12-13).
- **Parked**: the table view in search nodes (T8), the blocks between X and Y,
  time travel (H3); the backlog's `parked` label holds each with what brings it
  back.

**The order from here** (reset 2026-12-14, at the author's word; the orders of
2026-11-19 and 2026-12-01 are replaced): first the backlog's bugs and
improvements to current functionality, with the Phase 1 exit milestone and VZ3
among them. Then phase 3's N1 to N3, phase 4's shared node, and phase 2's M6, M7
and M8, which need the shared node.

## Phase 2 — Mobile companion

**Goal.** Aleph in the pocket, kept slim: read any node of the graph, follow
its links, search, and capture into today's day node. The phone edits
nothing else until M7, which makes it an editor as a peer of the CRDT
(2026-10-22, the efficiency refactor's questions 3 and 4).

**Decided (2026-09-29).**
- **The whole graph, read-only.** Browse from Home, the Calendar and the
  Library; follow links and mentions; see tags, fields and notes.
  Reversed for phase 2 on 2026-10-22: the phone edits, as a full peer of
  the CRDT, in M6 and M7, after the efficiency refactor.
- **The inbox is today's day node.** A capture lands under the day it was
  made, the way Tana and Logseq capture. Sorting captures means moving rows
  off the day node, on the desktop.
- **The phone never writes the org file.** It reads the desktop's snapshot
  of the graph from the synced folder (revised 2026-10-14, question 8).
  Captures go to files of their own in the same folder, one per capture
  (question 1), and the desktop files each one under its day. The org file
  keeps a single writer, the sync service has no conflict to resolve, and
  nothing here is thrown away when phase 4 brings its own sync. Holds after
  2026-10-22: the phone writes its CRDT updates to a file of its own, the
  Macs write the org files, and the snapshot retires with M6.
- **Native SwiftUI.** A read-only SwiftUI outline is a second renderer of
  blocks: a documented exception to CLAUDE.md rule §10, kept small because
  it never edits. The JS parser in JavaScriptCore, decided with it, gave way
  to the snapshot on 2026-10-14 (question 8).

**Decide first**: every question answered, the last on 2026-10-22: a capture
is a file of its own in `captures/`, filed by the desktop as it arrives; the
folder is iCloud Drive's and carries everything the user made or chose (V2);
iPhone only, through TestFlight; the graph reaches the phone as a snapshot after
each save until M6; and the phone edits, through its own log as a full peer of
the CRDT (reversed 2026-10-22 from read-only). The answers whole, the notes
from the codebase and V2's write-up are archived.

### Stages

1. **V2, M1 to M4** (✅ shipped 2026-10-20 and 21): the self-contained
   workspace in iCloud Drive, the spike, the desktop's snapshot and filer, read
   and capture. Their write-ups are archived; the plans are
   [`plans/m1-spike.md`](./plans/m1-spike.md),
   [`plans/m2-snapshot-and-captures.md`](./plans/m2-snapshot-and-captures.md),
   [`plans/m3-read.md`](./plans/m3-read.md) and
   [`plans/m4-capture.md`](./plans/m4-capture.md).
2. **M5 — Search**: folded into M6 on 2026-10-22. A keyword search over the
   snapshot shipped 2026-11-20 at the author's word (`SearchWords.swift`, the
   Search page); M6 replaces `SearchIndex.build`.
3. **M6 — The phone a peer** (L–XL, added 2026-10-22). After the efficiency
   refactor: the CRDT document on the phone (EA7 measures it there), the
   phone's store built from it, keyword search in that store, its search
   nodes run there, and the snapshot retired. Its plan settles how the
   phone runs a search node and its clauses by meaning. Its keyword search
   takes S5's rule, held by `packages/shared/fixtures/search-words.json`
   (2026-10-27, [`plans/s5-one-search.md`](./plans/s5-one-search.md)).
   The snapshot's limit goes with it (`SNAPSHOT_MAX_BLOCKS`, 400,000
   blocks, EA15b part 13, 2026-11-28): the check, the marker
   `.aleph/snapshot-stopped.json` and the phone's line about it.
4. **M7 — Editing on the phone** (L, added 2026-10-22). The SwiftUI outline
   edits, and the phone's operations go into its own file in the folder;
   new rows take UUIDv7 ids. Rule §10's exception for the SwiftUI outline
   widens, and M3's checklist with it.
5. **M8 — Device to device** (M–L, added 2026-11-04). Your devices in
   step directly when they share a Wi-Fi, beside the iCloud folder EA13
   syncs through: pairing, encryption, finding each other (Bonjour), and
   the local-network prompts on macOS and iOS. The CRDT merges what arrives
   either way. After M7, when the phone edits and gains most from it (your
   answer to EA13's question 1,
   [`plans/ea13-devices-in-sync.md`](./plans/ea13-devices-in-sync.md)).

---

## Phase 3 — Publishing, and the first public release

Publishing makes a block addressable from outside the workspace: signed by
its author, served at a public URL, and embeddable by other Aleph users
(spec §9). The first public release ships with it. The stages below are the
skeleton from the former Part 2; the phase gets its own planning pass when
it starts.

**Held (2026-12-14, at the author's word):** nothing here starts until every
bug fix and improvement to current functionality is done. The Decide first
questions below (#1607 to #1609) are not asked until then.

### Where it starts

`packages/api` is a one-procedure tRPC skeleton: Express and tRPC with a
`blocks.health` query, no database client, no schema, no auth, no
signatures (the Supabase client and its token-check stub, left from Draft 16,
went on 2026-12-08 with CH3's dead code). `packages/shared` has no signed-block types. The desktop has no
key pair, no publish UI, no tRPC client and no resolver.

### Decide first

Asked on 2026-12-13, from the architecture review of that day:

- **The federation's direction**, before N2 fixes the signed block's format:
  Aleph's own protocol, the AT Protocol's model, or ActivityPub (#1609).
  Phase 5 builds it; the format is fixed here.
- **The instance's public face**: a documented HTTP and JSON API for other
  instances and clients, tRPC for Aleph's own app (#1608), in N3's plan.
- **A week's multiplayer spike** before N1 to N3 are built in full: two apps,
  one shared node, a remote edit landing in the row being typed in (#1607).

### Order

1. Identity (UI: keypair generation flow)
2. Shared signed-block types (no UI, but unblocks the API and the desktop)
3. API rebuild (DB schema, signature verification, write procedures)
4. Desktop publish UX (right-click → Publish, end-to-end smoke)
5. Resolver and remote mentions (cross-workspace block resolution)
6. Tests for the critical paths
7. The release

Each stage is demoable once N4 lands.

### N1 — Identity (M)

**Scope**: an ed25519 key pair generated on first publish, stored encrypted
(passphrase-protected) in the app's data directory.

**Files**:
- New: `packages/desktop/electron/main/identity/`: keygen and the
  at-rest format. Node's `crypto` has ed25519, scrypt and AES-GCM built
  in; Electron's `safeStorage` (the Keychain) is the other option.
- New: an IPC handler in `electron/main/ipc/` and
  `packages/desktop/src/services/identity-service.ts` on the renderer side.
- New: `packages/desktop/src/components/IdentitySetup.tsx`: the first-run
  flow, a passphrase prompt, the public key, and a "back up this file"
  affordance for the key.

**Spec**: §9.3, §14.

### N2 — Shared signed-block types (S)

**Scope**: the canonical-JSON shape that signatures cover. Per spec §9.3,
signed over `{ id, content, type, parent_id, created_at, updated_at }`.

**Files**:
- `packages/shared/src/types/published.ts`: `SignedBlock`, `Signature`,
  `Pubkey`, `Handle`, and the canonical-JSON serializer's signature (the
  function lives in api and desktop; the *contract* is in shared).
- Typed property values must serialize cleanly into this canonical JSON
  (former Part 1, cross-cutting #3). Keep the wire shape on `TypedValue` in
  `packages/shared/src/types/search.ts` and reuse it as the property value
  over the wire, so no parallel published shape grows later.

### N3 — API rebuild (L)

**Scope**: build on the skeleton a real schema and auth-by-signature. Spec §18.5.

**Files**:
- `packages/api/migrations/`: per-version files (CLAUDE.md rule §6).
  Tables: `published_blocks`, `handles`.
- `packages/api/src/services/blocks.ts`: store a signed block, verify its
  signature, return it.
- `packages/api/src/services/handles.ts`: register and resolve handles.
- `packages/api/src/middleware/verify-signature.ts`: every write procedure
  goes through it.
- `packages/api/src/routers/blocks.ts`: `publish`, `unpublish`, `update`,
  `getBlock`, `listByAuthor`.
- `packages/api/src/routers/handles.ts`: `register`, `update`, `lookup`.
- `packages/api/src/well-known.ts`: `GET /.well-known/aleph.json`
  (NIP-05 style).
- `packages/api/src/public-routes.ts`: `GET /@handle/block-uuid`, returning
  HTML and JSON.

**Decision points**:
- Postgres for hosted, SQLite for self-hosted. Pick a migration tool that
  supports both, or settle on one and document it.
- Handle pages: content negotiation on the Accept header (recommended), or
  separate routes.

### N4 — Desktop publish UX + tRPC client (M)

**Scope**: right-click a block → Publish. First-time setup of a handle and
an instance. Updates are manual, by an explicit re-push.

**Files**:
- `packages/desktop/src/services/published-data-service.ts`: the tRPC
  client, mirroring the local data service's interface for the remote
  subset, so components and hooks never know which layer they're talking
  to. Whether the client runs in the main process (network kept away from
  the renderer's CSP) is for the planning pass.
- New: `PublishDialog.tsx`, `InstanceSetup.tsx`, a "Published" decoration
  on the row.
- `BlockMenu.tsx` / `BlockContextMenu.tsx`: Publish, Unpublish, Update.

### N5 — Resolver + remote mentions (M)

**Scope**: the `@alice@her-aleph.com/uuid` form. Resolve through the
well-known endpoint, fetch the signed block, render it as a live read-only
embed.

**Files**:
- `packages/desktop/electron/main/services/resolver.ts`: given
  `@handle@domain`, fetch and cache the pubkey from
  `https://domain/.well-known/aleph.json`.
- `packages/desktop/src/hooks/useBlockEditor.ts`: autocomplete handles local
  links today; it gains a path that writes a `pubkey:uuid` reference when
  the user types `@alice@…`.
- A remote block renders through `OutlineItem` with a read-only, remote
  decoration (rule §10), and shows a tombstone when its source is
  unreachable. The old sketch named a separate `RemoteEmbed.tsx`.

### N6 — Tests for the critical paths (M)

Per CLAUDE.md, "Critical Paths That Must Have Tests":
- Publishing and unpublishing
- Block signing and verification (positive and negative)
- Handle resolution (well-known endpoint parsing, malformed inputs
  included)
- Every tRPC procedure that writes to the database

### R1 — The first public release (M)

**Amended 2026-12-17, at the author's word:** Developer ID signing,
notarization and auto-update come ahead of the rest of R1, for colleagues who
test from a public releases repository (`plans/test-releases.md`). Onboarding,
the empty first run and the announcement stay here.

**Amended 2026-12-18, at the author's word:** a Windows installer joins the
test releases on the same page. It is unsigned (no certificate is bought),
built on GitHub's Windows machines from `aleph-releases`, and tested on the
author's PC (`plans/windows-releases.md`, backlog #1685).

**Scope**: what the Electron port deferred "until someone other than the
author needs a build" (`plans/electron-port.md`, D6).
- Developer ID signing and notarization (the Apple Developer Program).
- Auto-update, notify-only first. The zip target was kept for it.
- Onboarding, and a first run that starts from an empty workspace.
- Distribution: a direct download (2026-09-29).
- **Then remove** Clean up's Show in Finder for the files macOS keeps Aleph
  from moving (your word, 2026-11-16). macOS lists on each file in a folder
  it guards (iCloud Drive, Desktop, Documents) the apps it lets change it,
  and an ad-hoc signed build can come to be another app to it: today's
  builds can't move the files the builds of 12 to 21 October brought in.
  Signed, Aleph keeps one identity from build to build, but the switch from
  ad-hoc signing is one more change of identity: remove the button after a
  cleanup on the signed build has taken the files from before it. It is
  `revealFiles` (`electron/main/platform.ts`), `reveal_assets`, and
  `StorageSection`'s refused files; the cleanup that tries every file and
  counts again stays.

**Decide first**: whether the phone app reaches the App Store with this
release, and whether import is part of onboarding. Which gaps a switcher
needs on day one was decided 2026-10-08: the list below.

### Waiting for this phase

From the decision round of 2026-10-08 and 09 (each entry's answers are in
`TASKS.md`):
- **Import** from Obsidian, Tana, Workflowy and Notion, and with it
  **export** (X1, below), the onboarding pair.
- **The duplicates clean-up** and **ad-hoc keys**, which import needs: a
  Tana or Workflowy import brings duplicates in bulk, and an Obsidian
  note's frontmatter is a set of ad-hoc keys.
- **Block styles** (headings, quotes, dividers, callouts) and **UI
  translation** (Portuguese and French first). Icons on nodes and tags
  moved to phase 1 on 2026-11-25 at the author's word, planned once with
  page banners.
- **A copy that remembers its source**, designed once with F1's pinned
  embeds and F3's forks (Open decisions, below).

X1 was deferred from phase 1 on 2026-09-30 at the author's word ("Defer
this") and moved here on 2026-10-08. It was queued after the tag stages so
the Markdown and OPML exports meet the tag layer's final shape (inherited
fields, task status) the first time, which still holds. Its write-up:

  **X1 — Export (S–M)**

  Spec §15.2: on demand, any block or subtree, to org, Markdown
  (Obsidian-flavoured), OPML and HTML. The org file itself stays the complete
  export (§15.1).

  **Decide first** (the planning pass):
  - What each construct becomes in each format: clones, mentions and pills,
    tags, fields and their values, notes, tasks and their state, date links,
    and search nodes (their query, or their results at export time).
  - Where it starts (the block menu, a selection's actions) and where it goes
    (a file, the clipboard).
  - Whether an org export of a subtree carries the drawers its links need, so
    it opens whole in another workspace.

  Import (from Obsidian, Tana, Workflowy and Notion) is the reverse, and
  waits for this phase with it.

### Open decisions (when the phase begins)

- Storage backend split (Postgres vs SQLite for hosted vs self-hosted).
- File storage for images and files (instance-local vs S3-compatible).
- Migration tool (`node-pg-migrate` or `kysely` recommended).
- Recovery for a lost passphrase: later, per spec §14.
- **Embed modes** (F1, 2026-10-05, `archive/roadmap-shipped.md`, Beyond the other tools):
  a remote embed is live, as N5 plans, or pinned to a signed version, or
  watched: pinned, with a mark when the source changes and its diff to
  accept or ignore. In N5, or a stage after it. A pinned version is a signed
  block, verifiable after its instance is gone, and §8.5's detached embeds
  need the embedder to hold a copy anyway.
- **Copies that remember their source** (F3, 2026-10-05): §9.4's deep,
  detached copy records where it came from (`pubkey:uuid` and the version),
  so it can pull the author's later changes or part ways for good. Its local
  half is a `TASKS.md` entry (Outliner), and a pinned remote embed is the
  same copy, so the three get one design. The merge model: accept or refuse
  a diff per block, or a three-way merge. And what a copy shows when its
  source is unpublished.
- **Provenance on the wire** (F6): whether a published block carries its
  `:ORIGIN:`, or N2's canonical JSON leaves it out.
- **Published trails** (F5, 2026-10-07, [`archive/trails.md`](./archive/trails.md)):
  a trail through private stops needs a public stand-in for each before it
  publishes, since a gap tells a reader nothing. Its stops are live, or
  pinned to a version with F1's embed modes, so the argument holds when a
  source changes. It reads on the plain web with previous and next, for
  readers without Aleph. Within one instance, a stop's author sees "on a
  trail by @…".

### Effort estimate (Claude-Code-paced)

| Bucket | Effort |
|---|---|
| N1 — Identity | M |
| N2 — Shared signed-block types | S |
| N3 — API rebuild | L |
| N4 — Desktop publish UX | M |
| N5 — Resolver + remote mentions | M |
| N6 — Critical-path tests | M |
| R1 — Release | M |
| Polish, error states, network UX | S–M |

Net: a focused multi-week push in Claude-Code time. Nothing requires undoing
what's built.

---

## Phase 4 — Multiplayer

**Goal**: two or more people editing the same blocks. Spec §9.6 names the
mechanism, a CRDT (Yjs or Automerge), and nothing more is planned.

**Held, 2026-12-14, at the author's word:** the slice below starts only after
every bug fix and improvement to current functionality is done, which replaces
the 2026-11-19 move ahead.

**Moved ahead, 2026-11-19, at the author's word (timing replaced by the hold
above).** The first slice started once EA15 ships (and, since 2026-12-01,
phase 1's FX), ahead of phase 2's M6 to M8 and VZ3: someone signed in to
an Aleph instance shares a node's link with someone who has an account
there, and both edit it live, the same node in both apps. Its bar is the
author's: top-tier from the start, Google Docs level, with Workflowy the
closer model (a shared node lands in the other person's tree and is one
node in two outlines). That means a shared row's text merged by character,
another person's edit landing in the row you type in with your caret held,
their carets and who is here shown, and changes arriving in a few hundred
milliseconds. Phase 3's N1 to N3 (identity, the shared types, the server)
come first, built once for publishing and sharing; N4, N5, N6 and R1 keep
their place in phase 3. Claude's estimate (2026-11-19, Claude-Code-paced):
four to six weeks of sessions after EA15, the planning pass's answers
moving it most. Three constraints from that estimate: the account is
phase 3's key pair with a handle, never a second identity; a shared node
is a Loro document of its own, since the workspace's buckets mix it with
private blocks; and text merged by character stays inside shared nodes,
since EA7 measured its cost per block. The questions below, with the ones
the scenario raises (what the other person sees of a tag, a field value or
a mention that points outside the shared node, and what a formula reading
a block outside it shows; where the node lands in
their files; edit and view grants; whether the server can read the
content; where the instance runs; rule §11's amendment), are the planning
pass's.

### Decide first

- **What is shared**: a subtree its owner invites others into, a published
  block with edit grants (§9.4 lists edit sharing and per-user grants as
  later work), or a whole workspace?
- **What the org file means for a shared subtree.** The org file is the
  only source of truth today (CLAUDE.md's first rule). A CRDT holding a
  shared subtree is a second one. Either the org file becomes a projection
  of it on each collaborator's disk, or shared subtrees live outside the org
  file. Either answer amends that rule, so it gets its own decision.
  **Answered for your own devices, 2026-10-22**: a CRDT holds the truth and
  the org files are its projection (EA13). **Answered for a shared node,
  2026-12-13** (`docs/plans/source-of-truth.md`, `docs/engine.md`, Where the
  truth lives): its own document is its record, each member's files hold a
  projection of it, and an edit to that projection in Emacs enters through
  the member's writer as any outside edit does. What that answer leaves
  open is the five questions below.
- **Where a shared node lands in each member's files**: under the node
  that places it, where the member's Emacs edits and the projection's
  writes meet in one file, or in a file of its own (`shared/<id>.org`).
- **What a member keeps on leaving**, or when access is taken away: a
  private copy, or nothing.
- **Whether the server can read the content.** If it can't, it stores
  encrypted operations it can't compact or serve, and the members compact.
- **Whose History holds a shared node's versions**: each member's, from
  their projection, or the shared document's own history.
- **A pending edit.** An edit lives in a member's document until it reaches
  the server (point 4 of Where the truth lives, per member). The share's
  indicator shows that state ("not yet sent"), so no one takes their files
  for the latest.
- **The author's own devices.** Whether the same machinery becomes sync
  between the author's devices, retiring phase 2's capture files, or the
  capture files stay as the offline path. `TASKS.md`'s "Sync between your
  own devices" waits for this phase (2026-10-08). **Answered 2026-10-22**:
  the same machinery, built in EA13; the capture files fold into the
  phone's own log (M6, M7).
- **Yjs or Automerge.** **Loro, 2026-10-22**, pending EA7's measure at a
  million blocks, with Automerge measured beside it if Loro misses.
  **Loro in buckets, 2026-10-25**, after the measure: one document of a
  million blocks held 1 to 2.4 GB, and Automerge twice that.
- **Where changes travel**: through the publishing instance
  (`packages/api`), peer to peer, or a relay. CLAUDE.md rule §9 (no
  server-side in-memory shared state) binds any relay.
- **Identity and permission**: collaborators are public keys (phase 3), and
  a grant is a signed statement.
- **Undo with a second author.** The history is a command log over the data
  service today; it has to learn which steps are whose.

---

## Phase 5 — The Aleph Federation Network

**Goal**: every workspace a node in an open network of addressable blocks
(spec §1.3). The groundwork is in the spec: three-form addresses,
well-known resolution and signed blocks (§9.3, §17.3, §17.4), and browsing
and search across workspaces (§9.5).

### Decide first

- **The protocol**: Aleph's own between instances, interop with
  ActivityPub or the AT Protocol, or Aleph's own with a bridge.
- **Discovery and search across instances**: `@alice@…` browsing, and
  search over a workspace the user doesn't know.
- **Caching and replication** of other authors' blocks: how long, how
  verified, and how a tombstone travels.
- **Key migration and handle moves** (§9.3).
- **The wire format**: plain JSON now, JSON-LD later (§17.3), and the open
  block format spec.
- **What `aleph.so` hosts**, beside instances anyone runs with
  `packages/api` under Docker Compose (§17.1).
- **Backlinks across the network** (F2, 2026-10-05, Xanadu's idea): an
  author sees who embeds or links their published blocks. A private
  workspace has no server (§9.1), so a reference registers when the block
  holding it is published. Webmention (W3C) is the standard for this, and
  whether Aleph speaks it goes with the protocol above. Consent and abuse:
  whether an author can hide or refuse an inbound reference, and the spam
  model. Within one instance, backlinks could come with phase 3. §8.5's
  restore "notifies embedders", so the detached-embed flow needs this
  first.
- **Trails between workspaces** (F5, 2026-10-07, Bush's trail passed to a
  friend "there to be linked into the more general trail"): a trail you take
  in lands on the nodes you already hold, by address for published blocks
  and by a standard key for outside sources (URL, DOI, ISBN), so your notes
  on a stop meet the sender's trail where it arrives. Following a trail's
  author: their new stops arrive as changes you approve (F3, rule §11).

---

## Unscheduled

In the spec, in no phase yet (2026-09-29; what joined a phase since is archived,
with versioning's design and the comparisons with other tools of 2026-10-05 and 07):
- The detached-embed flow (§8.5), with publishing.
- Functions' scripts and buttons (§6.8); formulas shipped in phase 1 (FX).
- Archival export (§15.3).
- **AI (§16): undecided, parked 2026-09-29.** No phase plans generative
  features.
- The decisions settled before 2026-12-13 are in
  [`archive/decisions.md`](./archive/decisions.md), kept so they aren't
  relitigated.

---

## Cross-roadmap conventions

- Every stage ships as its own PR. Don't batch.
- Every schema change is a new migration file (CLAUDE.md rule §6),
  forward-only.
- Shared types first (CLAUDE.md rule §3), service second, hook and UI
  last.
- A phase's or stage's "Decide first" questions are answered before its
  code starts.
- Mark stages here `(✅ shipped <date>)` as they land, in the same commit
  as the implementation. Move a shipped stage's write-up to
  `archive/roadmap-shipped.md` and leave its one-line row here.
- **Before a phase ships, the Windows and Linux builds run** (the Ports
  workflow, `.github/workflows/ports.yml`, by hand, never on push; your
  answers of 2026-11-14), so a Mac-only call fails there first. What is the
  Mac's alone lives in `electron/main/platform.ts` and `src/lib/platform.ts`,
  keys are read by role (`isModKey`: Cmd on the Mac, Ctrl elsewhere), and
  what a phone reads and writes is `docs/formats/snapshot-and-captures.md`.
- **Aleph's version moves with the stages** (the user's answers of
  2026-11-14): `0.phase.stage` until the first public release, which is
  `1.0`, held in the repo's root `package.json` alone, which the desktop
  build (`packages/desktop/scripts/aleph-version.mjs`) and the phone's
  (its Version build phase) read, each adding the build's count of commits
  and its commit: "0.1.65 (1720 · 1b7aac98)", shown in Settings › About,
  macOS's About panel and the phone's root list. The commit that ships a
  stage raises the stage; a phase's first stage raises the phase and sets
  the stage to 1. That commit gets a local tag, `v0.phase.stage`, pushed
  with the rest when the author says. The stage is the count of stages the
  roadmap and its archive mark shipped under the phase, each ID once: 65
  for phase 1 on 2026-11-14.
- **The verification template** for a stage that changes what the files
  hold (T and X stages):
  - **Round-trip test**: edit via UI → org file matches expected text →
    reload app → SQLite rebuild from org → state preserved.
  - **Search test**: at least one search-node query exercising the new
    capability.
  - **References test**: where applicable, the References section reflects
    the new property values correctly.
- Items (bugs, ideas, small fixes) live in the issues of
  `macedotavares/aleph-backlog` (`docs/backlog.md`). A stage names the items
  it takes; the Next Up issue lists them.
- When picking up a stage, plan it in `docs/plans/<stage-name>.md` before
  coding. The plan is for that PR; this roadmap is for the program.
