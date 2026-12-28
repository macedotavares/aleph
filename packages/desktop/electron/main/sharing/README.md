# sharing/

Purpose: This computer's half of a shared node (docs/plans/shared-node.md): its document and keys in app data, its relay's client, a record's five checks, the write of its rows' text into the index, and the service a window calls.
Exports: `sharingOn`, `SharingService`, `openSharedDocument`, `seedFromIndex`, `runShareJob`, `runCheckpointJob`, `relayClient`, `LineWatch`, `checkAndOpen`, `Projection`, `watchTouched`, `writeManifest`, `settleSharedNodes`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
