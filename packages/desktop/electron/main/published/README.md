# published/

Purpose: Publishing from the desktop (docs/plans/n4-publish.md): the configuration, the instance's client, `published.db` (what an instance holds, and the journal of a call cut short), and a node read into the bodies that go public.
Exports: `defaultInstance`, `domainOf`, `originOf`, `clientFor`, `openPublishedDb`, the reads and writes of the tables `receipts`, `members`, `roots` and `journal`, `rowInput` and `readNode`.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
