import type { Database } from 'better-sqlite3'

// A shared node's room, as a person's computers tell each other of it
// (docs/plans/shared-node.md, D9, D11, as built). `shared_rooms` holds, for
// each shared node, the key its room is named for, its relay's address and
// when it was opened: what `.aleph/shared/<node>.json` holds in the folder.
// The workspace's document keeps the table (`document/reader.ts`), so a node
// shared or joined on one computer reaches the person's others by their logs,
// and the computer that writes the files writes each manifest from its row.
//
// `shared_nodes` keeps what is this computer's own: the role and the owner
// its sharing service read from the room, and whether it holds the node's
// document (`state`). Its `relay` and `opened_at` move to the new table, so
// each is kept once. An index made before this holds them for the nodes its
// service opened, without their rooms: the next open reads each manifest
// (`sharing/manifest.ts`), and a node this computer holds a document of
// writes its row as it goes live.
export function v72(db: Database): void {
  db.exec(`
    CREATE TABLE shared_rooms (
      node_id TEXT PRIMARY KEY,
      room TEXT NOT NULL,
      relay TEXT NOT NULL,
      opened_at TEXT NOT NULL
    ) WITHOUT ROWID;
    ALTER TABLE shared_nodes DROP COLUMN relay;
    ALTER TABLE shared_nodes DROP COLUMN opened_at;
  `)
}
