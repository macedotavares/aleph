# test-support/

Purpose: What the relay's tests share: the invented parties, a relay on a port of its own, a device that talks to it over Node's WebSocket, and the documents they put.
Exports: the parties, `startTestRelay` (with `hold` for a slow relay), `connect`, `openOf`, `grantOf`, `recordOf`, `knockOf`, `nextId`, `AT`, `NODE`, `EPOCH_KEY`.
Must not import: `@aleph/embeddings`, `@aleph/export`, `@aleph/org`, `packages/api`, `packages/desktop`.
