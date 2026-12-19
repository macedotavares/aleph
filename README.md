# Aleph

Aleph is a Mac app for thinking in outlines. Everything you write is a block in an outline, and any block can be a page, a tag, a field, a search or a link to another block. Your notes live in plain Org files in a folder you own, and Aleph keeps a fast index beside them. You can open the files in Emacs with Aleph gone.

## Where it stands

Aleph is in phase 1 of 5: one person, one Mac, a folder of files. A phone companion, publishing, working together and a federation of instances come in the later phases, in that order. Test builds are signed and notarized, and sit on the [Releases page](https://github.com/macedotavares/aleph/releases): download `Aleph.dmg`, and the app updates itself from there. Unsigned Windows (`Aleph-Setup.exe`) and Linux (AppImage and deb) installers sit on the same page. Nobody has tested them yet, so expect rough edges. Windows shows a SmartScreen warning at the first install: choose More info, then Run anyway.

## Build it on a Mac

You need an Apple silicon Mac, Node 22.23 or later, and pnpm 9.

```
git clone https://github.com/macedotavares/aleph.git
cd aleph
pnpm install
cd packages/desktop
pnpm package
```

The app lands in `packages/desktop/release/mac-arm64/Aleph.app`. It is unsigned, so macOS asks before it opens. Control-click the app, choose Open, then Open again. If macOS still refuses, open System Settings, go to Privacy & Security, and choose Open Anyway beside Aleph.

To work on the code with live reload, run `pnpm dev` in `packages/desktop`.

## The repository

| Folder | Holds |
|---|---|
| `packages/desktop` | The Mac app: an Electron main process with the SQLite index and the Org writer, and a React window. |
| `packages/org` | The Org parser and serializer, the file format's contract. |
| `packages/shared` | Types and rules the other packages share. |
| `packages/api` | The instance server for the published graph (AGPL-3.0). |
| `packages/embeddings` | The on-device model behind search by meaning and related blocks. |
| `packages/mobile` | The iPhone companion. |

## How it fits together

**Where the truth lives.** The workspace is a folder of Org files, the record of what a person made, readable in any text editor. A SQLite index beside them makes search, the graph and the outline fast. It is derived: loading the files rebuilds it from nothing. A Loro document records how edits from several computers combine. What the index cannot rebuild (graph positions, image widths, settings) has a copy in the folder's hidden `.aleph/`.

**Four rules keep the file format honest.** Every block heading carries a property drawer with a stable `:ID:`. A placement line stays one bare link. One heading owns each `:ID:` across the folder. The file stays readable without the app.

**Two layers.** The private graph is the Org files and their index: no server, no account. The published graph is hosted by an instance server (`packages/api`) and reached through tRPC, with blocks signed by their author's key. The window never knows which layer it talks to.

**Where code goes.**
- `electron/main/` holds SQLite, the Org writer, sync, services and IPC. All business logic lives in `services/`.
- `electron/preload/` is the one bridge between the window and the main process.
- `src/` is React. Components render and call hooks, and hooks hold state. Components never touch data.
- A feature across packages defines its types in `packages/shared` first, then the service, then the hook, then the component.

**One primitive per block.** Every block renders through `OutlineItem`. A context adds a decoration to it, keyed off the block's kind. A parallel component for one context is a sign the design needs a refactor.

**What happens on a write.** A gesture calls a hook, which calls the data service. The main process changes the index and records the edit. The Org writer lands it in the file, and other computers pick up the file change and merge it. Each write is an undo step.

[`CLAUDE.md`](CLAUDE.md) is the brief Claude Code works from here, with the full list of architectural rules.

The maker's working backlog is private. Bugs and ideas from outside arrive as GitHub issues here, and each one is tracked there against its issue.

## Contribute and report

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change. Report a security problem as [SECURITY.md](SECURITY.md) describes.

## Licence

Copyright (C) 2026 Miguel Tavares.

Aleph is free software under the GNU General Public License, version 3 or later: see [LICENSE](LICENSE). `packages/api`, the instance server, is under the GNU Affero General Public License, version 3 or later: see [packages/api/LICENSE](packages/api/LICENSE). Someone who runs a changed server offers its code to the people who use it.
