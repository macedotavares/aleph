# migrations/

Purpose: The index's forward-only schema migrations, one file per version, and the runner that applies them.
Exports: `runMigrations`, `INDEX_VERSION`, `IndexVersionMismatch`.
Must not import: `packages/desktop/electron/main/services`, `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
