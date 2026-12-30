import type { Database } from 'better-sqlite3'

// Whose node a shared node is (docs/plans/network.md, rules 12 to 14;
// docs/plans/network-1-people.md, finding 6). `theirs` is 1 for a node
// someone else shared with this person. Such a node stays out of their
// files, their searches and their outline's lists until they place it: the
// Shared node is its home in the index, and gives it no place
// (`db/shared-rows.ts`, `services/shared-placed.ts`). A node this person
// shares keeps 0, and stays in their files whatever its places.
//
// The sharing service writes it: with the rows it makes when a node lands
// (`sharing/rows.ts`), and from the room's roster for a node the files gave
// the index (`sharing/manifest.ts`). A load leaves 0, so a node it read from
// `shared/` is written as it was until the service says whose it is.
export function v77(db: Database): void {
  db.exec('ALTER TABLE shared_nodes ADD COLUMN theirs INTEGER NOT NULL DEFAULT 0')
}
