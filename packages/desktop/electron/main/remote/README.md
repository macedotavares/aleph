# remote/

Purpose: Reading other people's published nodes (docs/plans/n5-remote-nodes.md): the service with its timing and limits, addresses resolved to references, each block checked before it shows, rows for the window, and `remote.db`, the cache.
Exports: `makeRemote`, `readingOn`, `allowed`, `allow`, `ownOf`, `placedIn`, `resolve`, `checked`, `readHead`, `readUnder`, `headOf`, `underOf`, `rowOf`, `fieldsOf`, `remoteClientOf`, and `openRemoteDb` with the cache's reads and writes.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
