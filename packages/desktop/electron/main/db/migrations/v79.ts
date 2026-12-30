// The nodes the Graph leaves out (docs/plans/network-1-people.md, 1b.3): a
// node someone else shared that the person hasn't placed, with every block of
// it. `graph_unplaced` keeps the nodes the last settle left out, as
// `graph_folded` keeps the values it drew as their holders. A join and the
// workspace's document can change whose a node is with a write to its room
// alone, so triggers on `shared_rooms` log the node when its room says, or
// stops saying, that someone else shared it. Their names start with
// `graph_pending_`, so a load rests them with the others
// (`restGraphTriggers`). Every kept graph is built again at its first settle.

import type { Database } from 'better-sqlite3'

/** A room's node, logged for the graph's rule to read again, once, as v24's rows are. */
const node = (id: string) => `
  INSERT INTO graph_pending (kind, id) SELECT 'b', ${id}
    WHERE NOT EXISTS (SELECT 1 FROM graph_pending g WHERE g.kind = 'b' AND g.id = ${id});`

export function v79(db: Database): void {
  db.exec(`
    CREATE TABLE graph_unplaced (id TEXT PRIMARY KEY) WITHOUT ROWID;

    CREATE TRIGGER graph_pending_room_insert AFTER INSERT ON shared_rooms
      WHEN NEW.theirs = 1 BEGIN ${node('NEW.node_id')} END;
    CREATE TRIGGER graph_pending_room_delete AFTER DELETE ON shared_rooms
      WHEN OLD.theirs = 1 BEGIN ${node('OLD.node_id')} END;
    CREATE TRIGGER graph_pending_room_theirs AFTER UPDATE OF theirs ON shared_rooms
      WHEN OLD.theirs IS NOT NEW.theirs BEGIN ${node('NEW.node_id')} END;

    INSERT OR IGNORE INTO graph_pending (kind, id) VALUES ('all', '');
  `)
}
