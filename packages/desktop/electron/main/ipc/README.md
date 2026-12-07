# ipc/

Purpose: The IPC surface: a table from each channel name to one service call, with the guard that checks arguments from the renderer. It only routes.
Exports: `registerIpc`, `HANDLERS`, `CHANNEL_NAMES`, `handleFromApp`, `ipcFailure`.
Must not import: `packages/desktop/src`.
