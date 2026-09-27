# Aleph — Product Specification (Draft 18)

> A tool for thought. Everything is a block. Every block is addressable. The network is open.

---

## Changelog (Draft 18)

- **Programmable functions design decided.** Section 6.8 expanded with full design. Key decisions: no custom language; no embedded runtime at MVP; the block tree is the AST (nesting = composition, LISP model); built-in primitive library defined (arithmetic, logic, string, block queries, date/time); user-defined functions compose primitives using `#function`, `#call`, `#bind`, `#ref` block types; named intermediates supported (`#bind`) for readability; last sibling in `body` is the return value; computed output is a system-owned read-only annotation, never authored by the user; functions stored as ordinary org headings; JS `#native` escape hatch deferred post-MVP. Evaluation model decided: local-only at MVP (Tauri desktop app), publishable functions evaluated locally by the embedder's client post-MVP, server-side evaluation never. Block query primitives in published functions resolve against the caller's local graph. See §6.8.

## Changelog (Draft 17)

- **Decentralized identity and publishing model adopted.** Supabase Auth and Supabase as the published graph backend are removed. Identity is an ed25519 key pair generated on first launch and stored locally (encrypted). Handles use a NIP-05 style well-known resolution endpoint (`@alice@her-aleph.com` → `GET https://her-aleph.com/.well-known/aleph.json`). No centralized registry. Block display address: `@alice@her-aleph.com/block-uuid`. Canonical internal address: `pubkey:block-uuid` (stable even if handle or instance changes). Published blocks are signed by the author's private key and verifiable by anyone. The published graph is served by a standard HTTPS instance (`packages/api`). `aleph.so` is the default hosted instance; self-hosting is first-class. See Sections 4, 9, 14, and 17.
- **Two-application architecture clarified.** `packages/desktop` is the client (Tauri app). `packages/api` is the instance server (HTTPS block host + handle resolution endpoint). The server does not own identity — the key pair does. Switching instances does not change who you are.
- **Draft 16 changes carried forward:** TipTap removed; plain contenteditable per block adopted; full outliner interaction model specified including split/merge semantics, cursor management, multi-block selection, paste handling, and undo/redo.

---

## How This Document Fits Into the Repository

This file lives at `docs/spec.md` in the Aleph monorepo. It is the authoritative product specification and should be updated as the product evolves. It is version-controlled alongside the code.

The repository also contains a `CLAUDE.md` file at the root. That file is read automatically by Claude Code at the start of every session. It contains the architectural principles and development instructions derived from this spec (see Section 3 and Section 4 below), plus a pointer back to this document for full context.

**The two files serve different purposes:**

- `docs/spec.md` (this file) — the full product specification. Covers what Aleph is, what it does, and every design decision made so far. Intended for humans and as a reference for Claude Code when deeper context is needed.
- `CLAUDE.md` — a standing brief for Claude Code. Covers how to build Aleph: architectural rules, coding conventions, and instructions that apply to every session. Should be concise and directive.

**When updating the spec**, also check whether `CLAUDE.md` needs to reflect the change — particularly if the update affects architectural principles or development conventions.

---

## CLAUDE.md (Canonical Content)

> The following section is the canonical content of `CLAUDE.md`. Copy it verbatim into the root `CLAUDE.md` file when setting up the repository. Keep the two in sync as the project evolves.

---

```markdown
# CLAUDE.md — Aleph Development Brief

You are helping build Aleph, a block-based tool for thought and open knowledge network.
The full product specification is at `docs/spec.md`. Read it when you need
deeper context on any feature or design decision.

These instructions apply to every session. Follow them without exception.

---

## Repository Structure

aleph/
  packages/
    desktop/    ← Tauri shell + React frontend (TypeScript) — the client
    api/        ← Instance server for the published graph (Node.js, TypeScript) — the server
    shared/     ← Shared types, constants, utilities
  docs/
    spec.md     ← Full product specification (read this for context)
  CLAUDE.md     ← This file
  docker-compose.yml
  .env.example

New capabilities are added as new packages. Nothing is bolted onto existing ones.

---

## The Org File Is the Source of Truth

The workspace is a single `.org` file. This is the canonical store for the private graph.
SQLite is a derived index — it is populated by parsing the org file and is always rebuildable
from it. Never treat SQLite as the primary write target for local data.

The write path is:
  User edits in the UI → Aleph writes to the org file → org file is parsed → SQLite index updated

The org file structure encodes the block hierarchy:
  - Org heading nesting = parent/child relationships
  - Org heading sequence = sibling order
  - Org IDs (`:PROPERTIES: :ID: uuid :END:`) = stable block addresses

The SQLite index exists for fast querying only. If it is deleted or corrupt, it is rebuilt
from the org file. It is never the source of truth.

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
Business logic lives in `packages/desktop/src/services/` or `packages/api/services/`.
Never put business logic in components, hooks, or routers.

### 2. One responsibility per file
- tRPC routers → routing only, call service functions
- `api/services/` → remote business logic only
- `desktop/src/services/` → local business logic only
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
Every schema change is a new migration file. Never edit existing migrations.
Never modify the database directly. If something needs to be undone, write a
new migration.

### 7. Rendering decoupled from querying
Search node results are fetched by a query layer independent of how they are
displayed. New view types are new renderers, not changes to the query system.

### 8. AI provider abstraction
No component or service calls Anthropic or OpenAI APIs directly.
All AI calls go through a provider-agnostic interface.

### 9. No server-side in-memory shared state
Avoid anything that breaks under horizontal scaling.
Background jobs must be queueable and retriable.

---

## Before Writing Any Code

1. Read the relevant section of `docs/spec.md` for the feature you are building.
2. Determine whether this is a local (private graph) or remote (published graph) operation.
3. Check that your approach conforms to all architectural rules above.
4. Define shared types in `packages/shared/` before writing any implementation.
5. If the task is ambiguous or has architectural implications, stop and ask.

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
- All tRPC procedures that write to the database

---

## No Orphaned Code

When removing or refactoring a feature, remove all associated code:
types, routes, services, hooks, components, and migration references.
Do not leave dead code in the codebase.

---

## When in Doubt

If a task could be implemented in multiple ways with different architectural
implications, stop and ask rather than picking arbitrarily.
```

---

## 1. Vision & Motivation

### 1.1 The Lineage

Aleph belongs to a lineage of tools that believed knowledge could be networked, addressable, and free. Vannevar Bush's Memex imagined trails of associated thought that anyone could follow. Ted Nelson's Xanadu imagined every document in relation to every other, with no information ever truly lost. Tim Berners-Lee built the WWW as a tool for thought first, and a publishing medium second. More recently, ActivityPub proved that federated, open identity at scale is achievable.

Aleph is a small, honest attempt to act in the spirit of that lineage — knowing it will not be the next WWW, but refusing to make decisions that close that door.

### 1.2 The Immediate Problem

Today's best tools for thought — Tana, Roam, Notion, Obsidian — are islands. Your knowledge lives in a silo owned by a company whose incentives are not yours. Data formats are proprietary. Collaboration happens within walled gardens. The block, the paragraph, the idea — none of it is addressable from the outside world.

Aleph addresses this directly: closed/proprietary data format, no offline support, no true addressability, and a counterintuitive embedding model that creates originals and references instead of true clones.

### 1.3 The Larger Ambition

Aleph is not just a personal tool. Every user's workspace is a node in a larger graph of publicly addressable knowledge. A block in Aleph has a real address — `@alice@her-aleph.com/block-uuid` — that resolves across the network. Public blocks are embeddable by anyone. The data format is open org syntax. Self-hosting is a first-class deployment model, not an afterthought.

The goal is to be the best personal knowledge tool someone has ever used — and to make every architectural decision as if that tool might one day become infrastructure for a more open, networked, democratic web of thought.

### 1.4 The Honest Constraints

Aleph is a solo passion project built with AI assistance. It will not ship the federated knowledge graph on day one. The MVP is a single-player, localhost-first outliner that gets the core block model right. Every post-MVP decision is evaluated against the question: does this open or close the door to the larger ambition?

### 1.5 MVP Scope

The MVP is a local-first desktop app built with Tauri. No server, no account, and no internet connection are required to use it. The private graph is stored in a single `.org` file. SQLite is a derived index built from that file.

**A note on "post-MVP" and "deferred" throughout this spec:** these terms describe sequencing, not uncertainty. Every feature marked post-MVP is a committed part of the product. Its design decisions are already accounted for in the architecture — nothing that comes later will require undoing what was built first. "Post-MVP" means it will be implemented after the initial release ships. Nothing in this spec is "may or may not happen."

**What's in the MVP:**

- The outliner with keyboard navigation and drag-and-drop
- The block model: tagging, the Library, primitive type detection
- Day nodes as the default home
- Basic Search nodes (list view, live reactive)
- Backlinks as first-class UI
- Thin publishing: publish a block to a public URL (e.g. `https://aleph.so/@alice/block-uuid`), embeddable by other Aleph users via @mention
- Cross-workspace block resolution: resolving a known `@alice@domain/block-uuid` address via the well-known endpoint, required for embedding another user's published block

**What's explicitly out of the MVP:**

- Versioning history and the orphan/detachment flow — ship simple deletion first
- Visual graph
- Rich text formatting
- Cross-workspace workspace browsing and search — `@alice@` search across an unknown workspace (distinct from resolving a known address, which is in MVP)
- AI features
- Archival export
- Functions
- Real-time multiplayer
- Command palette and slash commands
- Cross-device sync (BYOS workaround available)

Publishing is not optional for the vision. Without it, Aleph is a local PKM clone. With it — even in its thinnest form — it demonstrates what Aleph actually is: a node in an open web of thought.

---

## 2. Core Principles

**On knowledge:**

- Everything is a block. The block is the atom of thought.
- Every block has a unique, stable, globally addressable identity.
- No distinction between "original" and "reference" — embeds are true clones.
- Knowledge is relational. Backlinks are first-class citizens.

**On openness:**

- Your data is always yours — the workspace is a plain `.org` file, readable by any text editor or Emacs without Aleph installed.
- The block format is open and documented. Anyone could implement it.
- Self-hosting is a first-class deployment model.
- Every architectural decision should keep the door open to federation.

**On people:**

- Discussion happens in the graph, not outside it — no meta-blocks, no comment threads.
- No social gimmicks — relationships between users are expressed through regular blocks.
- Author identity can be erased; content that others have built on cannot be unilaterally destroyed.
- From the outside world's perspective, a block is either alive or orphaned — the trash is invisible to everyone but the author.

**On AI:**

- AI writes to a sandbox first — users always approve before changes commit to the graph.
- AI is a collaborator, not an author. The graph belongs to its human builders.

---

## 3. Architectural Principles

These principles are reproduced in `CLAUDE.md` as development instructions. This section is the canonical explanation of the reasoning behind each rule.

### 3.1 Monorepo Structure

```
aleph/
  packages/
    desktop/    ← Tauri shell + React frontend (TypeScript) — the client
    api/        ← Instance server for the published graph (Node.js, TypeScript) — the server
    shared/     ← Shared TypeScript types, constants, utilities
  docs/
    spec.md
  CLAUDE.md
  docker-compose.yml
  .env.example
```

The desktop package is the client: it manages the private graph locally, holds the user's key pair, and publishes blocks by signing and pushing to an instance. The api package is the instance server: it stores and serves published blocks over HTTPS, hosts the well-known handle resolution endpoint, and verifies signatures on inbound publish requests. It does not own identity — the key pair does. New capabilities are added as new packages.

### 3.2 The Org File Is the Source of Truth

The workspace is a single `.org` file. This is the canonical store for the private graph. SQLite is a structured index derived from the file — it exists for fast querying and is always rebuildable from the org file. It is never the write target for local data.

The write path: user edits in the UI → Aleph writes to the org file → file is parsed → SQLite index updated.

The org file structure directly encodes the block hierarchy:
- Org heading nesting encodes parent/child relationships
- Org heading sequence encodes sibling order
- Org IDs (`:PROPERTIES: :ID: <uuid> :END:`) are the stable block addresses
- The user's own outline lives under `** Home`, Root's first child. A node is written in full once: in the Library when it is filed there, otherwise at its first place in the file. Each other place is a link line, `[[id:uuid][label]]` for a place of the node's own (where it was written) and `[[ref:uuid][label]]` for a clone made by an @mention

This means the org file is independently meaningful. A user can open it in Emacs, read it, edit it, sync it with Dropbox or git, and it remains a valid workspace file. Aleph never holds the user's knowledge hostage.

### 3.3 Two Layers, Clean Interface

The private graph and the published graph are separate systems that share a block model. The frontend never conflates them. Operations on private blocks go through the local data service (org file + SQLite index). Operations on published blocks go through tRPC to the instance. The data service interface abstracts this so the UI layer never needs to know which layer it is talking to.

### 3.4 Frontend Never Touches the Database Directly

All local data access goes through a local data service. All remote data access goes through tRPC. Business logic lives in services, not in components or routers. React components render UI and call hooks. Hooks call services. Services talk to the org file (via Tauri IPC → Rust) or to SQLite (via Tauri IPC → Rust) or to tRPC.

### 3.5 Shared Types First

When implementing any feature touching multiple packages, define shared TypeScript types in `packages/shared/` first. Types are the contract between layers — they come before implementation.

### 3.6 Environment Variables — No Hardcoding

All environment-specific values live in environment variables, validated at startup. An `.env.example` documents every required variable. This applies to the published graph layer — the local layer has no environment-specific configuration by design.

### 3.7 Rendering Decoupled from Querying

Search node results are fetched by a query layer independent of how they are displayed. New view types are new renderers, not changes to the query system.

### 3.8 AI Provider Abstraction

All AI calls go through a provider-agnostic interface. Swapping providers is a configuration change, not a code change.

### 3.9 Published Graph Block Integrity

Every published block includes `author_pubkey` and a cryptographic `signature` over its canonical content. The instance verifies the signature before storing or serving a block. Author isolation is enforced by key ownership, not by database-level policies. A single instance can host multiple authors; each author's blocks are attributable and verifiable by their public key alone.

### 3.10 Scalability

Avoid server-side in-memory shared state. Background jobs must be queueable and retriable.

---

## 4. Tech Stack

Aleph has two distinct layers with different infrastructure needs:

**Private graph (local)** — runs entirely on the user's machine. No server, no account, no internet connection required. This is the default and primary experience.

**Published graph (network)** — the subset of blocks the user has chosen to publish. Requires an instance server. Users who never publish never need this layer.

| Layer              | Technology                        | Required for                  |
|--------------------|-----------------------------------|-------------------------------|
| Desktop shell      | Tauri                             | Both                          |
| Frontend           | React (TypeScript)                | Both                          |
| Block editor       | Plain `contenteditable` per block | Both                          |
| Canonical store    | Single `.org` file (on disk)      | Private graph                 |
| Local index        | SQLite (via Tauri/rusqlite)       | Private graph (derived)       |
| Org parser         | uniorg (JS/TS)                    | Private graph                 |
| Identity           | ed25519 key pair (local)          | Published graph               |
| Handle resolution  | Well-known HTTPS endpoint (NIP-05 style) | Published graph        |
| Instance server    | Node.js (TypeScript)              | Published graph               |
| API                | tRPC                              | Published graph               |
| Instance DB        | PostgreSQL (hosted) / SQLite (self-hosted) | Published graph      |
| File storage       | Instance-local or S3-compatible   | Published graph               |
| Containerization   | Docker Compose                    | Published graph (self-hosted) |

### 4.1 Why Tauri

Tauri uses the system's native WebView and a Rust backend, making it significantly lighter and faster than Electron. The frontend remains React — nothing changes in the UI layer. The Rust required for Aleph is minimal: file system operations (reading and writing the org file), SQLite access via rusqlite, and IPC commands between the frontend and backend. These patterns are well-documented and within the range of what Claude Code can handle reliably. For a tool where feel and performance are part of the product, Tauri is the right choice.

### 4.2 Local Storage: Org File + SQLite Index

The private graph is stored in a single `.org` file. This is the canonical, human-readable source of truth. The file lives wherever the user puts it — the default is the user's documents directory, but it can be placed anywhere, including a folder synced by iCloud, Dropbox, or Syncthing.

SQLite (via rusqlite, accessed from Tauri's Rust backend) is maintained as a structured index derived from the org file. It is used for fast querying — searching blocks, resolving backlinks, powering Search nodes — but it is never written to independently of the org file. If the SQLite index is deleted or becomes inconsistent, it is rebuilt by re-parsing the org file.

The org file structure is the block hierarchy. Heading nesting is parent/child. Heading sequence is sibling order. Every block has an org ID property (`:ID:`) that is its stable UUID address. The anchors — Root, Library, Calendar, Schema, Favorites, and Schema's two children Tags and Properties — have hardcoded IDs and are seeded on first run. All but Tags and Properties are direct children of Root; those two live under Schema, which is the workspace's configuration home.

**Org parser:** uniorg is the JS/TS org parser used in the frontend for rendering and editing. Rust-side parsing (for index maintenance) uses a Rust org parser; the specific library is TBD but org-rs is the leading candidate.

### 4.3 Cross-Device Sync (Private Graph)

Bring your own sync for the MVP. The org file can be placed in any folder synced by iCloud, Dropbox, Syncthing, or similar. Aleph does not manage this sync — it reads and writes to wherever the file lives. The SQLite index is local to each device and is rebuilt from the file as needed. Aleph-managed optional cloud sync is a post-MVP consideration and a potential revenue source.

### 4.4 Publishing Flow

Publishing a block signs it with the author's private key and pushes it to the instance. The instance verifies the signature and stores the block. The block receives a public HTTPS URL (e.g. `https://aleph.so/@alice/block-uuid`) and becomes part of the network. Updates to published blocks are manual — the user explicitly pushes changes when ready. Unpublishing removes the block from the instance; the local org file is unaffected.

### 4.5 Instance Hosting

The default instance is `aleph.so`. Self-hosted deployment uses the same `packages/api` server packaged as Docker Compose. A user can publish to any compatible instance; switching instances does not change their identity (key pair) or their block addresses (canonical form `pubkey:block-uuid`). A single instance can host multiple authors, each isolated by public key.

### 4.6 Handle Registration

The instance serves `GET /.well-known/aleph.json` (NIP-05 style) dynamically from a `handles` table in its database. This is the default for `aleph.so` users — registering a handle writes a name→pubkey mapping to the table, and resolution works immediately with no manual file editing.

Self-hosted operators who want the resolver to live independently of the instance (e.g. on a different domain, or as a static file) can serve their own `/.well-known/aleph.json`. The instance does not require its own handles table to be the resolver — it verifies inbound publish requests by pubkey only, regardless of where the well-known file is hosted.

---

## 5. Block Model

### 5.1 Everything is a Block

The entire workspace is a tree (and graph) of blocks. Blocks have:

- A unique, stable ID (their address) — stored as the org `:ID:` property
- A parent, siblings, and optionally children — encoded by org heading nesting and sequence
- A primitive type (optional, auto-detected)
- Zero or more supertags
- Zero or more properties (schema-level or ad hoc) — stored in the org `:PROPERTIES:` drawer
- Content in org syntax (plain text for MVP; rich org markup post-MVP)
- `created_at` and `updated_at` timestamps

Authorship does not exist on private blocks — the workspace is single-user by definition. Published blocks additionally carry `author_pubkey` (an ed25519 public key) and `signature`. See §9.3 and §18.5.

### 5.2 Org Syntax as the Block Format

Block content is stored and rendered as org syntax. For MVP (plain text), this is effectively unformatted text inside a heading. Post-MVP rich text uses org's native inline markup: `*bold*`, `/italic/`, `=code=`, `[[links]]`, and so on.

The org ID system (`org-id`) is used for block addressing. Every block has a `:ID:` property in its drawer. Links between blocks use the `[[id:uuid][label]]` format. This is compatible with the existing Emacs org-id ecosystem — a user's Aleph workspace is navigable in Emacs out of the box.

### 5.3 Primitive Types

Primitive types are assigned automatically based on block content. System-level, cannot be user-defined. The user can override the inferred primitive. Plain text blocks have no primitive type — text is the baseline typeless state.

**MVP primitives:** Text, URL, Image, Number, Date/Time, Location, File/Attachment, Boolean.

Image and File content is stored on the instance (local filesystem or S3-compatible storage); the block stores a reference URL and metadata.

### 5.4 Supertags

User-defined or system-defined typed schemas applied to blocks. They define schema-level properties. Applying a user supertag promotes the block to Library. System supertags (e.g. `#day`, `#tag`) do not trigger promotion.

In the org file, supertags are stored as org tags on the heading: `* Block title   :supertag:`.

**Creating and configuring a tag.** A tag is a named row under the Tags anchor. It comes into being either by typing that row, or by typing `#name` on any block. The name is canonicalised either way: lowercase, with anything but letters and digits collapsed to `_`, so the heading carries a tag Org, Emacs and uniorg read as one (Org allows no `-` in a tag). The UI shows every `_` as a space (a tag typed with a real underscore shows one too), and renaming a tag from its row under Tags or from its page title renames it on every block carrying it. A tag written with `-` before 2026-09-27 is renamed to its `_` form on load, unless that name is already a tag. Renaming the row renames the tag on every block carrying it. A tag's page is its block, hoisted, and it holds two containers, identified by `:KIND:`:

- **Fields** (`:KIND: fields`): the tag's properties, one reference to each definition. Rows typed here bind as fields. A picker lists the properties the tag's blocks already use, then the rest, and offers to create a new one.
- **Template** (`:KIND: template`): content seeded onto every block the tag is applied to.

A bare tag has neither container until the user asks for one. The page ends in "+ Add field" and "+ Add template content", and typing "Fields" or "Template" as a row on the page makes that container. Any other row placed directly on a tag goes into its Template. See `docs/plans/tag-property-creation.md`.

### 5.5 Properties

- **Schema-level**: defined on a supertag, inherited by all blocks of that type.
- **Ad hoc**: assigned freely to any individual block regardless of type.

Both kinds are stored in the block's `:PROPERTIES:` drawer in the org file. Both are queryable by Search nodes via the SQLite index.

**Creating and configuring a property.** A property definition is a row under the Properties anchor, created by typing that row or by naming a field in a tag's Fields. It opens onto its settings (Type, Multi, Values, Suggest saved). A row under Properties is always a definition, and a definition does not leave Properties by a move. An ad-hoc key (a drawer key no definition's name matches) is marked "ad hoc" in a block's properties. "Turn into property" gives it a definition, and "Add to #tag fields" does that and binds it to the tag in one step. The same entry appears on a definition's key for any of the block's tags that do not bind it yet.

**Fixed options.** A definition set to Values · Fixed options (`:VALUES: fixed`) takes its options from its `Options` container, and its value cells keep only a pick: typing filters the options and Enter picks the first match; a name that is not an option is offered last as "Add … to options", which adds it and picks it; typing on a pick starts a new one, and the old pick comes back if the edit ends without one; any other text is dropped when the cell is left. A picked value is a reference to the option's block. A value saved before the property was fixed stays until it is edited (`docs/plans/select-property-picker.md`).

**Nodes tagged.** Values · Nodes tagged #project (`:VALUES: tagged`) makes each value a reference to a node carrying the tag. The tag is a search the setting writes into the `Options` container, so the options are those nodes, a node tagged later joins them, and a clause added to the search narrows them. The cell keeps only a pick, like a fixed one; a name that matches no node is offered as "New #project …", which creates a node with the tag (filed in the Library by it) and picks it. A double-click on the value's bullet opens the node (`docs/plans/tagged-reference-values.md`).

**Required fields.** A field can be required on one tag and optional on another, so the flag belongs to the binding: the word "required" or "optional" on the field's row in the tag's `Fields`, where a click flips it. It is written as `:REQUIRED:` on the `Fields` container, listing the definitions it marks. An empty required field says "Required" in the block's Properties. A tag that leaves a required field empty prompts for it at once: the row the tag was applied on opens, and the caret goes to the first missing field, where typing starts the value and Escape returns to the row's text. A tag applied to a selection opens each row that misses a field and leaves the caret where it was. Nothing waits on a required field; it asks, and blocks nothing (`docs/plans/required-fields-prompt.md`).

**Help text.** A definition's note (its body text, O6) shows in an empty value cell of that property, in faint ink after the caret position: the note's first line, cut short if it's long, the way Tana shows a field's description. It goes as soon as the cell holds a value.

### 5.6 Tasks

Any content block can be a task: a checkbox between its bullet and its text, unticked or ticked. In the org file the state is Org's own keyword, first on the heading (`*** TODO Buy milk`, `*** DONE Call the plumber  :home:`); only `TODO` and `DONE`, upper case, are read, and a task earns no drawer for it. A heading whose text starts with "TODO " is a task, so typing "TODO " or "[] " first on a row, or in a hoisted title, makes one.

- **Cmd/Ctrl+Enter** cycles, as Org's own key does: a plain row gets an unticked box, an unticked box is ticked, a ticked one is taken off. A click on the box ticks and unticks it. The row menu's "Add checkbox" / "Remove checkbox" adds or takes it off. On a selection, Cmd/Ctrl+Enter gives every plain row a box when all are plain, and otherwise ticks every box, or takes them all off when all are ticked.
- **Enter on a task makes another task.** Enter on an empty task takes its box off and leaves the row where it is; the next Enter outdents it, the way a checklist ends.
- **A finished task** is struck through and muted; what is under it is unchanged. When it was ticked is kept as Org's planning line, `CLOSED: [2026-09-26 Sat 14:05]`, directly under the heading and in local time, as Emacs writes it; unticking takes the line away. A task ticked before this was kept has no date.
- **Any row with tasks directly under it** shows how many are done, "2/5", right after its text, open or collapsed.
- **Only content.** Anchors, calendar years, months and days, tag blocks, property definitions, containers, search nodes and value cells take no checkbox.

The box appears wherever the block renders: outlines, references, search results and the hoisted title. A search node finds tasks with its Task criterion, and when they were done with the Date criterion's "Done" field (§6.7). A tag that makes its nodes tasks, with the box mapped onto a field, is Part 1 Stage 9.

---

## 6. Special Block Types

### 6.1 Root

One per workspace. The single top-level entry point of the workspace hierarchy. Represented as the first top-level heading in the org file.

### 6.2 Home

The user's own outline, first in the sidebar: where a permanent, stable structure is built, as the day nodes hold what is captured day to day. In the org file, `** Home` is Root's first child. The app still opens on Today (§6.4).

### 6.3 Library

The workspace's registry, kept by the app, opened from the profile menu (the sidebar holds Home, Calendar and Graph). The user writes nothing into it directly: no new rows, and nothing moved, dragged, pasted or indented in as a direct child. Moving a row out of it (to Home, with Move to…) is allowed, and inside a Library node everything works as anywhere else. It holds four kinds of node:

- **Tagged nodes**, while they carry a user tag.
- **Clones**: untagged nodes in two or more places outside the Library. A pin in Favorites is not a place; a row whose whole content is a link to the node is.
- **Link targets with no place of their own**: a node made from an @-mention, or one the loader rebuilds from a link.
- **Orphans**: untagged nodes with no place outside the Library that nothing references (content links, property values, saved-search targets). Computed, never stored. An orphan's row carries an "Orphan" chip, and the Library can list only its orphans ("All · Orphans (N)"), for the user to delete them or move them to Home.

In the org file, Library is `** Library` under Root. A filed node is written in full there, and each of its places outside the Library is a link line (`docs/plans/library-home-clones.md`, 2026-09-27). Anchors, the calendar and everything under Schema are never filed.

The Library entry is not a place the user put the node, so it stays out of the reference badge, the References panel's "Cloned in" and "Mentioned in", and the Shape criterion.

Deleting a top-level Library row deletes the node. When anything uses it, a warning gives the counts first. What used it keeps plain text: each place outside the Library gets an ordinary row with the node's text, note and its own copy of the children (a child placed elsewhere too stays shared); each row that stood for it takes its text; each mention keeps its label as plain text; each property value that named it gets a plain block. Undo puts it all back. Enter on a top-level Library row does nothing (hoist the node to add under it), and a multi-line paste there joins into the row's text.

### 6.4 Days

Built-in daily note nodes. Today's Day node is auto-created on app open; others on demand. The app opens on Today (user-configurable post-MVP). Roles: capture/inbox, journal, task list, daily anchor. Tagged with system tag `#day`, and never filed in the Library. In the org file, Days is a top-level heading (`* Days`) with each day as a dated subheading.

The day node is the one original of its date. Every mention of a date is a link to it, labelled with the day's title (`Friday, 25 September`, without "Today"); a mention never makes a clone of the day, and a day never gets a Library placement.

### 6.5 Schema

The workspace's configuration home, and the parent of the Tags and Properties anchors (`** Schema` under Root, with `*** Tags` and `*** Properties` beneath it). It is structural only: the UI surfaces it as one section, opened from the profile menu beside the Library, titled "Schema" above its two segments, Tags and Properties, and it never appears as a breadcrumb or a row of its own.

Nothing under Schema is filed in the Library. A tag block and a property definition are configuration; they render in every properties table where they are used, and the Library holds content only. Option blocks below a definition are the exception — they are ordinary value nodes and keep their Library entries.

### 6.6 Properties

Schema-level field definitions. Defined on supertags or assigned ad hoc. Stored in `:PROPERTIES:` drawers. Queryable by Search nodes. The definitions live under the Properties anchor, which is a child of Schema.

### 6.7 Search Nodes

Live, reactive filtered views. Query by type, property values, full text, date ranges, relative queries, schema or ad hoc properties. List view only for MVP. Rendering layer decoupled from query layer. Post-MVP: semantic vector matching mode.

**Live results**: a search node on screen runs its query again after any write, wherever it was made, so a row joins or leaves the list with no reload. A collapsed one shows no rows, so it waits until the writes pause, and runs at once when it opens. One exception keeps a row from leaving under the hand working on it: while the last click or focus landed inside the search node, a result that stops matching stays where it was, and leaves at the next click or focus outside. A menu, picker or dialog opened from a result counts as neither. A changed query and a deleted node take effect at once (`docs/plans/live-search-results.md`).

**Tasks** (§5.6): the Task criterion reads "Task is open / is done / is a task / is not done / is not a task", and the Date criterion's "Done" field asks when a task was ticked ("Done in the last 7 days"). A task ticked in a result list stays there, struck through, until the user clicks or focuses outside that search node, so a tick by mistake is undone where it happened.

**Shape**: the Shape criterion reads "Shape has children / has no children / is in more than one place / is in one place". "In more than one place" counts placements outside the Library. "Has no tags" is already the Tag criterion's "has no tag".

**Factory defaults**: Aleph ships with a set of pre-built Search nodes to ensure discoverability out of the box — e.g. "All tagged blocks," "All blocks by type," "Recently modified." Users can edit or delete these and create their own.

### 6.8 Functions *(post-MVP)*

#### Design philosophy

Aleph does not define a custom programming language and does not embed a general-purpose runtime at MVP. The function system rests on two decisions:

1. **The block tree is the AST.** Nesting is composition. An operator block applied to its children is a function call — the same model as LISP. `(+ 1 2)` is a `#call` block with operator `+` and children `1` and `2`.
2. **Primitives are the language.** A well-chosen set of built-in operators covers the overwhelming majority of real use cases. User-defined functions compose primitives into reusable abstractions. No new syntax is needed.

Functions are fully representable as org file structure. The evaluator reads the tree; it does not parse a separate language.

---

#### Built-in primitive library

| Category     | Operators |
|--------------|-----------|
| Arithmetic   | `+`, `-`, `*`, `/`, `^`, `mod` |
| Comparison   | `=`, `!=`, `<`, `>`, `<=`, `>=` |
| Logic        | `if`, `and`, `or`, `not` |
| String       | `concat`, `split`, `trim`, `length`, `uppercase`, `lowercase` |
| Block queries | `children`, `parent`, `siblings`, `filter`, `count`, `sum`, `find`, `sort` |
| Date/time    | `now`, `date`, `days-between`, `format-date` |

Block query primitives treat the block graph as a first-class data structure. `filter(children(this), #task)` returns all task-tagged child blocks of the current block. These are what make Aleph's function system distinct from a spreadsheet formula language.

---

#### Block types

| Tag | Role |
|-----|------|
| `#function` | A named, reusable function definition |
| `#call` | An expression node; heading text is the operator or function name; children are arguments |
| `#bind` | A named intermediate value within a function body |
| `#ref` | A reference to a parameter, a `#bind`, or any other block in the graph by name or ID |

---

#### Function definition structure

```
- function-name  #function
  - args
    - param-1
    - param-2
  - body
    - intermediate  #bind  → computed      ← named intermediate value
      - operator  #call
        - param-1  #ref
        - param-1  #ref
    - result-expr  #call  → computed       ← last sibling = return value
      - ...
```

**Structural rules:**

- `args` — parameter declarations. Names only; no types at MVP.
- `body` — the function body. Children are `#bind` or `#call` nodes. **The last sibling in `body` is the return value.** No `return` keyword needed — position carries the meaning (Clojure `let` convention).
- `#bind` — names an intermediate computation. Its children form a full expression tree. Used to keep deep nesting readable without abandoning the compositional model.
- `#call` — an expression node. Its heading text is the operator (built-in primitive or user-defined function name). Its children are the arguments, evaluated left-to-right, top-to-bottom.
- `#ref` — a reference to a named value. Can reference a parameter, a `#bind` in scope, or any block in the graph (by block ID or name).
- `this` — a reserved `#ref` keyword meaning the block in which a function call appears.

**Computed output** — each `#call` and `#bind` block displays its evaluated result as a read-only annotation (`→ value`). This annotation is system-owned and never user-authored. It is visually distinct (greyed, non-editable) to make the boundary between authored structure and computed result unambiguous. Computed results are not stored in the org file — they are re-evaluated on load.

---

#### Examples

**Example 1 — Defining and calling a pure function**

`hypotenuse(a, b) = √(a² + b²)`

Definition:
```
- hypotenuse  #function
  - args
    - a
    - b
  - body
    - sq-a  #bind  → 9
      - *  #call
        - a  #ref
        - a  #ref
    - sq-b  #bind  → 16
      - *  #call
        - b  #ref
        - b  #ref
    - sqrt  #call  → 5          ← return value
      - +  #call
        - sq-a  #ref
        - sq-b  #ref
```

Call site (anywhere in the graph):
```
- hypotenuse  #call  → 5
  - 3
  - 4
```

---

**Example 2 — Block query function**

Count all task-tagged children of a given block:

```
- count-tasks  #function
  - args
    - target
  - body
    - count  #call  → 4         ← return value
      - filter  #call
        - children  #call
          - target  #ref
        - #task
```

Call site using `this`:
```
- count-tasks  #call  → 4
  - this  #ref
```

---

**Example 3 — Inline conditional**

Using the built-in `if` primitive directly without wrapping it in a named function:

```
- if  #call  → "overdue"
  - <  #call
    - due-date  #ref
    - now  #call
  - "overdue"
  - "on track"
```

---

#### Org file representation

Functions are stored as ordinary org headings. `#function`, `#call`, `#bind`, and `#ref` are org tags. The tree structure encodes the AST entirely. No special org syntax is required beyond standard headings and tags.

```org
* hypotenuse  :function:
** args
*** a
*** b
** body
*** sq-a  :bind:
**** *  :call:
***** a  :ref:
***** a  :ref:
*** sq-b  :bind:
**** *  :call:
***** b  :ref:
***** b  :ref:
*** sqrt  :call:
**** +  :call:
***** sq-a  :ref:
***** sq-b  :ref:
```

Computed annotations (`→ value`) are ephemeral UI state. They are not written to the org file.

---

#### Evaluation model

Functions are evaluated **locally, by the desktop app**. The evaluator is part of `packages/desktop`. Block query primitives operate on the local SQLite index. There is no server-side evaluation of user-defined functions.

| Stage | Where evaluated | Scope |
|-------|----------------|-------|
| MVP | Tauri desktop app | Private graph only |
| Post-MVP | Each client locally | Published `#function` blocks are portable block-tree data; the embedder's client evaluates them |
| Never | Instance server | Server-side evaluation of user-defined functions |

**Why the instance never evaluates functions:** User-defined logic running on a shared server is a security and scaling problem. The instance stores blocks; it does not execute them. This is not a limitation — it is a property of the model.

**Published functions are data, not remote procedures.** A `#function` block on the published graph is just a block tree. Any client with an evaluator can run it. Publishing a function is the same act as publishing any other block: sign it, send it to the instance, done. No special handling required.

**Block query scope for published functions.** When a published function uses block query primitives (`children`, `parent`, `filter`, etc.), those queries resolve against the **caller's local graph**, not the published graph. `this` refers to the block in the caller's workspace where the call appears. Functions are therefore useful for local computation and remain publishable without any special evaluation infrastructure.

---

#### Extensibility path

The primitive library covers the overwhelming majority of practical use cases. User-defined functions composing primitives are the extensibility mechanism at MVP.

A **`#native` escape hatch** — a block type holding a JavaScript string evaluated in a sandboxed Worker — is the planned extension point for genuinely complex cases. This is explicitly deferred post-MVP. It requires sandboxing design, security review, and a clear UX model for the boundary between authored structure and executed code.

There is no plan for a custom language.

---

## 7. The Embedding & Promotion Model

### 7.1 No "Original vs. Reference"

All instances of a block are identical clones. Edits propagate to all instances by default.

### 7.2 Filing in the Library

A node is filed in the Library (§6.3) when it is tagged with a user supertag, or when it is in two or more places outside the Library. Filing happens the moment either is true, and undo takes it back. The node's other places are unchanged on screen; in the org file it is written in full in the Library, and every other place is a link line (§5). An @mention as the sole content of a row becomes, on blur, a clone of the referenced node, which counts as one of its places.

### 7.3 Leaving the Library

An untagged node's Library entry goes when it is down to one place outside the Library; the node lives on there. When that place is a clone made by an @mention, the entry stays: the node lives in the Library, and the clone keeps its home. A node with no place outside the Library stays filed: as a link target while something references it, as an orphan otherwise. Nothing moves to Home by itself.

Deleting a node's last place outside the Library trashes it, unless it is tagged (it stays in the Library) or a property value uses it (it lives on as that value).

### 7.4 Edit Propagation

All edits to a node's text propagate to all instances. Children depend on the row they are typed under (`docs/plans/library-home-clones.md`):

- **The node's Library entry** draws as the node: a plain row with a round bullet, its text edited in place. Children typed under it go into the node. So does the node's one place outside the Library, while it has only one and the node was typed there; a clone made by an @mention stays a clone.
- **Once a node has two or more places outside the Library**, every one of them is a clone, the row where it was written included: a pill with a diamond bullet. Children typed under a clone are contextual: the row becomes a local wrapper around the node, and the children stay where they were typed (Alice mentioned in a meeting: what she says stays in the meeting). To add children to the node itself, open it, or add them on its Library entry.
- A node never filed in the Library, such as a property definition, is a clone only where it was placed as a reference: a definition's bindings in a tag's Fields.

### 7.5 Backlinks

Every block displays its backlinks as a first-class element of the UI — all blocks that reference or embed it, visible when the block is open or hoisted. Backlinks are not a separate panel or mode; they are always present as part of the block's context.

For clones and promoted blocks in particular, backlinks serve as the primary way to understand where a block is used and navigate between its locations.

---

## 8. Deletion & Link Integrity

### 8.1 MVP Deletion Model

Deletion in the MVP is simple. Deleted blocks go to a trash can and are recoverable. Permanently deleting (emptying trash) removes the block from the org file. Embeds of deleted blocks show a tombstone. No orphan flow, no version freezing, no author identity stripping.

### 8.2 Emptied Blocks = Deleted Blocks

A block emptied of all content and then blurred is automatically moved to trash. Empty blocks are never persisted as live.

### 8.3 Deleting a Block With Multiple Locations

Deleting from one location detaches it from that location only. When deleting the last remaining location, the system warns the user before proceeding. Deleting a top-level Library row deletes the node itself (§6.3).

### 8.4 Circular Embed Prevention

The system detects and prevents circular embed chains. When an @mention would create a cycle, the system rejects it and notifies the user.

### 8.5 Versioning & Orphan Flow *(post-MVP)*

The full versioning, version history, orphan detachment, and restoration model is fully specified. It will be implemented once the core block model is stable and in use.

**Versioning (post-MVP):** New version saved on blur. Version cap per block (~50–100). Oldest versions silently pruned. History scoped to public lifetime — pre-public history private to author.

**Orphaned embeds (post-MVP):** When a block is permanently deleted, content survives in embed locations, flagged visually. Author identity stripped. Each embedder prompted to choose which version to freeze. Restoration from trash notifies embedders and offers re-link.

**Notification system (post-MVP):** Required for orphan prompts, restoration notices, re-link invitations. Design to be specified when this layer is built.

---

## 9. Network & User Model

### 9.1 Private Graph (Default)

The private graph is fully local. No account, no server, no internet connection required. This is the default and primary experience.

### 9.2 Publishing — The Gateway to the Network *(MVP: thin)*

Publishing is a deliberate, meaningful act — the transition from private thought to public knowledge. The MVP publishing flow:

1. On first publish, the user sets up a handle and configures their instance (defaults to `aleph.so`). No password, no account — their key pair is their identity.
2. User right-clicks a block and selects "Publish"
3. The block is signed with the user's private key and pushed to the instance
4. The instance verifies the signature and stores the block, making it accessible at `https://instance/@handle/block-uuid` (e.g. `https://aleph.so/@alice/block-uuid`)
5. That URL returns a readable page; other Aleph users can embed it via @mention using the display address `@alice@aleph.so/block-uuid`

Updates to published blocks are manual — the user explicitly pushes changes. Unpublishing removes the block from the instance; the local org file is unaffected.

### 9.3 Identity & Handle Resolution

Identity in Aleph is a local ed25519 key pair — not an account with a central provider.

- **Key pair**: generated on first launch, stored encrypted on the user's device (passphrase-protected). The public key is the user's true stable identity.
- **Handle**: a human-readable alias in the form `@alice@her-aleph.com`. The domain half is just a resolution pointer, not an identity provider.
- **Resolution**: `@alice@her-aleph.com` resolves by fetching `GET https://her-aleph.com/.well-known/aleph.json`, which returns `{ "names": { "alice": "<pubkey-hex>" } }`. No registry, no central authority — anyone who controls a domain can host a resolver.
- **Migration**: a user can move to a different instance or handle by updating their resolver and publishing a key-migration event signed by their old key.

**Block addresses** have three forms (see §17.3 for the full table):
- **Display address**: `@alice@her-aleph.com/block-uuid` — human-readable, used in @mentions
- **HTTPS URL**: `https://her-aleph.com/@alice/block-uuid` — the actual on-the-wire URL
- **Canonical internal address**: `pubkey:block-uuid` — stable even if the handle or instance changes; this is what Aleph stores internally

**Content signing**: every published block is signed over `{ id, content, type, parent_id, created_at, updated_at }`. Any client can verify authorship without asking any authority. A cached block is still verifiably the author's even if their instance goes offline.

No account is required for private-only use. A key pair is only needed to publish.

### 9.4 Public Blocks

- Read-only for anyone with the link.
- Visitors can copy the block to their own workspace (deep detached clone).
- Visitors can embed it as a live read-only mirror.
- Edit sharing and per-user permission grants are post-MVP.

### 9.5 Cross-Workspace Addressing *(post-MVP)*

`@alice@her-aleph.com/search-term` syntax for addressing public blocks across the network. Users can browse another user's public workspace as a profile. Resolution uses the well-known handle endpoint.

### 9.6 Multiplayer *(post-MVP)*

Real-time collaborative editing is deferred. When implemented: CRDT-based (Yjs or Automerge, TBD).

### 9.7 Cross-Device Sync (Private Graph)

Bring your own sync for the MVP — place the org file in any synced folder (iCloud, Dropbox, Syncthing). The SQLite index is rebuilt from the file on each device as needed.

---

## 10. Editor & Interaction Model

### 10.1 Editor Approach: Plain Contenteditable Per Block

Each block's content area is a plain `<div contenteditable>`. There is no rich text editor framework (no TipTap, no Lexical, no ProseMirror). This is a deliberate decision based on prior implementation failures.

TipTap and Lexical both produced intractable regressions in previous attempts: database sync timing overwrote in-progress edits, cursor positions were inconsistent on block navigation, node merge and split corrupted state, and Enter/Backspace produced unpredictable results. The root cause was a conflict between the editor framework owning its internal document model and the data layer also trying to own it — a conflict that cannot be resolved cleanly when the editor is a framework with its own normalisation passes.

A plain contenteditable eliminates the framework entirely. All tree operations (split, merge, indent, outdent, cursor transfer) are implemented as explicit string and DOM operations in a `useBlockEditor` hook. The editor surface is intentionally thin: for MVP it handles plain text only. Rich org markup is post-MVP and will be added once the tree model is stable.

**The write path is synchronous and editor-owned during a keystroke sequence.** No database write occurs mid-sequence. The org file is written on block blur or on an explicit commit operation (e.g. after Enter, after Tab). React state is updated first; the file write follows. No re-render triggered by a file write can interrupt an active edit.

### 10.2 Block @ Mentions

`@` triggers an autocomplete overlay. Fuzzy searches across all blocks in the SQLite index, with extra weight given to tagged and promoted blocks. `@alice@` (typing the two-part handle prefix) switches to searching another user's public blocks, resolved via the well-known endpoint. Selecting a result inserts an `[[id:uuid][label]]` org link inline. Creating a new node from the typed text files it in the Library as a link target (§6.3). If the @mention is the sole content of the block when it loses focus, it is automatically converted to a live embed.

### 10.3 Collapsing & Hoisting

- **Childless block**: simple bullet, no chevron.
- **Parent block (expanded)**: chevron ▼ + concentric circle bullet.
- **Parent block (collapsed)**: chevron ▶ + concentric circle bullet.
- Clicking the chevron toggles expand/collapse.
- Clicking the bullet hoists the block (focuses it as the root of the current view).
- Hoisted view: breadcrumb trail above content, back button to previous view.
- Moving a collapsed block moves all hidden children with it.
- Deleting a collapsed block that has children prompts the user before proceeding.

---

## 11. Outliner UI

### 11.1 Block Anatomy

Each block in the UI is composed of:

- **Gutter**: bullet or chevron, serves as drag handle
- **Indent line**: vertical line showing nesting depth, visible on hover
- **Content area**: `<div contenteditable>` for this block's text
- **Type indicator**: subtle visual cue for primitive type or supertag, if present
- **Children**: recursively rendered blocks, indented beneath the parent

### 11.2 Block States

| State | Description |
|-------|-------------|
| Default | Rendered content, no cursor |
| Focused | Cursor active in contenteditable, block highlighted |
| Selected | Block marked as selected in multi-block selection mode |
| Collapsed | Children hidden, chevron pointing right |
| Expanded | Children visible, chevron pointing down |
| Hoisted | This block is the current view root |
| Orphaned | Source block deleted, content frozen, visual indicator shown |
| Embed | Live clone of a Library block, visually distinct |

### 11.3 Focus and Cursor Management

Focus management is explicit and synchronous throughout. After any tree operation, the correct block is focused and the cursor is placed at the correct position directly via DOM API — never relying on browser default focus behaviour.

Rules:
- **After Enter (split)**: new block is focused, cursor at start of new block.
- **After Backspace merge**: surviving block is focused, cursor at the exact join point (length of original first block's content).
- **After Tab (indent)**: same block remains focused, cursor position preserved.
- **After Shift+Tab (outdent)**: same block remains focused, cursor position preserved.
- **After block deletion (empty block)**: focus moves to the block above, cursor at its end.
- **After Modifier+Arrow move**: same block remains focused, cursor position preserved.
- **On arrow navigation Up/Down**: cursor column is preserved — navigating up from column 5 lands at column 5 of the block above (or end of line if shorter).

The virtualiser must keep the focused block rendered in the DOM at all times, even if it scrolls off screen. Focus must never be lost because a block was unmounted by the virtualiser.

### 11.4 Keyboard Model

All keys listed below are intercepted at the outliner level via `keydown` on the container, before the contenteditable processes them. The contenteditable only receives character insertion, inline navigation within a block, and standard selection shortcuts.

#### Structural operations

| Key | Condition | Action |
|-----|-----------|--------|
| `Enter` | Cursor mid-line | Split block at cursor. Tail becomes new sibling. Focus new block, cursor at start. |
| `Enter` | Cursor at end | Create new empty sibling below. Focus it. |
| `Enter` | Cursor at start | Create new empty sibling above. Cursor stays in original block. |
| `Enter` | Block is empty, depth > 0 | Outdent block (Workflowy behaviour). Each subsequent Enter on empty block outdents one further level. |
| `Enter` | Block is empty, depth = 0 | No-op (already at root level). |
| `Shift+Enter` | Any | Create new child block (first child). Focus it. |
| `Alt+Enter` | In a block, a pill or a title | Open the block's note (an empty one if it has none), caret at its end. In the note, `Alt+Enter` or `Escape` goes back to the block's text, and `Enter` creates a new block below, as at the end of the block's text; a note holds no line breaks. |
| `Backspace` | Cursor at start, block has content | Merge with block above: append this block's content to end of block above, delete this block, focus block above at join point. |
| `Backspace` | Block is empty, no children, no note | Delete block, focus block above at its end. |
| `Backspace` | Block is empty, has children | No-op. Cannot delete a non-empty parent silently. |
| `Delete` | Cursor at end of block | Merge next sibling's content into this block (inverse of Backspace merge). |
| `Tab` | Single block focused | Indent: make child of block immediately above. If no block above, no-op. |
| `Tab` | Multi-block selected | Indent all selected blocks. |
| `Shift+Tab` | Single block focused | Outdent: make sibling of parent, placed after parent. |
| `Shift+Tab` | Multi-block selected | Outdent all selected blocks. |
| `Modifier+↑` | Single block | Move block up among siblings. Children travel with it. |
| `Modifier+↓` | Single block | Move block down among siblings. Children travel with it. |
| `Modifier+↑` | Multi-block selected | Move selection up. |
| `Modifier+↓` | Multi-block selected | Move selection down. |

#### Navigation

| Key | Action |
|-----|--------|
| `↑` | Move cursor to block above. Preserve column position. If at first block, no-op. |
| `↓` | Move cursor to block below. Preserve column position. If at last block, no-op. |
| `↑` at start of block | Move cursor to end of block above. |
| `↓` at end of block | Move cursor to start of block below. |
| `Home` | Move cursor to start of line. |
| `End` | Move cursor to end of line. |
| `Cmd/Ctrl+Home` | Move cursor to very first block in view. |
| `Cmd/Ctrl+End` | Move cursor to very last block in view. |

#### Selection

| Key | Action |
|-----|--------|
| `Cmd/Ctrl+A` (first press) | Select all text in current block. |
| `Cmd/Ctrl+A` (second press) | Switch to block-selection mode; select all blocks in current view. |
| `Shift+↑` / `Shift+↓` | Extend block selection up/down. |
| `Shift+Click` | Select range of blocks from current to clicked. |
| `Escape` | Clear block selection, return to normal cursor mode. |

#### Block operations

| Key | Action |
|-----|--------|
| `Cmd/Ctrl+D` | Duplicate block (and all children) as next sibling. |
| `Cmd/Ctrl+Enter` | Cycle the checkbox: add it, tick it, take it off (§5.6). On a selection, every selected row. |
| `Cmd/Ctrl+Z` | Undo last operation. |
| `Cmd/Ctrl+Shift+Z` / `Cmd/Ctrl+Y` | Redo. |
| `Backspace` / `Delete` | On multi-block selection: delete all selected blocks (with confirmation if any have children). |

### 11.5 Split and Merge Semantics

Split and merge are pure string operations on the block's text content. They do not involve editor transactions, normalisation passes, or framework state.

**Split** (Enter mid-line):
1. Read cursor offset from the contenteditable.
2. Compute `head = content.slice(0, offset)` and `tail = content.slice(offset)`.
3. Update current block's content to `head`.
4. Create new block with content `tail`, inserted as next sibling.
5. Write both to org file.
6. Focus new block's contenteditable, set cursor to position 0.

**Merge** (Backspace at start):
1. Find the block immediately above in the flattened visible order.
2. Compute `joinPoint = blockAbove.content.length`.
3. Set `blockAbove.content = blockAbove.content + currentBlock.content`.
4. Transfer current block's children to block above (appended after block above's existing children).
5. Delete current block.
6. Write to org file.
7. Focus block above's contenteditable, set cursor to `joinPoint`.

### 11.6 Undo / Redo

Undo and redo are implemented with an explicit history stack managed in the `useBlockEditor` hook. The stack records the full state delta for each committing operation (Enter, Backspace merge, Tab, Shift+Tab, block move, block delete, paste). Character-level typing is not individually recorded — the stack captures the block's content on focus and compares on blur, recording a single content-change entry per editing session on each block.

The browser's native `execCommand` undo is disabled. All undo/redo goes through the explicit stack.

### 11.7 Paste Handling

**Paste plain text:**
- Single line: insert at cursor position as normal text insertion.
- Multiple lines: each line becomes a sibling block. Lines are inserted after the current block. The current block retains content up to the cursor; the first pasted line is appended to it.

**Paste org content (from another Aleph block or org file):**
- Hierarchy is preserved. Indented content becomes children.
- Block IDs are stripped and regenerated — pasted blocks are always new independent copies.

**Paste into a collapsed block:**
- Block is expanded first, then paste proceeds normally.

### 11.8 Multi-Block Selection Model

The outliner maintains two distinct selection concepts:

- **Cursor focus**: which block has the active text cursor. Always exactly one block (or none).
- **Block selection**: a set of blocks marked as selected. Used for bulk operations.

These are independent. A block can be selected without having the cursor. Entering block-selection mode (via Cmd+A second press, or Shift+Arrow) does not move the cursor.

Operations that apply to a multi-block selection: delete, Tab indent, Shift+Tab outdent, Modifier+Arrow move, copy, cut.

### 11.9 Drag and Drop

Blocks are draggable via the gutter (the bullet/chevron area). Supports reordering among siblings and reparenting to a new parent. Children always travel with their dragged parent. A visual drop indicator (line or highlight) shows the target position during drag. Drag and drop is MVP.

### 11.10 @ Mention Autocomplete

Triggered by typing `@` in any block's contenteditable. Renders a floating autocomplete dropdown above or below the cursor. Fuzzy searches the SQLite index across all blocks, with extra weight to tagged/promoted blocks. Typing `@alice@` (the two-part handle prefix) switches to searching another user's public blocks, resolved via the well-known endpoint. Selecting a result inserts an org ID link inline; creating a new node from the typed text files it in the Library as a link target (§6.3). If the @mention is the sole content of the block on blur, it becomes a live embed.

### 11.11 Embed Rendering

Embedded blocks are rendered identically to regular blocks with a subtle visual distinction (e.g. left border accent or background tint). Hovering shows a tooltip indicating the source location. Editing an embed propagates to all instances.

Orphaned embeds (source block deleted) show a distinct visual treatment (muted colour, dashed border) and a small explanatory indicator.

### 11.12 Hoisting & Breadcrumbs

When a block is hoisted, the view re-renders with that block as the top-level node. A breadcrumb bar appears above the content area showing the full path from the workspace root to the hoisted block. Each breadcrumb is clickable to navigate up. A back button returns to the previous view.

### 11.14 Backlinks UI

Backlinks are displayed at the bottom of every block when it is open or hoisted, as a collapsible section labelled "Referenced by." Each backlink shows the referencing block's content (truncated), its location context, and a click target to navigate to that location. Always rendered — not hidden behind a toggle. On blocks with no backlinks, the section is hidden.

---

## 12. Visual Graph *(post-MVP)*

### 12.1 Overview

A dedicated full-screen view rendering blocks as nodes and relationships as edges.

### 12.2 Graph Modes

**Global mode**: shows all tagged blocks (Library members) and any block with at least one link or backlink.

**Local mode**: centers on the currently viewed or hoisted block and shows its connections to a user-adjustable depth.

### 12.3 Edges

- Block links and backlinks
- Supertag relationships (block → its supertag type)
- Cross-workspace and public block connections *(deferred)*

### 12.4 Node Visual Differentiation

- **Node size**: reflects number of connections
- **Node colour**: reflects supertag type

### 12.5 Layout

Hybrid force-directed layout. First render: deterministic force-directed with fixed seed. Subsequent renders: positions loaded from SQLite index. New nodes placed by algorithm; existing nodes stay in place. Manual arrangement saved immediately.

**Library candidates:** D3-force, Cola.js.

### 12.6 Interaction

- Click a node: navigate to that block
- Hover a node: preview tooltip
- Scroll/pinch: zoom
- Drag canvas: pan
- Drag node: reposition and save

### 12.7 Filtering

Filter by supertag type, connection depth, or date range. Non-destructive.

---

## 13. UI & Layout

### 13.1 Tabs

Any block openable in a separate tab. Browser-style tab bar at top. Tabs persist across sessions. Split view: post-MVP.

### 13.2 Default Home

Opens to today's Day node. User-configurable post-MVP.

---

## 14. Auth

Authentication is cryptographic. Identity is an ed25519 key pair stored locally. When publishing, the client signs each block with the private key. The instance verifies the signature — no password, no session token, no third-party auth provider.

The key pair is generated on first launch and stored encrypted (passphrase-protected) in the user's app data directory. The passphrase is set by the user and never leaves their device.

Key backup and recovery are the user's responsibility. Post-MVP: optionally export an encrypted key bundle to a trusted location.

---

## 15. Export

### 15.1 Native Export *(MVP)*

The org file is the primary export. A user can copy or move their `.org` file at any time — it is a complete, self-contained representation of their workspace, readable by Emacs and any org-compatible tool.

### 15.2 Manual Sharing Export *(MVP)*

On-demand, any block or subtree. Formats: org (native), Markdown (Obsidian-flavored), OPML, HTML.

### 15.3 Archival Export *(post-MVP)*

Hourly, silent, background. Produces a structured Obsidian vault on disk derived from the org file. Structure: day files, tagged block files in `Library/`, index file, untagged blocks nested in parent files. Markup: `[[links]]` and `![[embeds]]` per Obsidian spec.

---

## 16. AI Features *(all post-MVP)*

Provider-agnostic abstraction layer with pluggable default (Anthropic Claude or OpenAI, TBD). User-supplied API keys supported.

- **Tier 1 — Inline Block AI**: writing assistance, auto-fill, auto-tagging, generate structure.
- **Tier 2 — Graph-aware Chat**: block-level chat, read-only graph access, all writes via sandbox.
- **Tier 3 — Semantic Search**: vector embeddings per block, semantic mode in Search nodes. *(Implementation note: pgvector is the natural choice for PostgreSQL-backed instances. Self-hosted SQLite instances may use sqlite-vec or fall back to text-only search. The concrete approach is deferred — to be resolved when this tier is built.)*
- **Tier 4 — Agentic Functions**: schedule/event triggered, monitor network, sandbox output for user approval.

---

## 17. Deployment & Openness

### 17.1 Hosting Model

Aleph is hosted by its author and open to any user. Self-hosting is explicitly supported and documented.

Self-hosted deployment is packaged as Docker Compose. The localhost MVP uses the same configuration — the transition to a hosted or self-hosted instance is a configuration change, not a code change.

### 17.2 Open Block Format

Aleph's block format is org syntax — an established, documented open standard. The org file is the export. Any developer can read an Aleph workspace file without Aleph.

### 17.3 Public Block Addressability

Published blocks have three address forms:

| Form | Example | Used for |
|------|---------|----------|
| Display address (handle notation) | `@alice@her-aleph.com/block-uuid` | @mentions, sharing as text |
| HTTPS URL (on the wire) | `https://her-aleph.com/@alice/block-uuid` | Browser navigation, HTTP fetch |
| Canonical internal address | `pubkey:block-uuid` | Stored inside Aleph, stable forever |

**Mapping rule**: display address → HTTPS URL: strip `@domain` from the handle, prepend `https://domain/`. So `@alice@her-aleph.com/block-uuid` becomes `https://her-aleph.com/@alice/block-uuid`.

The HTTPS URL returns both a rendered page and structured data (JSON). The wire format is plain JSON with a documented schema; JSON-LD compatibility is a post-MVP layer.

### 17.4 Federation Readiness

The address syntax (`@alice@her-aleph.com/block-uuid`), the well-known handle resolution endpoint, and ed25519 content signing are all structurally compatible with federated identity models. No instance is authoritative for identity — the key pair is. Any compatible server can host any user's blocks. The protocol is designed to be open, documented, and implementable by anyone with an HTTPS server and a domain.

---

## 18. Data Model

### 18.1 The Org File

The canonical data store is a single `.org` file per workspace. Its structure:

```org
* Root
  :PROPERTIES:
  :ID: 00000000-0000-0000-0000-000000000001
  :END:
** Some block
   :PROPERTIES:
   :ID: <uuid>
   :END:
   Block content here.
** Another block
   :PROPERTIES:
   :ID: <uuid>
   :END:
   [[id:uuid-of-library-block][A reusable block]]

* Library
  :PROPERTIES:
  :ID: 00000000-0000-0000-0000-000000000002
  :END:
** A reusable block
   :PROPERTIES:
   :ID: <uuid>
   :END:
   Content here. Linked from other locations via [[id:...]] links.

* Days
  :PROPERTIES:
  :ID: 00000000-0000-0000-0000-000000000003
  :END:
** 2026-03-15
   :PROPERTIES:
   :ID: <uuid>
   :END:

* Schema
  :PROPERTIES:
  :ID: 00000000-0000-0000-0000-000000000007
  :END:
** Tags
   :PROPERTIES:
   :ID: 00000000-0000-0000-0000-000000000004
   :END:
** Properties
   :PROPERTIES:
   :ID: 00000000-0000-0000-0000-000000000005
   :END:
```

Every block is an org heading. Nesting encodes parent/child. Sequence encodes sibling order. The `:ID:` property is the stable UUID address. Tags on headings encode supertags. `:PROPERTIES:` drawers encode block properties.

### 18.2 SQLite Index (Derived)

The SQLite database is a structured, queryable index derived from the org file. It is rebuilt by parsing the org file and is never written to independently. It exists to serve fast queries that would be expensive to run against the raw file.

All data access from the React frontend goes through Tauri's IPC command layer — the frontend never touches SQLite or the org file directly.

```sql
-- Block identity and content. Derived from org file.
CREATE TABLE blocks (
  id          TEXT PRIMARY KEY,  -- UUID v4, matches org :ID:
  content     TEXT NOT NULL DEFAULT '',  -- org syntax
  type        TEXT,              -- primitive type or null
  created_at  INTEGER NOT NULL,  -- Unix ms
  updated_at  INTEGER NOT NULL
);

-- Structural positions. Derived from org file heading nesting and sequence.
CREATE TABLE placements (
  id          TEXT PRIMARY KEY,  -- UUID v4
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  parent_id   TEXT REFERENCES placements(id) ON DELETE CASCADE,  -- null = root
  position    REAL NOT NULL,     -- fractional index derived from heading sequence
  created_at  INTEGER NOT NULL
);

-- Tags (supertags). Derived from org heading tags.
CREATE TABLE block_tags (
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  tag         TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (block_id, tag)
);

-- Properties. Derived from org :PROPERTIES: drawers.
CREATE TABLE block_properties (
  id          TEXT PRIMARY KEY,
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  value       TEXT,
  source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- Soft delete. Trashed blocks are excluded from the index until restored or purged.
CREATE TABLE trash (
  block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  trashed_at  INTEGER NOT NULL
);
```

### 18.3 Special Block IDs

The three special blocks have stable, hardcoded IDs seeded on first run:

```
ROOT_BLOCK_ID    = "00000000-0000-0000-0000-000000000001"
LIBRARY_BLOCK_ID = "00000000-0000-0000-0000-000000000002"
DAYS_BLOCK_ID    = "00000000-0000-0000-0000-000000000003"
```

### 18.4 Fractional Indexing

Sibling order in the SQLite index uses a `REAL` position value derived from heading sequence in the org file. When writing back to the org file, heading sequence is the canonical order — fractional positions are the index's representation of that order, not the other way around.

### 18.5 Published Graph Schema (Stub)

The published graph is stored by the instance server (`packages/api`). The MVP stub is minimal. The instance database is PostgreSQL for hosted deployments and may be SQLite for self-hosted single-user deployments.

```sql
-- Instance DB: MVP stub. This schema covers the publishing flow.
-- It will be extended as post-MVP features (multiplayer, notifications, etc.) are built.

-- published_blocks: blocks pushed to this instance
CREATE TABLE published_blocks (
  id           TEXT PRIMARY KEY,          -- UUID v4, matches org :ID:
  author_pubkey TEXT NOT NULL,            -- ed25519 public key (hex)
  content      TEXT NOT NULL,             -- org syntax block content
  type         TEXT,                      -- primitive type or null
  parent_id    TEXT,                      -- canonical parent (pubkey:uuid or null)
  signature    TEXT NOT NULL,             -- ed25519 signature (hex)
  created_at   TIMESTAMPTZ NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL
);

-- handles: maps short name → pubkey for this instance's well-known endpoint.
-- The instance serves GET /.well-known/aleph.json dynamically from this table.
-- Self-hosted operators can bypass this by serving a static .well-known/aleph.json
-- from their web server; the instance verifies by pubkey only and doesn't require
-- its own handles table to be the authoritative resolver.
CREATE TABLE handles (
  name         TEXT PRIMARY KEY,          -- e.g. "alice" (local handle on this instance)
  pubkey       TEXT NOT NULL UNIQUE,      -- ed25519 public key (hex)
  created_at   TIMESTAMPTZ NOT NULL
);
```

### 18.6 Indexes (Initial)

```sql
CREATE INDEX idx_placements_parent  ON placements(parent_id);
CREATE INDEX idx_placements_block   ON placements(block_id);
CREATE INDEX idx_block_tags_tag     ON block_tags(tag);
CREATE INDEX idx_block_tags_block   ON block_tags(block_id);
```

---

## 19. Open Questions & Deferred Decisions

| Topic                                         | Status                           |
|-----------------------------------------------|----------------------------------|
| Desktop framework                             | Tauri ✓                          |
| Block ID format                               | UUID v4 ✓                        |
| Canonical local store                         | Single org file ✓                |
| Local index                                   | SQLite (derived from org file) ✓ |
| Org syntax for block content                  | org-mode ✓                       |
| Block editor                                  | Plain contenteditable per block ✓ |
| JS org parser                                 | uniorg (candidate) ✓             |
| Rust org parser                               | org-rs (candidate, TBD)          |
| SQLite library                                | rusqlite (Tauri/Rust backend) ✓  |
| Location model                                | Blocks + placements (index) ✓    |
| Undo/redo history stack implementation        | Explicit stack in useBlockEditor hook ✓ |
| Identity model                                | ed25519 key pair ✓               |
| Handle resolution protocol                    | NIP-05 style well-known endpoint ✓ |
| Block address format                          | Display: `@alice@host/uuid`; URL: `https://host/@alice/uuid`; canonical: `pubkey:uuid` ✓ |
| Handle registration model                     | Instance DB by default; static well-known file override supported ✓ |
| Author ID in private blocks                   | None — authorship is published-layer only (`author_pubkey`) ✓ |
| Published graph backend                       | Instance server (`packages/api`) ✓ |
| Default hosted instance                       | aleph.so ✓                       |
| Auth mechanism                                | ed25519 content signing ✓        |
| Instance DB (self-hosted)                     | SQLite or PostgreSQL (TBD)       |
| Wire format for published blocks              | Plain JSON with documented schema (JSON-LD post-MVP) |
| Key backup / recovery UX                      | Post-MVP                         |
| Multi-device key sync                         | Post-MVP (manual export/import for MVP) |
| Virtual rendering library for outliner        | Not yet chosen                   |
| CRDT library (Yjs vs Automerge)               | Post-MVP                         |
| Graph library (D3-force vs Cola.js)           | Post-MVP                         |
| AI provider (Claude vs OpenAI)                | Post-MVP                         |
| Semantic search vector store (pgvector vs sqlite-vec) | Deferred — resolve when Tier 3 is built |
| Version cap (exact number)                    | Post-MVP (~50–100)               |
| Contextual per-instance children              | Post-MVP                         |
| Command palette & slash commands              | Post-MVP                         |
| Split view                                    | Post-MVP                         |
| Additional Search node views                  | Post-MVP                         |
| Multi-workspace support                       | Post-MVP                         |
| Mobile apps                                   | Post-MVP                         |
| Aleph-managed cloud sync (revenue model)      | Post-MVP                         |
| aleph-mode (headless Emacs client)            | Post-MVP community target        |
| Federation / ActivityPub compatibility        | Long-term ambition               |
| Public block structured data format (JSON-LD) | Post-MVP                         |
| Open block format spec                        | Post-MVP                         |
| Published graph full schema                   | MVP stub in §18.5; extended as post-MVP features are built |
| Sync conflict model (published graph)         | Post-MVP                         |
| Archival export                               | Post-MVP                         |
| Functions                                     | Design decided (§6.8); implementation post-MVP |
| Notification system                           | Post-MVP                         |

---

*Last updated: March 2026. Draft 18 — Programmable functions design decided: tree-as-AST model (nesting = composition), built-in primitive library, user-defined functions via `#function`/`#call`/`#bind`/`#ref` block types, named intermediates for readability, computed output as system-owned annotation, org file representation specified, JS `#native` escape hatch deferred. Evaluation model: local-only at MVP, published functions evaluated locally by embedder's client post-MVP, server-side evaluation never, block query primitives resolve against caller's local graph. Draft 17: Decentralized identity and publishing model adopted: ed25519 key pairs, NIP-05 style handle resolution, no centralized registry, instance-hosted published graph. Two-application architecture clarified: `packages/desktop` (client) and `packages/api` (instance server). Supabase Auth and Supabase backend removed. Four follow-on decisions recorded: three-form block addressing (display/URL/canonical), authorship is published-layer only, handle registration via instance DB with static-file override option, semantic search vector backend deferred.*
