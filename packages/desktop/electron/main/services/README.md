# services/

Purpose: The main process's local business logic: reads and edits of blocks, properties, tags, placements, the calendar, search, assets, the copy kept of a shared node and the other operations the IPC table calls.
Exports: `searchBlocks`, `createBlock`, `setBlockNote`, `getBlockProperties`, `getOrCreateToday`, `getBlockAncestors`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
