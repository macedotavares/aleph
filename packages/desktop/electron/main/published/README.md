# published/

Purpose: Publishing from the desktop (docs/plans/n4-publish.md): the instance's client and account, `published.db`, the node read, compared and signed, the keeper, the signing again at a removal, and the service behind the channels.
Exports: `publishingOn`, `PublishedService`, `Keeper`, `send`, `unpublish`, `resignPlan`, `resign`, `readNode`, `rowInput`, `compare`, apart, releases and units.ts's, `clientFor`, `openPublishedDb`'s reads and writes, account.ts, config.ts.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
