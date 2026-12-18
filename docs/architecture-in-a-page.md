# Aleph in a page

For a first-time reader. [`CLAUDE.md`](../CLAUDE.md) holds the rules, [`engine.md`](engine.md) holds the details, and this page links them.

## What it is

Aleph is a block-based tool for thought. A block is a line in an outline. Any block can be a page, a tag, a field, a saved search or a link to another block. The app is Electron: a main process that owns the data, and a React window that draws it.

## Where the truth lives

The workspace is a folder of Org files. They are the record of what the person made, and they stay readable and editable in any text editor, Emacs included.

- A **SQLite index** sits beside the files. It makes search, the graph and the outline fast. It is derived: loading the files rebuilds it from nothing.
- A **Loro document** records how edits from several computers combine.
- Anything the index cannot rebuild (graph positions, image widths, settings) has a copy in the folder's hidden `.aleph/`.

Four rules keep the file format honest (`engine.md`, The file's four rules). Every block heading carries a property drawer with a stable `:ID:`. A placement line stays one bare link. One heading owns each `:ID:` across the folder. The file stays readable without the app.

## Two layers

| Layer | Holds | Reached through |
|---|---|---|
| Private graph | The Org files and their index. No server, no account. | The local data service, over IPC |
| Published graph | Blocks a person chooses to publish, signed with their key. | tRPC to an instance server (`packages/api`) |

The window never knows which layer it talks to. Local operations go through the local data service. Remote ones go through tRPC.

## Where code goes

| Folder | Role |
|---|---|
| `packages/desktop/electron/main/` | SQLite, the Org writer, sync, services and IPC. All business logic lives in `services/`. |
| `packages/desktop/electron/preload/` | The one bridge between the window and the main process. |
| `packages/desktop/src/` | React. Components render and call hooks. Hooks hold state. `src/services/` is the window's data service and undo history. |
| `packages/org/` | The Org parser and serializer, the file format's contract. |
| `packages/shared/` | Types and rules shared by the others. A feature across packages starts here. |
| `packages/api/` | The published graph's instance server. |
| `packages/embeddings/` | The on-device model behind search by meaning. |
| `packages/mobile/` | The iPhone companion, in Swift. |

Components never touch data. A feature defines its types in `shared`, then its service, then its hook, then its component.

## One primitive per block

Every block renders through one component, `OutlineItem`. A context adds a decoration to it, keyed off the block's kind. A parallel component for one context is a sign the design needs a refactor (`CLAUDE.md`, rule 10).

## What happens on a write

1. A gesture in the window calls a hook, which calls the data service.
2. The service in the main process changes the index and records the edit.
3. The Org writer lands the edit in the file. Until it does, the edit lives in that computer's log.
4. Other computers pick up the file change and merge it.

Each write is an undo step, kept by History.

## Where to go next

- The rules a change must follow: [`CLAUDE.md`](../CLAUDE.md).
- How an area works, with its tests: [`engine.md`](engine.md).
- What is built and what comes next: [`spec.md`](spec.md) and [`roadmap.md`](roadmap.md).
- Where a helper or a path function already exists: [`repo-map.md`](repo-map.md).
- How to run tests: [`testing.md`](testing.md).
