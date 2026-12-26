# published/

Purpose: Publishing from the desktop (docs/plans/n4-publish.md): the instance's client and account, `published.db`, a node read for publishing, its comparison with the instance, the signed writes, and the keeper.
Exports: `clientFor`, `openPublishedDb` and its tables' reads and writes, `rowInput`, `readNode`, `look`, `claim`, `readDomains`, `addDomain`, `compare`, `refreshReceipts`, `send`, `unpublish`, `titleOfText`, `Keeper` and config.ts's three.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
