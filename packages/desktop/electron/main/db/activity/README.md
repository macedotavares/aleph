# activity/

Purpose: The activity log's own database: opening it and its forward-only schema versions.
Exports: `openActivityDb`, `migrateActivityDb`, `ACTIVITY_DB_FILENAME`.
Must not import: `packages/desktop/electron/main/services`, `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
