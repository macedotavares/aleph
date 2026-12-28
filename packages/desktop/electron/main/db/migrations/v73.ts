import type { Database } from 'better-sqlite3'

// A field's fixed options are drawn as any value is (backlog #2139, which
// reverses question 2 of docs/plans/graph-values.md): an option is an
// untagged block, its lines named by its field, with no node kind of its own.
// v25's triggers logged the rows that moved between an option's two levels,
// since that move changed their kind; nothing reads that now, so they go.
// Every kept graph is built again at its first settle, which gives the nodes
// kept as options the kind of any block.
export function v73(db: Database): void {
  db.exec(`
    DROP TRIGGER IF EXISTS graph_pending_option_place_insert;
    DROP TRIGGER IF EXISTS graph_pending_option_place_delete;
    DROP TRIGGER IF EXISTS graph_pending_option_place_update;
    DROP TRIGGER IF EXISTS graph_pending_option_kind;

    INSERT OR IGNORE INTO graph_pending (kind, id) VALUES ('all', '');
  `)
}
