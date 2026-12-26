import type { Database } from 'better-sqlite3'

// The nodes shared with other people (docs/plans/shared-node-live.md, D5, D8,
// D9). A shared node's home is the Shared node, and its file is
// `shared/<its id>.org`.
//
// `shared_blocks` names every block whose heading a shared node's file
// writes, with its node: the node itself and what stands under it. A load
// fills it from the index as the files cut it (`org-sync/shared-blocks.ts`).
// The workspace's document keeps no record of such a block (D5), and the
// services refuse every change to one but a change to its text (D41).
//
// `shared_nodes` holds a row for each shared node the folder holds. `relay`
// and `opened_at` are the manifest's, `.aleph/shared/<node>.json` (D9),
// read at an open. `role` (`edit` or `view`), `owner` (the owner's person
// key) and `state` are the sharing service's to write from the room's
// documents: a load can't rebuild them from the folder, so it leaves them
// null and `state` at `found`, a node the files hold that no service has
// opened yet.
export function v69(db: Database): void {
  db.exec(`
    CREATE TABLE shared_nodes (
      node_id TEXT PRIMARY KEY,
      relay TEXT,
      role TEXT,
      owner TEXT,
      opened_at TEXT,
      state TEXT NOT NULL DEFAULT 'found'
    ) WITHOUT ROWID;
    CREATE TABLE shared_blocks (
      block_id TEXT PRIMARY KEY,
      node_id TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX idx_shared_blocks_node ON shared_blocks (node_id);
  `)
}
