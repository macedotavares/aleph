# Aleph

Aleph is a Mac app for thinking in outlines. Everything you write is a block in an outline, and any block can be a page, a tag, a field, a search or a link to another block. Your notes live in plain Org files in a folder you own, and Aleph keeps a fast index beside them. You can open the files in Emacs with Aleph gone.

## Where it stands

Aleph is in phase 1 of 5: one person, one Mac, a folder of files. A phone companion, publishing, working together and a federation of instances come in the later phases, in that order ([docs/roadmap.md](docs/roadmap.md)). Testers join by invitation until the first public release. Windows and Linux builds exist in the code, and nobody has tested them yet.

The project's site: address to follow, once its domain exists.

## Build it on a Mac

You need an Apple silicon Mac, Node 22.23 or later, and pnpm 9.

```
git clone <this repository's address>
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
| `packages/site` | The project's website, built from content kept in Aleph. |

| In `docs/` | Holds |
|---|---|
| [`spec.md`](docs/spec.md) | What Aleph is and does, feature by feature. |
| [`roadmap.md`](docs/roadmap.md) | The five phases, in order, and why. |
| [`engine.md`](docs/engine.md) | How the engine works, area by area: the files, the index and what keeps them in step. |
| [`backlog.md`](docs/backlog.md) | How the backlog is kept. |
| [`plans/`](docs/plans/) | One plan for each stage or item, written before the code. |
| [`architecture-audit.md`](docs/architecture-audit.md), [`design-system.md`](docs/design-system.md), [`efficiency-audit.md`](docs/efficiency-audit.md), [`copy-audit.md`](docs/copy-audit.md) | The ledgers: what drifts from the rules in the view layer, the visual layer, speed and wording, and what remains to fix. |
| [`voice-and-words.md`](docs/voice-and-words.md) | The guide for every string a person reads. |
| [`testing.md`](docs/testing.md) | How to run tests and builds. |

[`CLAUDE.md`](CLAUDE.md) is the brief that Claude Code works from here: the architecture's rules and how to build and test. It is also the shortest way to learn how the project fits together.

The backlog lives in an Aleph workspace outside the repository. Bugs and ideas from outside arrive as GitHub issues, and the maker files them into it.

## Contribute and report

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you send a change. Report a security problem as [SECURITY.md](SECURITY.md) describes.

## Licence

Copyright (C) 2026 Miguel Tavares.

Aleph is free software under the GNU General Public License, version 3 or later: see [LICENSE](LICENSE). `packages/api`, the instance server, is under the GNU Affero General Public License, version 3 or later: see [packages/api/LICENSE](packages/api/LICENSE). Someone who runs a changed server offers its code to the people who use it.
