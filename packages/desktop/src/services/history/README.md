# history/

Purpose: The undo and redo history of the renderer: the store, recorded calls, touched ids, text-edit coalescing, replay skipping and where a replay leaves the caret.
Exports: `historyStore`, `flushTextEdit`, `attachToTextEdit`, `beginNoteEdit`, `breakTextEdit`.
Must not import: `packages/desktop/src/components`, `packages/desktop/src/hooks`.
