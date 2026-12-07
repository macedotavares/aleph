# db/

Purpose: The workspace's SQLite index: opening it, the baseline schema, triggers, registered query functions, search words, link reading and the prepared-statement cache.
Exports: `indexFiles`, `DB_FILENAME`, `BASELINE_SCHEMA`, `registerQueryFunctions`, `statement`, `restTriggers`, `searchText`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
