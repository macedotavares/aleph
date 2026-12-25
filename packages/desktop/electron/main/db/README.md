# db/

Purpose: The workspace's SQLite index: opening it, the baseline schema, triggers, registered query functions, search words, link reading the prepared-statement cache, and the version migrations of the databases beside it.
Exports: `indexFiles`, `DB_FILENAME`, `BASELINE_SCHEMA`, `registerQueryFunctions`, `statement`, `restTriggers`, `searchText`, `migrateByUserVersion`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
