// A run of the whole graph's places, by node slot (EA14d, part 5,
// docs/plans/ea14-the-graph-at-a-million.md): a node's own place
// (`graph_node_positions`, a drag's, which the shared document keeps) stands
// over its layout's. And each node's group of places, the group of the
// document's buckets its id falls in (`placeGroup`), which names the file of
// `.aleph/graph-places/` it is written in. Every kept graph is built again at
// its first settle, which gives each node its group.

import type { Database } from 'better-sqlite3'

export function v26(db: Database): void {
  db.exec(`
    CREATE TABLE graph_layout (
      slot INTEGER PRIMARY KEY,
      x    REAL NOT NULL,
      y    REAL NOT NULL
    );
    ALTER TABLE graph_nodes ADD COLUMN grp INTEGER NOT NULL DEFAULT -1;
    CREATE INDEX idx_graph_nodes_grp ON graph_nodes(grp);

    INSERT OR IGNORE INTO graph_pending (kind, id) VALUES ('all', '');
  `)
}
