# migrations/

Purpose: The forward-only changes to `relay.db` after its baseline, and the step that runs them.
Exports: `migrateRelay`, `RELAY_DB_VERSION`.
Must not import: `@aleph/embeddings`, `@aleph/export`, `@aleph/org`, `packages/api`, `packages/desktop`.
