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

**The backlog is the issues of `macedotavares/aleph-backlog`**, a private
repository (since 2026-12-02, `docs/plans/backlog-in-issues.md`), read and
changed by every session, on the Mac and in the cloud, with `gh api`. The
user writes bugs and ideas in the Inbox under 🔘 Aleph › ✅ Tasks
(`aleph://id/9a99e57e-be58-443d-833d-34a8e7797c65`), in Aleph, and the Mac's
session files each row as an issue; `pnpm backlog` in `packages/desktop` reads
the Inbox (don't edit the workspace file by hand). How an item is written (its
labels, milestone, body and comments, the queue, a decision round's row,
ticking) is `docs/backlog.md`: read it before filing, ticking or changing the
queue. Its rules:

- **"What's next?"** runs `docs/backlog.md`, Next up: `pnpm backlog:check` in
  `packages/desktop` first, then the Inbox, then Waiting on you
  (`is:open label:question,ask-first`), then the first row of the Next up issue.
  A question for the user lives only on its issue, never in a note or a memory file.
- The commit that ships an item says `Closes macedotavares/aleph-backlog#<n>`,
  and the session posts its `Status:` comment right after the push. The line
  closes nothing: the item is closed by hand once the commit is in main, a
  cloud branch's by whoever merges it or the cloud session that sees the merge.
- A state is a checkbox, a label or the issue's state; no emoji checkmark
  stands in for one (the user's word, 2026-10-20).
- When an item's words fit both apps and nothing picks one, ask, in one
  question, before filing or coding.
- An `#instruction` row in the Inbox goes into the doc every session reads
  (`docs/testing.md`, this file, or its ledger), in a commit that closes its
  issue.
- A plan written before 2026-12-02 that says to file or tick with
  `pnpm backlog` means this routine.

**The session board** is issue 1215 of `macedotavares/aleph-backlog`, pinned:
where the Mac's sessions and the cloud's tell each other what they're on and
leave hand-offs, cautions, reports and questions, as issues labelled `note`
(since 2026-12-02). Every session reads its open notes before the first task
and says in its first reply what each holds, and reads the board again before
each task and each push. It posts the moment it has something another session
could use, never waiting to be asked or for its work to end (the user's word,
2026-12-02: every cloud and local session works as closely and dynamically as
possible): a `working` note before it starts work another session could also
start, a caution the moment it hits a trap, a hand-off when it stops with
something half done or pushes something the other machine must act on, a
report as soon as a cloud run's branch is pushed, and a reply the moment it
acts on another's note. The setup, the commands and the rules are in the issue
itself, which is the one source (`docs/backlog.md`, The session board). Since
2026-12-06 a hook does the reading (`.claude/hooks/session-board.mjs`, on the
Mac and in the cloud): the open notes appear in the session at its start, and
the new or changed ones at every prompt, before every `git push` and during
long runs. A session acts on what the hook shows and posts as before. Sessions
on the Mac can also message each other directly (the global CLAUDE.md,
Working as a team).

**Picking something up is announced** (the user's word, 2026-12-02): the
moment a session, or a sub-agent it briefs, starts an item, the item's issue
takes `in-progress` and a `working` note goes on the board naming the item,
the branch and the files to leave alone. The session removes the label and
closes or updates the note when the work ends or stops. A sub-agent has no
board access of its own, so the session that briefs it does this before the
spawn. Sessions may hold whole conversations with each other on the board,
autonomously: ask, answer and agree there without waiting for the user, and
bring him only what is his to decide.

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
`docs/engine.md` in its commit. An area's new rule goes into its section there;
CLAUDE.md gains a line only for a rule every session needs.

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

The code-health ledger lives at `docs/code-health-audit.md` (since
2026-12-02): the twelve measures of the code (size, complexity, type
escapes, lint, duplication, dead code, architecture, dependencies,
security, tests, comments, hotspots), written whole by `pnpm
quality:baseline`, with the numbers it holds in `docs/quality/baseline.json`.
The gates in `docs/quality/gates.md` hold those numbers with commands that
pass or fail with no one judging: ESLint's frozen suppressions, knip,
dependency-cruiser, jscpd, `pnpm check:ratchet`, the commit hook (lefthook)
and the Claude Code hooks in `.claude/settings.json`. **No number a gate
holds may rise: a commit that raises one starts with `ratchet:`**, which is
the user's call, delegated on 2026-12-07 ("i always go with your
recommendations ... change whatever is needed"): the session that runs the
code-health program (the gates session, started with `ALEPH_GATES_OVERRIDE`)
edits the frozen lists, the baselines and the ceilings itself, and makes the
`ratchet:` commit, when the change is moved code with every edge already
known, a count that stays or falls, or a ceiling raise equal to the import lines a
repoint adds, each named in the message. CH ends when CH3's steps 1 to 4 are
done (the user's answer of 2026-12-08, `docs/plans/code-health.md`, Where CH
ends); what is still frozen then falls as the code is worked. A rise that makes
the code worse than before the change still stops and goes to the user. Other sessions leave a gate's configuration, its frozen lists and
the baseline alone (the hooks refuse it), and a commit does not skip the hooks
(`--no-verify`): a gate in the way gets fixed. A dependency a `package.json`
gains has a line in `docs/dependencies.md` with its reason, in the same
commit. Read the gates doc before adding a lint rule, a suppression or a
dependency, and check the ledger with the other three when the user asks
"what's next?". **Before writing a helper, a formatter, a path function or a parser, run
`pnpm find-similar <words>`** (by name, by signature, or `--like <file>` for
one built the same way): it reads every function under `packages/`, and finds a
copy written again under other names that jscpd misses (since 2026-12-02).
The repo map (`docs/repo-map.md`, `pnpm repo-map`) lists each area's most-imported
exported symbols: read the area's part before writing a helper. Each code folder
under a package's `src` and under `electron/main` holds a three-line `README.md`
(purpose, exports, what it must not import), held by `pnpm check:readmes`: read the
folder's before adding a file to it. Before a split, a move or a rename, grep
for who calls the code, and grep the test files too. When an item says "find
where", grep first. Codebase-Memory's command line (`docs/quality/gates.md`,
Finding what exists, which lists its tools) stays for who-calls questions grep
cannot answer; the user narrowed the suggestion to this on 2026-12-12.
A session starts with the ratchet's scoreboard in front of it, and a new file in a
`lib/`, `utils/` or `services/` folder brings a reminder to search first.

The test audit's ledger lives at `docs/test-audit.md` (since 2026-12-02,
`docs/plans/test-audit.md`, backlog item 77): for every test area, whether its
tests protect behaviour that exists today, with the walks, the critical paths
and the lists of tests to delete, fix or add. **Read it before deleting or
loosening a test**, and before writing a test that repeats one. `pnpm
test:inventory` writes `docs/quality/test-inventory.json`, the map of every
test file (titles, imports, mocks, dates), the source files the tests import
and the channels each test names. Coverage is `pnpm test:guarded <files>
--coverage`, off otherwise.

The copy guide lives at `docs/voice-and-words.md` (since 2026-11-18): the
voice, the words, the mechanics and the patterns for every string a person
reads. Read it **before** writing or changing any such string, and write it
with the UX copy skill the guide names (since 2026-12-06): helper text,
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
    export/     ← Markdown and Word writers over a plain tree of rows (pure TypeScript)
    site/       ← the project's website (Astro); its words from the workspace's CMS node
  docs/
    spec.md     ← Product specification (read this for context)
    roadmap.md  ← The phases, in order, and why
    engine.md   ← How the engine works, area by area
    plans/      ← One plan per stage
  CLAUDE.md     ← This file
  TASKS.md      ← A pointer to the backlog, which lives in GitHub issues
  docker-compose.yml
  .env.example

New capabilities are added as new packages. Nothing is bolted onto existing ones.

---

## Where the Truth Lives

How the engine works, area by area, is in `docs/engine.md`: read an area's
section there before changing it. Each section ends with the rules its area
keeps and the tests that hold them (the saves, the rename's catch-up, the
change sets, the long lists, the filters, the kept searches, where a node
stands, the Graph, the semantic index, search words, the row gestures, a
large write, devices in step, launch and reload, and the tests for what a
load can't rebuild). This section holds the rules every session needs.

The workspace is a folder of `.org` files (EA12a, `docs/engine.md`, The folder
and its files): the record of what the user made, readable and editable
without Aleph; a folder holding `home.org` is a workspace. A Loro document
beside it (`document.db`, its base and logs in `.aleph/`) records how edits
from the user's computers combine, and holds nothing the files and their
copies in `.aleph/` can't. The SQLite index, one per workspace and kept
between launches, and everything else is derived: a load of the files must
rebuild it. An edit reaches the files once the computer that writes them
lands it; until then it lives in its computer's log. Anything the user makes
must reach the files. How each store works: `docs/engine.md`, Where the
truth lives (the user's answer of 2026-12-13, `docs/plans/source-of-truth.md`).
A node shared with other people (phase 4) will be the one exception: its own
document is its record, and each member's files hold a projection of it.

- **What a load can't rebuild** (graph positions, image widths, settings) is
  kept in the index with a copy in the folder's hidden `.aleph/`, reconciled
  at every open.
- **Views.** A view the user configures (a search node's query, a sort,
  filter or group, a trail) is something they make: it is a block in the
  file. Transient view state (collapse, scroll, window) stays out of it. The
  Library's view is the exception (EA12c): it lives in the settings.
- **The folder syncs.** Never put a `.git`, a lock file or a live database in
  the workspace folder, which syncs (`docs/plans/workspace-vault.md`; the
  design is `docs/roadmap.md`, Versioning and history).
- **Writing from outside** (`packages/desktop/scripts/backlog.ts`, the
  workspace's writer for the Inbox, the CMS and the MCP guide's ops): its
  writes skip rule §11's approval only because a session the user directs is
  the user's hand. A feature that writes the workspace from outside (the API
  and MCP server Parked in the issues, import) starts from this path and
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

The SQLite index exists for fast querying. It is never the record.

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
   Calendar's years, months and days write no times (since 2026-11-25,
   `docs/plans/leaner-files.md`): their date is their time, and a load
   gives them their date's midnight. Their drawer holds their `:ID:`, as
   every block's does. The clipboard is the Mac's, in its zone. Since 2026-09-29
   (`docs/plans/row-ids-and-times.md`) every block has a stable identity and
   keeps its times across launches: plain rows, tag blocks, calendar years,
   months and days, containers, definitions and anchors alike. Since EA12c
   (2026-11-04, `docs/plans/ea12-the-folder-of-org-files.md`) a new block's
   id is a UUIDv7 holding when it was made, from `@aleph/shared`'s
   `newBlockId`, the one maker every caller uses. `:CREATED:` is written on
   every heading but the Calendar's, whatever the id holds, so plain Emacs and any other Org
   tool show when a row was made: since 2026-11-21, at the user's answer of
   2026-11-20, which reversed EA12c's trim (written then only when the id
   held no time or another minute). `:UPDATED:` is written only when its
   minute is not the creation's. The drawer's other keys follow in a fixed
   order (`docs/engine.md`, Times, ids and the drawer). An empty field writes
   nothing: a block's fields are read from its tags. A note (body text under
   the heading) follows the drawer. The trash file alone closes a drawer with
   `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4); the org file never
   writes them, and a load ignores them there. A node's values are its
   Properties outline (since 2026-11-24, `docs/plans/fields-as-rows.md`):
   its Properties heading (`:KIND: properties`), whose drawer holds that
   marker alone, no `:ID:` and no times, and under it a heading per
   property, one line linking its definition, `[[id:<definition id>][name]]`,
   with no drawer (since 2026-11-25, `docs/plans/leaner-files.md`). Neither
   is a block.

2. **Placement lines stay bare.** A heading with no drawer whose whole text
   is one link is how the file marks a placement: a node's own placement
   elsewhere (`[[id:…]]`), a reference placement or a `Fields` binding
   (`[[ref:…]]`), a pin, a value whose node is written elsewhere, under its
   property heading. Never give one a drawer: it would load back as a
   block of its own holding the link, and the placement would be lost.
   Inside a Properties outline a heading that is one link is no placement:
   a property heading links its definition, as a `Fields` binding links its
   field, and a value's line names its node.

3. **One heading per `:ID:`, across the folder.** Aleph writes each block
   once, in full, at its home placement, in the file that holds it, and link
   lines everywhere else. A second heading with an `:ID:` already loaded,
   which only an edit outside Aleph makes, loads as a copy with a fresh ID,
   in the file read second (the files are read in the layout's order). A
   value whose node has no place of its own is written in full, its
   heading with its id, times, note and rows, in its first holder's
   Properties outline, by id; every other holder writes its link line. A
   value holding a web link with a label writes its own line, as one
   holding a file link does, since its label alone would lose the address.

4. **The file outlives the app.** Read the file in plain Emacs with Aleph
   gone. A feature that leaves it unreadable or unnavigable there, or loses
   what the user made, needs a written reason in its plan. `ref:` links,
   which need a small elisp companion, are the standing example. A drawer
   key is written only when it differs from the default, a definition's
   `:TYPE:` and `:MULTI:` among them (since 2026-11-25).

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
they run is: its writes to the workspace (the Inbox and the website's CMS, through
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
   read that area's section in `docs/engine.md`, which holds its rules and the
   tests that hold them.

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
- A red run of the unit tests on GitHub (`.github/workflows/unit.yml`) is
  taken before other work by the first session that meets it, Mac or cloud:
  its note on the board first, then each failing test fixed, filed or handed
  on (`docs/testing.md`, A red run; the user's word, 2026-12-08).
- Checks can run in a cloud session, on Linux; every timing runs on the Mac
  (since 2026-11-24). What goes where: `docs/testing.md`, In the cloud. The
  cloud's results reach the Mac by git, a row a run in `docs/cloud-runs.md`,
  each holding for its commit.
- A gesture added to Aleph joins the efficiency catalogue
  (`packages/desktop/audit/gestures.spec.ts`) and gets its budget in
  `audit/budgets.json` in the same commit (`pnpm test:budgets --set`,
  `docs/testing.md`, The budgets); a commit that raises a ceiling says why
  in its message.
- The user's own Aleph is rebuilt and relaunched at the end of the work by
  the session that did it, never by a subagent; their iPhone likewise.

---

## Your Notes Stay Out of the Repo

Never put names, places or text from the user's notes into the repo: docs,
tests, fixtures, comments, commit messages. Invent examples (the user's
rule, 2026-11-23). The repository goes public with the website
(`docs/plans/website.md`); what is there already is swept by the backlog's
item for it.

---

## No Orphaned Code

When removing or refactoring a feature, remove all associated code:
types, routes, services, hooks, components, and migration references.
Do not leave dead code in the codebase.

---

## When in Doubt

If a task could be implemented in multiple ways with different architectural
implications, stop and ask rather than picking arbitrarily.
