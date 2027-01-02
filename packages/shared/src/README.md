# src/

Purpose: The contract every package shares: block types, ids, constants and the plain-text helpers (words, links, dates, outline edits, `remote:` ids) that need no runtime beyond JavaScript.
Exports: `newBlockId`, `present`, the clock (`now`, `nowDate`), block and view types, id and time helpers, `contentToPlainText`, `searchWords`, `parseOutlineText`, published, instance, relay and inbox formats, formulas, `SYNC_PLACEHOLDERS`.
Must not import: `@aleph/org`, `@aleph/embeddings`, `packages/api`, `packages/desktop`.
