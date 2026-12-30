import type { Database } from 'better-sqlite3'

// Whose a shared node is, kept with its room (docs/plans/network-1-people.md,
// 1b.1, step 1). `owner` is the owner's person key, a public key, and null
// where this computer doesn't know it yet. `theirs` is 1 for a node someone
// else shared with this person. Both are the same on every computer of the
// person, so they belong in `shared_rooms`, which the workspace's document and
// a rebuild already carry: a computer that learnt of the node from the
// document alone knows whose it is, and a rebuild keeps it.
//
// Both move from `shared_nodes`, which keeps what is this computer's own (its
// role and whether it holds the node's document), as v76 moved the relay and
// the opening time. A node `shared_nodes` holds without a room loses the two
// here: its next open reads the room from the manifest, and the sharing
// service writes whose it is as the node goes live.
export function v78(db: Database): void {
  db.exec(`
    ALTER TABLE shared_rooms ADD COLUMN owner TEXT;
    ALTER TABLE shared_rooms ADD COLUMN theirs INTEGER NOT NULL DEFAULT 0;
    UPDATE shared_rooms SET
      owner = (SELECT n.owner FROM shared_nodes n WHERE n.node_id = shared_rooms.node_id),
      theirs = coalesce((SELECT n.theirs FROM shared_nodes n WHERE n.node_id = shared_rooms.node_id), 0);
    ALTER TABLE shared_nodes DROP COLUMN owner;
    ALTER TABLE shared_nodes DROP COLUMN theirs;
  `)
}
