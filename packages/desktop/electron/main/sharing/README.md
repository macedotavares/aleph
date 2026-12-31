# sharing/

Purpose: This computer's half of a shared node (docs/plans/shared-node.md): its document and keys, its relay's client, a record's five checks, its rows to and from the index, the inboxes, a kept copy's ids, the service a window calls.
Exports: `sharingOn`, `SharingService`, `openSharedDocument`, `seedFromIndex`, `runShareJob`, `runCheckpointJob`, `relayClient`, `LineWatch`, `checkAndOpen`, `Projection`, `Rows`, `watchTouched`, `writeManifest`, `settleSharedNodes`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
