# Aleph — Product Specification (Draft 12)

> A tool for thought. Everything is a block. Every block is addressable. The network is open.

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

```
aleph/
  packages/
    desktop/    ← Tauri shell + React frontend (TypeScript)
    api/        ← tRPC backend for published graph (Node.js, TypeScript)
    shared/     ← Shared types, constants, utilities
  docs/
    spec.md     ← Full product specification (read this for context)
  CLAUDE.md     ← This file
  docker-compose.yml
  .env.example
```

New capabilities are added as new packages. Nothing is bolted onto existing ones.

---

## Two Layers — Keep Them Separate

Aleph has two distinct layers that share a block model but are otherwise independent:

- **Private graph**: local SQLite, no server required, no auth required.
- **Published graph**: Supabase-backed, tRPC API, requires auth.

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

### 5. Multi-tenancy in the published graph
Every new table in the published graph must include:
- `workspace_id` (tenant isolation)
- `created_at`, `updated_at`
- `author_id` where applicable
Every new table must have a Supabase RLS policy in the same migration.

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

Aleph is not just a personal tool. Every user's workspace is a node in a larger graph of publicly addressable knowledge. A block in Aleph has a real address — `@handle/block-identifier` — that resolves across the network. Public blocks are embeddable by anyone. The data format is open and Obsidian-compatible. Self-hosting is a first-class deployment model, not an afterthought.

The goal is to be the best personal knowledge tool someone has ever used — and to make every architectural decision as if that tool might one day become infrastructure for a more open, networked, democratic web of thought.

### 1.4 The Honest Constraints

Aleph is a solo passion project built with AI assistance. It will not ship the federated knowledge graph on day one. The MVP is a single-player, localhost-first outliner that gets the core block model right. Every post-MVP decision is evaluated against the question: does this open or close the door to the larger ambition?

### 1.5 MVP Scope

The MVP is a local-first desktop app built with Tauri. No server, no account, and no internet connection are required to use it. The private graph lives in a local SQLite database.

**What's in the MVP:**
- The outliner with keyboard navigation and drag-and-drop
- The block model: tagging, the Library, primitive type detection
- Day nodes as the default home
- Basic Search nodes (list view, live reactive)
- Backlinks as first-class UI
- Thin publishing: publish a block to a public URL (`aleph.so/@handle/block-title`), embeddable by other Aleph users via @mention

**What's explicitly out of the MVP:**
- Versioning history and the orphan/detachment flow — ship simple deletion first
- Visual graph
- Rich text formatting
- Cross-workspace @mention search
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
- Your data is always yours — portable, exportable, Obsidian-compatible.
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
    desktop/    ← Tauri shell + React frontend (TypeScript)
    api/        ← tRPC backend for published graph (Node.js, TypeScript)
    shared/     ← Shared TypeScript types, constants, utilities
  docs/
    spec.md
  CLAUDE.md
  docker-compose.yml
  .env.example
```

The desktop package contains both the Tauri shell and the React frontend. The api package is only needed for the published graph. New capabilities are added as new packages.

### 3.2 Two Layers, Clean Interface

The private graph and the published graph are separate systems that share a block model. The frontend never conflates them. Operations on private blocks go through the local SQLite layer. Operations on published blocks go through tRPC to Supabase. The data service interface abstracts this so the UI layer never needs to know which layer it is talking to.

### 3.3 Frontend Never Touches the Database Directly

All local data access goes through a local data service. All remote data access goes through tRPC. Business logic lives in services, not in components or routers. React components render UI and call hooks. Hooks call services. Services talk to SQLite or tRPC.

### 3.4 Shared Types First

When implementing any feature touching multiple packages, define shared TypeScript types in `packages/shared/` first. Types are the contract between layers — they come before implementation.

### 3.5 Environment Variables — No Hardcoding

All environment-specific values live in environment variables, validated at startup. An `.env.example` documents every required variable. This applies to the published graph layer — the local layer has no environment-specific configuration by design.

### 3.6 Rendering Decoupled from Querying

Search node results are fetched by a query layer independent of how they are displayed. New view types are new renderers, not changes to the query system.

### 3.7 AI Provider Abstraction

All AI calls go through a provider-agnostic interface. Swapping providers is a configuration change, not a code change.

### 3.8 Multi-Tenancy in the Published Graph

Every table in the published graph includes `workspace_id` and Supabase RLS policies enforce isolation. This supports future multi-user hosting and optional cloud sync as a paid service.

### 3.9 Scalability

Avoid server-side in-memory shared state. Background jobs must be queueable and retriable.

---

## 4. Tech Stack

Aleph has two distinct layers with different infrastructure needs:

**Private graph (local)** — runs entirely on the user's machine. No server, no account, no internet connection required. This is the default and primary experience.

**Published graph (network)** — the subset of blocks the user has chosen to publish. Requires a server. Runs on Supabase. Users who never publish never need this layer.

| Layer | Technology | Required for |
|---|---|---|
| Desktop shell | Tauri | Both |
| Frontend | React (TypeScript) | Both |
| Editor framework | TipTap | Both |
| Local DB | SQLite (via Tauri/rusqlite) | Private graph |
| Backend | Node.js (TypeScript) | Published graph |
| API | tRPC | Published graph |
| Remote DB | PostgreSQL via Supabase | Published graph |
| Auth | Supabase Auth | Published graph |
| File Storage | Supabase Storage (S3-backed) | Published graph |
| Containerization | Docker Compose | Published graph (self-hosted) |

### 4.1 Why Tauri
Tauri uses the system's native WebView and a Rust backend, making it significantly lighter and faster than Electron. The frontend remains React — nothing changes in the UI layer. The Rust required for Aleph is minimal: SQLite access via rusqlite, file system operations, and IPC commands between the frontend and backend. These patterns are well-documented and within the range of what Claude Code can handle reliably. For a tool where feel and performance are part of the product, Tauri is the right choice.

### 4.2 Local Database
The private graph is stored in SQLite via rusqlite, accessed from Tauri's Rust backend. SQLite is the right choice for a local-first desktop app: fast, zero-config, single-file, and trivially portable. The database file lives in the user's app data directory and can be backed up, synced, or moved by the user freely.

### 4.3 Cross-Device Sync (Private Graph)
Bring your own sync for the MVP. The SQLite database file can be placed in any folder synced by iCloud, Dropbox, Syncthing, or similar. Aleph does not manage this sync — it just reads and writes to wherever the file lives. Aleph-managed optional cloud sync is a post-MVP consideration and a potential revenue source.

### 4.4 Publishing Flow
Publishing a block pushes it (and its relevant context) to the Supabase-backed published graph, where it receives a public address (`@handle/block-identifier`) and becomes part of the network. Updates to published blocks are manual — the user explicitly pushes changes when ready. Unpublishing removes the block from the public graph; the local copy is unaffected.

### 4.5 Multi-Tenancy
Every table in the published graph includes `workspace_id` and Supabase RLS policies enforce tenant isolation. This supports a future where Aleph hosts multiple users on shared infrastructure, or where users pay for managed cloud sync.

---

## 5. Block Model

### 5.1 Everything is a Block

The entire workspace is a tree (and graph) of blocks. Blocks have:

- A unique, stable ID (their address)
- A parent, siblings, and optionally children
- A primitive type (optional, auto-detected)
- Zero or more supertags
- Zero or more properties (schema-level or ad hoc)
- Content (plain text for MVP; rich text post-MVP)
- Author ID and timestamp on every create/edit operation

### 5.2 Primitive Types

Primitive types are assigned automatically based on block content. System-level, cannot be user-defined. The user can override the inferred primitive. Plain text blocks have no primitive type — text is the baseline typeless state.

**MVP primitives:** Text, URL, Image, Number, Date/Time, Location, File/Attachment, Boolean.

Image and File content is stored in Supabase Storage; the block stores a reference URL and metadata.

### 5.3 Supertags

User-defined or system-defined typed schemas applied to blocks. They define schema-level properties. Applying a user supertag promotes the block to Library. System supertags (e.g. `#day`, `#tag`) do not trigger promotion.

### 5.4 Properties

- **Schema-level**: defined on a supertag, inherited by all blocks of that type.
- **Ad hoc**: assigned freely to any individual block regardless of type.

Both kinds are queryable by Search nodes.

---

## 6. Special Block Types

### 6.1 Root
One per workspace. The single top-level entry point of the workspace hierarchy.

### 6.2 Library
The canonical layer of the workspace. Universal registry of all promoted blocks — not a per-type collection. In the Markdown export, represented as an index file with wiki links to every block it contains.

### 6.3 Days
Built-in daily note nodes. Today's Day node is auto-created on app open; others on demand. Default home on launch (user-configurable post-MVP). Roles: capture/inbox, journal, task list, daily anchor. Tagged with system tag `#day` — not promoted to Library.

### 6.4 Properties
Schema-level field definitions. Defined on supertags or assigned ad hoc. Queryable by Search nodes.

### 6.5 Search Nodes
Live, reactive filtered views. Query by type, property values, full text, date ranges, relative queries, schema or ad hoc properties. List view only for MVP. Rendering layer decoupled from query layer. Post-MVP: semantic vector matching mode.

**Factory defaults**: Aleph ships with a set of pre-built Search nodes to ensure discoverability out of the box — e.g. "All tagged blocks," "All blocks by type," "Recently modified." Users can edit or delete these and create their own. Factory defaults are the primary discoverability mechanism for the Library.

### 6.6 Functions *(post-MVP)*
Read property values as inputs; output results as children. System-protected and user-created variants. Includes agentic functions (schedule/event triggered, sandbox output). Fully deferred.

---

## 7. The Embedding & Promotion Model

### 7.1 No "Original vs. Reference"
All instances of a block are identical clones. Edits propagate to all instances by default.

### 7.2 Promotion Triggers
A block is automatically promoted to Library when any of the following occur:

1. **Tagged with a user supertag** — promoted to Library, original location becomes an embed reference.
2. **Embedded in a second location** — promoted to Library, both locations become embed references.
3. **@mention as sole block content** — becomes a live embed of the referenced block, which is promoted to Library.

The Library is the canonical home for any block with identity beyond its immediate context. It provides a stable address for Search node navigation, @mention autocomplete resolution, and Search result linking. When a Search node returns a promoted block, it navigates to its Library entry, with backlinks showing all locations where it appears.

### 7.3 Demotion
A block is demoted back to inline when all of the following are true:

- It has no user supertag.
- It exists in only one location.

Demotion is automatic when conditions no longer apply — e.g. a tag is removed and the block has only one location remaining, or all but one embed is detached.

### 7.4 Edit Propagation
All edits (content and children) propagate to all instances by default. Post-MVP: contextual per-instance children.

### 7.5 Backlinks
Every block displays its backlinks as a first-class element of the UI — all blocks that reference or embed it, visible when the block is open or hoisted. Backlinks are not a separate panel or mode; they are always present as part of the block's context.

For clones and promoted blocks in particular, backlinks serve as the primary way to understand where a block is used and navigate between its locations. This complements the Library as a canonical home — the Library tells you what the block is, backlinks tell you where it lives.

---

## 8. Deletion & Link Integrity

### 8.1 MVP Deletion Model
Deletion in the MVP is simple. Deleted blocks go to a trash can and are recoverable. Permanently deleting (emptying trash) removes the block. Embeds of deleted blocks show a tombstone — a visual indicator that the source block no longer exists, with no content preserved. No orphan flow, no version freezing, no author identity stripping. Simple and shippable.

### 8.2 Emptied Blocks = Deleted Blocks
A block emptied of all content and then blurred is automatically moved to trash. Empty blocks are never persisted as live.

### 8.3 Deleting a Block With Multiple Locations
Deleting from one location detaches it from that location only. When deleting the last remaining location, the system warns the user before proceeding.

### 8.4 Circular Embed Prevention
The system detects and prevents circular embed chains. When an @mention would create a cycle, the system rejects it and notifies the user.

### 8.5 Versioning & Orphan Flow *(post-MVP)*
The full versioning, version history, orphan detachment, and restoration model described below is designed and deferred. It will be implemented once the core block model is stable and in use.

**Versioning (post-MVP):** New version saved on blur. Version cap per block (~50–100). Oldest versions silently pruned. History scoped to public lifetime — pre-public history private to author.

**Orphaned embeds (post-MVP):** When a block is permanently deleted, content survives in embed locations, flagged visually. Author identity stripped. Each embedder prompted to choose which version to freeze. Restoration from trash notifies embedders and offers re-link.

**Notification system (post-MVP):** Required for orphan prompts, restoration notices, re-link invitations. Design not yet specified.

---

## 9. Network & User Model

### 9.1 Private Graph (Default)
The private graph is fully local. No account, no server, no internet connection required. This is the default and primary experience. Everything in the outliner, Library, versioning, and deletion model operates entirely locally.

### 9.2 Publishing — The Gateway to the Network *(MVP: thin)*
Publishing is a deliberate, meaningful act — the transition from private thought to public knowledge. The MVP publishing flow is intentionally thin:

1. User creates an account and chooses a handle (required only for publishing)
2. User right-clicks a block and selects "Publish"
3. Block is pushed to Supabase and becomes accessible at `aleph.so/@handle/block-title`
4. That URL returns a readable page; other Aleph users can embed it via @mention

That's it for MVP. No version history on published blocks. No orphan flow. No cross-workspace search. Just: this block is on the web, it has an address, someone else can reference it.

Updates to published blocks are manual — the user explicitly pushes changes. Unpublishing removes the block from the public graph; the local copy is unaffected.

### 9.3 User Identity
Users who publish have a unique chosen **@handle**. Globally unique across the network. Full block address: `@handle/block-identifier`. No account is required for private-only use.

### 9.4 Public Blocks
- Read-only for anyone with the link.
- Visitors can copy the block to their own workspace (deep detached clone).
- Visitors can embed it as a live read-only mirror.
- Edit sharing and per-user permission grants are post-MVP.

### 9.5 Cross-Workspace Addressing *(post-MVP)*
`@handle/search-term` syntax for addressing public blocks across the network. Users can browse another user's public workspace as a profile. User links stored as regular blocks — no follower mechanics.

### 9.6 Multiplayer *(post-MVP)*
Real-time collaborative editing is deferred. When implemented: CRDT-based (Yjs or Automerge, TBD). The local data service write path is designed to accommodate this.

### 9.7 Cross-Device Sync (Private Graph)
Bring your own sync for the MVP — place the SQLite database file in any synced folder (iCloud, Dropbox, Syncthing). Aleph-managed optional cloud sync is a post-MVP consideration and a potential revenue source.

---

## 10. Editor & Interaction Model

### 10.1 Text Editing
Plain text (MVP). Rich text post-MVP. Always-editable.

### 10.2 Block @ Mentions
`@` → fuzzy search across all blocks, extra weight to tagged blocks. `@handle/` → fuzzy search across another user's public blocks. Sole @mention content → automatic embed.

### 10.3 Keyboard Shortcuts

| Key | Action |
|---|---|
| `Tab` | Indent |
| `Shift+Tab` | Outdent |
| `Enter` | New sibling block |
| `Shift+Enter` | New child block |
| `Backspace` on empty block | Delete block |
| `Arrow keys` | Navigate between blocks |
| `Consecutive Enters` | Progressively outdent |
| `Modifier + Arrow Up/Down` | Move block (children travel with it) |

### 10.4 Drag and Drop *(MVP)*
Reorder siblings or reparent via drag. Children always travel with parent.

### 10.5 Collapsing & Hoisting
- Childless: simple bullet.
- Parent: chevron + double/concentric bullet.
- Click chevron: expand/collapse.
- Click bullet: hoist (focus block as root).
- Hoisted navigation: breadcrumb trail + back button.

---

## 11. Outliner UI

### 11.1 Editor Framework: TipTap

The block editor is built on TipTap (which sits on ProseMirror). TipTap handles the hard editor primitives — cursor management, selection, keyboard events, clipboard — so the Aleph-specific logic can focus on block hierarchy, promotion, and embed rendering.

Each block's content area is a TipTap editor instance. The outliner itself (hierarchy, nesting, ordering) is managed by React, not by TipTap — TipTap is responsible for the content within a block, not the relationships between blocks.

### 11.2 Block Anatomy

Each block in the UI is composed of:

- **Gutter**: contains the bullet/chevron and is the drag handle
- **Indent line**: a vertical line showing nesting depth, visible on hover
- **Content area**: the TipTap editor instance for this block's text content
- **Type indicator**: subtle visual indicator of primitive type or supertag, if present
- **Children**: recursively rendered blocks, indented beneath the parent

### 11.3 Block States

Each block can be in one of the following visual states:

- **Default**: rendered content, cursor not present
- **Focused**: cursor active in the TipTap instance, block visually highlighted
- **Selected**: block selected (e.g. via keyboard block-selection mode), distinct from focused
- **Collapsed**: children hidden, chevron pointing right
- **Expanded**: children visible, chevron pointing down
- **Hoisted**: this block is the current root of the view
- **Orphaned**: source block was deleted, content frozen, visual flag shown
- **Embed**: block is a live clone of a block in Library, visually distinct from regular blocks

### 11.4 Bullet & Chevron System

- **Childless block**: simple filled circle bullet
- **Parent block (expanded)**: chevron ▼ + double/concentric circle bullet
- **Parent block (collapsed)**: chevron ▶ + double/concentric circle bullet
- Clicking the chevron toggles expand/collapse
- Clicking the bullet hoists the block (focuses it as the root of the current view)
- Both are in the gutter to the left of the content area

### 11.5 Keyboard Model

TipTap handles standard text editing keys within a block. The following keys are intercepted at the outliner level (above TipTap):

| Key | Action |
|---|---|
| `Tab` | Indent block (make child of block above) |
| `Shift+Tab` | Outdent block |
| `Enter` | Create new sibling block below |
| `Shift+Enter` | Create new child block |
| `Backspace` on empty block | Delete block, move cursor to end of block above |
| `Arrow Up / Down` | Move cursor between blocks |
| `Modifier + Arrow Up` | Move block up among siblings (children travel with it) |
| `Modifier + Arrow Down` | Move block down among siblings (children travel with it) |
| `Consecutive Enters` | Progressively outdent — each Enter on an empty block outdents one level |

### 11.6 Drag and Drop

Blocks are draggable via the gutter (the bullet/chevron area serves as the drag handle). Dragging supports:

- **Reordering**: moving a block up or down among its siblings
- **Reparenting**: dropping a block onto another block to make it a child

Children always travel with their parent when dragged. A visual drop indicator (line or highlight) shows the target position during drag. Drag and drop is MVP.

### 11.7 @ Mention Autocomplete

Triggered by typing `@` in any block's content area. Renders a floating autocomplete dropdown:

- Fuzzy searches across all blocks in the workspace, with extra weight given to tagged/promoted blocks
- Typing `@handle/` switches to searching another user's public blocks
- Selecting a result inserts the block reference inline
- If the @mention is the sole content of the block when the block loses focus, it is automatically converted to a live embed

### 11.8 Embed Rendering

Embedded blocks (live clones) are rendered identically to regular blocks, with a subtle visual distinction (e.g. a left border accent or background tint) to indicate they are embeds. Hovering an embed shows a tooltip indicating the source location. Editing an embed propagates to all other instances.

Orphaned embeds use a distinct visual treatment (e.g. muted colour, dashed border) with a small indicator explaining the source block was deleted.

### 11.9 Hoisting & Breadcrumbs

When a block is hoisted (focused as the root of the view), the view re-renders with that block as the top-level node. A breadcrumb bar appears above the content showing the full path from the workspace root to the hoisted block. Each breadcrumb is clickable to navigate up. A back button allows returning to the previous view.

### 11.10 Virtual Rendering

For workspaces with large numbers of blocks, the outliner must virtualise rendering — only blocks visible in the viewport (plus a buffer above and below) are rendered in the DOM. This is critical for performance and must be designed in from the start, not added later.

### 11.11 Version History UI *(post-MVP)*

Accessible from a block's context menu. Opens a panel showing the block's version history (scoped to its public lifetime for non-authors). Each version shows a timestamp and a diff or snapshot of the content. The author can view all versions; others see only post-public history.

### 11.12 Backlinks UI

Backlinks are displayed at the bottom of every block when it is open or hoisted, as a collapsible section labelled "Referenced by" or similar. Each backlink shows:

- The referencing block's content (truncated if long)
- Its location context (parent block or Day node it lives in)
- A click target to navigate directly to that location

For Library blocks (tagged or multi-location), backlinks are the primary way to see all locations where the block is embedded or referenced. The backlinks section is always rendered — it is not hidden behind a toggle or separate mode. On blocks with no backlinks, the section is either hidden or shows an empty state.

---

## 12. Visual Graph *(post-MVP)*

### 12.1 Overview

The visual graph is a dedicated full-screen view, openable as a tab. It renders blocks as nodes and relationships as edges, providing a spatial map of the workspace that complements the linear outliner view.

### 12.2 Graph Modes

**Global mode**: shows all tagged blocks (Library members) and any block that has at least one link or backlink. Pure isolated untagged blocks are hidden by default. This keeps the graph meaningful rather than noisy.

**Local mode**: centers on the currently viewed or hoisted block and shows its connections to a user-adjustable depth. Switches automatically based on context — centering on the active block when browsing, or on the hoisted block when hoisted.

### 12.3 Edges

The graph visualises the following relationships as edges:

- Block links and backlinks
- Supertag relationships (block → its supertag type)
- Cross-workspace and public block connections *(TBD — deferred)*

### 12.4 Node Visual Differentiation

- **Node size**: reflects number of connections — more connected blocks appear larger
- **Node colour**: reflects supertag type — each supertag gets a consistent colour, untagged blocks use a neutral colour
- **Tagged vs untagged**: visually distinct at a glance

### 12.5 Layout

The graph uses a **hybrid force-directed layout**:

- **First render**: force-directed algorithm with a fixed seed per workspace — deterministic, organic clustering by connection density, consistent across sessions
- **Subsequent renders**: node positions loaded from the database — the graph looks exactly as the user last saw it
- **New nodes**: placed by the algorithm relative to their connections; existing nodes remain in place
- **Manual arrangement**: users can drag nodes to reposition them; positions are saved immediately to the database

This gives the graph a self-organising quality on first encounter and becomes a stable, learnable spatial map over time.

**Library candidates**: D3-force, Cola.js. Performance target: smooth and responsive up to thousands of nodes (comparable to Obsidian's graph view).

### 12.6 Interaction

- **Click a node**: navigate to that block in the outliner (opens in current tab or new tab)
- **Hover a node**: shows a preview tooltip with block content and metadata
- **Scroll/pinch**: zoom in and out
- **Drag canvas**: pan the graph
- **Drag node**: reposition and save

### 12.7 Filtering

Users can filter the graph by supertag type, connection depth, or date range. Filters are applied non-destructively — hidden nodes can be restored by clearing filters.

---

## 13. UI & Layout

### 11.1 Tabs
Any block openable in a separate tab. Browser-style tab bar at top. Tabs persist across sessions. Split view: post-MVP.

### 11.2 Default Home
Opens to today's Day node. User-configurable post-MVP.

---

## 14. Auth
Magic link (passwordless email) via Supabase Auth. Additional auth methods (OAuth providers, SSO) can be added post-MVP as user demand warrants.

---

## 15. Export

### 13.1 Manual Sharing Export *(MVP)*
On-demand, any block or subtree. Formats: Markdown (Obsidian-flavored), OPML, HTML.

### 13.2 Archival Export *(post-MVP)*
Hourly, silent, background. Produces a fully usable Obsidian vault on disk. Structure: day files, tagged block files in `Library/`, index file, untagged blocks nested in parent files. Markup: `[[links]]` and `![[embeds]]` per Obsidian spec. Access: File System Access API initially, companion app later.

---

## 16. AI Features *(all post-MVP)*

Provider-agnostic abstraction layer with pluggable default (Anthropic Claude or OpenAI, TBD). User-supplied API keys supported.

- **Tier 1 — Inline Block AI**: writing assistance, auto-fill, auto-tagging, generate structure. Block-level trigger, @mention context injection.
- **Tier 2 — Graph-aware Chat**: block-level chat, read-only graph access, all writes via sandbox.
- **Tier 3 — Semantic Search**: pgvector embeddings per block, semantic mode in Search nodes.
- **Tier 4 — Agentic Functions**: schedule/event triggered, monitor network, sandbox output for user approval.

---

## 17. Deployment & Openness

### 17.1 Hosting Model
Aleph is hosted by its author and open to any user. Self-hosting by individuals or organisations is explicitly supported and documented — it is a philosophical commitment to user autonomy, not an enterprise feature.

Self-hosted deployment is packaged as Docker Compose. The localhost MVP uses the same configuration — the transition to a hosted or self-hosted instance is a configuration change, not a code change.

### 17.2 Open Block Format
Aleph's block format is documented as an open spec. The Obsidian-compatible Markdown export is one expression of this. The goal is that any developer could read the spec and build a compatible client, importer, or exporter. This is aspirational for the MVP but shapes every data model decision.

### 17.3 Public Block Addressability
Public blocks are accessible via a standard HTTPS URL that returns both a rendered page and structured data (JSON or JSON-LD). This makes public blocks consumable by search engines, scrapers, and other tools — a small but meaningful step toward a web of thought.

### 17.4 Federation Readiness
The `@handle/block-identifier` address syntax is structurally compatible with federated identity models like ActivityPub. The architecture does not implement federation in the MVP, but no decision should foreclose it. In particular: user handles are globally unique, block addresses are namespaced by handle, and the API is designed to be open and documented.

---

## 18. Data Schema (Local — SQLite)

The local graph is stored in SQLite via rusqlite, accessed from Tauri's Rust backend. All data access from the React frontend goes through Tauri's IPC command layer — the frontend never touches SQLite directly.

### 18.1 Core Tables

```sql
-- Block identity and content. No position, no parent — location is in placements.
CREATE TABLE blocks (
  id          TEXT PRIMARY KEY,  -- UUID v4
  content     TEXT NOT NULL DEFAULT '',
  type        TEXT,              -- primitive type or null (text, url, date, etc.)
  created_at  INTEGER NOT NULL,  -- Unix ms
  updated_at  INTEGER NOT NULL
);

-- Every instance of a block appearing somewhere in the tree.
-- One block can have many placements. One placement per location.
CREATE TABLE placements (
  id          TEXT PRIMARY KEY,  -- UUID v4
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  parent_id   TEXT REFERENCES placements(id) ON DELETE CASCADE,  -- null = root
  position    REAL NOT NULL,     -- fractional indexing for sibling ordering
  created_at  INTEGER NOT NULL
);

-- Tags (supertags). Each block can have many tags.
CREATE TABLE block_tags (
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  tag         TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (block_id, tag)
);

-- Properties. Schema-level (from a tag) or ad hoc (per block).
CREATE TABLE block_properties (
  id          TEXT PRIMARY KEY,
  block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  value       TEXT,
  source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- Soft delete. Trashed blocks are invisible to everyone but the author.
CREATE TABLE trash (
  block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  trashed_at  INTEGER NOT NULL
);
```

### 18.2 Special Block IDs

Certain well-known blocks have stable, hardcoded IDs so they can always be found without a lookup:

```
ROOT_BLOCK_ID    = "00000000-0000-0000-0000-000000000001"
LIBRARY_BLOCK_ID = "00000000-0000-0000-0000-000000000002"
DAYS_BLOCK_ID    = "00000000-0000-0000-0000-000000000003"
```

These are seeded on first run and never deleted.

### 18.3 Fractional Indexing
Sibling order is stored as a `REAL` position value. New blocks are inserted at the midpoint between their neighbours (`(prev + next) / 2`). This avoids rewriting all sibling positions on every reorder. When precision runs out (positions become too close to differentiate), positions are rebalanced across the affected siblings.

### 18.4 Published Graph Schema (Stub)
The published graph lives in Supabase (PostgreSQL). The MVP stub is minimal — just enough to not block publishing later. Full schema is designed when publishing is built.

```sql
-- Supabase: stub only, not built for MVP
-- published_blocks: mirrors blocks that have been pushed to the network
-- users: @handle, auth linkage
-- Full schema TBD when publishing is implemented
```

### 18.5 Indexes (Initial)
```sql
CREATE INDEX idx_placements_parent  ON placements(parent_id);
CREATE INDEX idx_placements_block   ON placements(block_id);
CREATE INDEX idx_block_tags_tag     ON block_tags(tag);
CREATE INDEX idx_block_tags_block   ON block_tags(block_id);
```

---

## 19. Open Questions & Deferred Decisions

| Topic | Status |
|---|---|
| Desktop framework | Tauri ✓ |
| Block ID format | UUID v4 ✓ |
| Location model | Blocks + placements table ✓ |
| SQLite library | rusqlite (Tauri/Rust backend) ✓ |
| CRDT library (Yjs vs Automerge) | Post-MVP |
| Virtual rendering library for outliner | Not yet chosen |
| Graph library (D3-force vs Cola.js) | Post-MVP |
| AI provider (Claude vs OpenAI) | Post-MVP |
| Rich text editor library | Not yet chosen |
| Version cap (exact number) | Post-MVP (~50–100) |
| Contextual per-instance children | Post-MVP |
| Command palette & slash commands | Post-MVP |
| Split view | Post-MVP |
| Additional Search node views | Post-MVP |
| Multi-workspace support | Post-MVP |
| Mobile apps | Post-MVP |
| Aleph-managed cloud sync (revenue model) | Post-MVP |
| Federation / ActivityPub compatibility | Long-term ambition |
| Public block structured data format (JSON-LD) | Post-MVP |
| Open block format spec | Post-MVP |
| Published graph full schema | When publishing is built |
| Sync conflict model (published graph) | When publishing is built |
| Archival export | Post-MVP |
| Functions | Post-MVP |
| Notification system | Post-MVP |

---

*Last updated: February 2026. Draft 14 — Tauri reinstated over Electron (performance, weight, and product feel outweigh marginal development complexity for a solo Rust-light project).
