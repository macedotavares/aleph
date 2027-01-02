# ipc/

Purpose: The IPC surface: a table from each channel name to one service call, with the guard that checks arguments from the renderer. It only routes, a call about another person's node to that node's index (`node-calls.ts`).
Exports: `registerIpc`, `HANDLERS`, `CHANNEL_NAMES`, `nodeCall`, `handleFromApp`, `ipcFailure`.
Must not import: `packages/desktop/src`.
