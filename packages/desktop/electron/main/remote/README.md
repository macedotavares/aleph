# remote/

Purpose: Reading other people's published nodes (docs/plans/n5-remote-nodes.md): each block checked before it shows, rows for the window, `remote.db`, the cache, and an index in memory of each node in view, for the app's own reads.
Exports: `makeRemote`, `readingOn`, `allowed`, `allow`, `ownOf`, `resolve`, `checked`, `readHead`, `readUnder`, `headOf`, `underOf`, `rowOf`, `remoteClientOf`, `NodeIndexes`, `keptNode`, `buildIndex`, `startIndexThread`, `openRemoteDb`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
