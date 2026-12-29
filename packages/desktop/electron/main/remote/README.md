# remote/

Purpose: Reading other people's published nodes (docs/plans/n5-remote-nodes.md): addresses, checked blocks, the cache `remote.db`, rows for the window, and an index of each node for the app's own reads (network-2-links.md, section 8).
Exports: `makeRemote`, `readingOn`, `allowed`, `allow`, `ownOf`, `placedIn`, `resolve`, `checked`, `readHead`, `readUnder`, `headOf`, `underOf`, `rowOf`, `fieldsOf`, `NodeIndexes`, `nodeIndex`, `remoteClientOf`, `openRemoteDb`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
