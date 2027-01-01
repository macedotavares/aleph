# services/

Purpose: The renderer's data service and undo history: one object calls the main process and keeps the history, with no UI and no business logic.
Exports: `localDataService`, `rawLocalDataService`, `historyStore`, `workspaceService`, `PROPERTY_DEFINITIONS_TOPIC`, `nodeBecame`, `nodeLeaving`, `onEndedNodes`.
Must not import: `packages/desktop/src/components`, `packages/desktop/src/hooks`.
