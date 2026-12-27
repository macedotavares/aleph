# remote/

Purpose: Reading other people's published nodes (docs/plans/n5-remote-nodes.md): addresses resolved to references, each block checked before it shows, rows for the window, and `remote.db`, the cache.
Exports: `resolve`, `checked` and the document checks, `readHead`, `readUnder`, `headOf`, `underOf`, `rowOf`, `fieldsOf`, `remoteClientOf`, and `openRemoteDb` with its reads, writes and limits.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
