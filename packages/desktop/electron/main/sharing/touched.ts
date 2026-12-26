// The shared rows whose text another path than the node's document wrote
// (docs/plans/shared-node.md, D42): an edit made in Emacs and read from
// the file, a connection's write, a device's taken change. A bound editor
// never writes a shared row's text into the index (D14), so a change of it
// there that the projection didn't make is an edit to merge into the
// document.
//
// Temporary triggers of this connection's own, beside the writer's, the
// change sets' and the document's (`../document/triggers.ts`): an update of a
// shared block's text, or an insert of a shared block as a reload's heading
// read anew makes, records the block in `temp.shared_touched`, unless the
// pass mark is set, which the projection sets around its own writes. The
// trigger then calls a function of this connection, which does no work of
// its own: its hearer arms a timer, so the merge runs after the call that
// wrote.
//
// The triggers are installed while this computer holds an open shared node,
// and dropped with the last: a workspace that shares nothing has none.

import type { Database } from 'better-sqlite3'

const TOUCHED = 'shared_touched'
const PASS = 'sharing_pass'
const HEARD = 'aleph_shared_touched'
const TRIGGER = 'shared_text_touched'
/** A reload from the file deletes a heading's block and inserts it again (`org-sync/reload-plan.ts`): the insert is the write. */
const INSERTED = 'shared_text_inserted'

export class Touched {
  private installed = false

  constructor(
    private readonly db: Database,
    /** A shared row's text was written by another path: called inside that write, so it does no database work. */
    private readonly heard: () => void,
  ) {}

  install(): void {
    if (this.installed) return
    this.db.exec(`CREATE TEMP TABLE IF NOT EXISTS ${TOUCHED} (id TEXT PRIMARY KEY) WITHOUT ROWID`)
    this.db.exec(`CREATE TEMP TABLE IF NOT EXISTS ${PASS} (at INTEGER PRIMARY KEY)`)
    this.db.function(HEARD, () => {
      this.heard()
      return null
    })
    const record = `BEGIN INSERT OR IGNORE INTO temp.${TOUCHED} (id) VALUES (new.id); SELECT ${HEARD}(); END`
    const another = `NOT EXISTS (SELECT 1 FROM temp.${PASS}) AND EXISTS (SELECT 1 FROM main.shared_blocks WHERE block_id = new.id)`
    this.db.exec(
      `CREATE TEMP TRIGGER IF NOT EXISTS ${TRIGGER} AFTER UPDATE OF content ON main.blocks WHEN old.content IS NOT new.content AND ${another} ${record}`,
    )
    // The projection then finds the text as it was written, or merges what differs.
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${INSERTED} AFTER INSERT ON main.blocks WHEN ${another} ${record}`)
    this.installed = true
  }

  /** Runs `fn`, whose writes of a shared row's text are the document's own: the triggers record none of them. */
  passing<T>(fn: () => T): T {
    if (!this.installed) return fn()
    const marked = this.db.prepare(`INSERT OR IGNORE INTO temp.${PASS} (at) VALUES (1)`).run().changes > 0
    try {
      return fn()
    } finally {
      if (marked) this.db.prepare(`DELETE FROM temp.${PASS}`).run()
    }
  }

  /** The rows recorded since the last drain, in id order: read and cleared. */
  drain(): string[] {
    if (!this.installed) return []
    const ids = this.db.prepare(`SELECT id FROM temp.${TOUCHED} ORDER BY id`).pluck().all() as string[]
    if (ids.length > 0) this.db.prepare(`DELETE FROM temp.${TOUCHED}`).run()
    return ids
  }

  uninstall(): void {
    if (!this.installed) return
    this.installed = false
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${TRIGGER}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${INSERTED}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${TOUCHED}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${PASS}`)
  }
}

/** Watches `db` for shared rows another path writes. Nothing is installed until `install`. */
export function watchTouched(db: Database, heard: () => void): Touched {
  return new Touched(db, heard)
}
