# published/

Purpose: Publishing from the desktop (docs/plans/n4-publish.md): the configuration, the instance's client, and `published.db`, the cache of what an instance holds with the journal of a call cut short.
Exports: `defaultInstance`, `domainOf`, `originOf`, `clientFor`, `openPublishedDb`, and the reads and writes of the tables `receipts`, `members`, `roots` and `journal`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
