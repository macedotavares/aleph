# history/

Purpose: The undo and redo history of the renderer: the store, recorded calls, touched ids, text-edit coalescing and replay skipping.
Exports: `historyStore`, `flushTextEdit`, `attachToTextEdit`, `beginNoteEdit`, `breakTextEdit`.
Must not import: `packages/desktop/src/components`, `packages/desktop/src/hooks`.
