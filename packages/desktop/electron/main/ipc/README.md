# ipc/

Purpose: The IPC surface: a table from each channel name to one service call, with the guard that checks arguments from the renderer. A call about another person's node goes to that node's index (`node-calls.ts`). It only routes.
Exports: `registerIpc`, `HANDLERS`, `CHANNEL_NAMES`, `handleFromApp`, `ipcFailure`, `nodeCall`, `copyOfNode`.
Must not import: `packages/desktop/src`.
