# published/

Purpose: Publishing from the desktop (docs/plans/n4-publish.md): the instance's client and account, `published.db`, the node read, compared and signed, the keeper, the signing again at a removal, and the service behind the channels.
Exports: `PublishedService`, `Keeper`, `send`, `unpublish`, `resignPlan`, `resign`, `refreshReceipts`, `readNode`, `rowInput`, `compare`, units.ts's, `clientFor`, `openPublishedDb` and its reads and writes, account.ts's and config.ts's.
Must not import: `packages/desktop/electron/main/ipc`, `packages/desktop/electron/main/session`.
