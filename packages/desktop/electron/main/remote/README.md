# remote/

Purpose: Reading other people's published nodes (docs/plans/n5-remote-nodes.md): `remote.db`, the cache of what was read, held to the limits of `remote-limits.ts`.
Exports: `openRemoteDb`, its reads and writes of blocks, nodes, authors and removals, `keptBytes`, `makeRoom` and `dropUnasked`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
