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
// A row made, taken away or moved under a shared row is recorded the same
// way (SN2), by its parent: the list that changed, in `temp.shared_lists`.
// A place made, gone or moved names the shared row it stood under, and a
// row that goes to the Trash or comes back from it names the shared rows it
// is placed under. Those the node's translator reads (`translate.ts`).
// A private place (docs/plans/private-rows.md) made, gone or moved names its
// parent too, and a place given to a node that has private ones, or that node
// back from the Trash, names their parents whoever wrote it: the node's own
// take can be the one that brings it.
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
/** The shared rows whose list of rows changed. */
const LISTS = 'shared_lists'
const PLACE_MADE = 'shared_place_made'
const PLACE_GONE = 'shared_place_gone'
const PLACE_LEFT = 'shared_place_left'
const PLACE_CAME = 'shared_place_came'
const PRIVATE_MADE = 'shared_private_made'
const PRIVATE_GONE = 'shared_private_gone'
const PRIVATE_MOVED = 'shared_private_moved'
/** A node that has private places has come: given a place, or brought back from the Trash. */
const LACKED_PLACED = 'shared_lacked_placed'
const LACKED_RESTORED = 'shared_lacked_restored'
const ROW_TRASHED = 'shared_row_trashed'
const ROW_RESTORED = 'shared_row_restored'
/** The rows a node refuses while the index holds their id outside it (`refused.ts`), each with its node and the parent that lists it. */
const REFUSED = 'shared_refused'
const REFUSED_FREED = 'shared_refused_freed'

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
    this.installLists()
    this.installed = true
  }

  /** The triggers that record whose list of rows changed. */
  private installLists(): void {
    this.db.exec(`CREATE TEMP TABLE IF NOT EXISTS ${LISTS} (id TEXT PRIMARY KEY) WITHOUT ROWID`)
    const unpassed = `NOT EXISTS (SELECT 1 FROM temp.${PASS})`
    const underNew = `${unpassed} AND EXISTS (SELECT 1 FROM main.shared_blocks WHERE block_id = new.parent_id)`
    const underOld = `${unpassed} AND EXISTS (SELECT 1 FROM main.shared_blocks WHERE block_id = old.parent_id)`
    const nameNew = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) VALUES (new.parent_id); SELECT ${HEARD}(); END`
    const nameOld = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) VALUES (old.parent_id); SELECT ${HEARD}(); END`
    // A block gone whose id a node waits for names the lists that wait.
    this.db.exec(`CREATE TEMP TABLE IF NOT EXISTS ${REFUSED} (id TEXT, parent TEXT, node TEXT, PRIMARY KEY (id, parent)) WITHOUT ROWID`)
    const waited = `FROM temp.${REFUSED} WHERE id = old.id`
    this.db.exec(
      `CREATE TEMP TRIGGER IF NOT EXISTS ${REFUSED_FREED} AFTER DELETE ON main.blocks WHEN ${unpassed} AND EXISTS (SELECT 1 ${waited})
       BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) SELECT parent ${waited}; SELECT ${HEARD}(); END`,
    )
    // The shared rows a block is placed under.
    const above = `SELECT parent_id FROM main.placements WHERE parent_id IN (SELECT block_id FROM main.shared_blocks) AND block_id =`
    const aboveNew = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) ${above} new.block_id; SELECT ${HEARD}(); END`
    const aboveOld = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) ${above} old.block_id; SELECT ${HEARD}(); END`
    const moved = 'AFTER UPDATE OF parent_id, position, block_id, is_reference ON main.placements'
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PLACE_MADE} AFTER INSERT ON main.placements WHEN ${underNew} ${nameNew}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PLACE_GONE} AFTER DELETE ON main.placements WHEN ${underOld} ${nameOld}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PLACE_LEFT} ${moved} WHEN ${underOld} ${nameOld}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PLACE_CAME} ${moved} WHEN ${underNew} ${nameNew}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${ROW_TRASHED} AFTER INSERT ON main.trash WHEN ${unpassed} ${aboveNew}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${ROW_RESTORED} AFTER DELETE ON main.trash WHEN ${unpassed} ${aboveOld}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PRIVATE_MADE} AFTER INSERT ON main.private_places WHEN ${underNew} ${nameNew}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PRIVATE_GONE} AFTER DELETE ON main.private_places WHEN ${underOld} ${nameOld}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${PRIVATE_MOVED} AFTER UPDATE ON main.private_places WHEN ${underNew} ${nameNew}`)
    const lackedIn = `SELECT parent_id FROM main.private_places WHERE parent_id IN (SELECT block_id FROM main.shared_blocks) AND block_id =`
    const lackedNew = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) ${lackedIn} new.block_id; SELECT ${HEARD}(); END`
    const lackedOld = `BEGIN INSERT OR IGNORE INTO temp.${LISTS} (id) ${lackedIn} old.block_id; SELECT ${HEARD}(); END`
    const keeps = 'EXISTS (SELECT 1 FROM main.private_places WHERE block_id ='
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${LACKED_PLACED} AFTER INSERT ON main.placements WHEN ${keeps} new.block_id) ${lackedNew}`)
    this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${LACKED_RESTORED} AFTER DELETE ON main.trash WHEN ${keeps} old.block_id) ${lackedOld}`)
  }

  /** The rows `node` refuses, by the parent that lists them, in place of the ones named before. */
  refuse(node: string, refused: ReadonlyMap<string, ReadonlySet<string>>): void {
    if (!this.installed) return
    this.db.prepare(`DELETE FROM temp.${REFUSED} WHERE node = ?`).run(node)
    const put = this.db.prepare(`INSERT OR IGNORE INTO temp.${REFUSED} (id, parent, node) VALUES (?, ?, ?)`)
    for (const [parent, ids] of refused) for (const id of ids) put.run(id, parent, node)
  }

  /** The shared rows whose list of rows changed since the last drain, in id order: read and cleared. */
  drainLists(): string[] {
    if (!this.installed) return []
    const ids = this.db.prepare(`SELECT id FROM temp.${LISTS} ORDER BY id`).pluck().all() as string[]
    if (ids.length > 0) this.db.prepare(`DELETE FROM temp.${LISTS}`).run()
    return ids
  }

  /** The lists of the rows `owns` names among those whose list changed since the last drain, in id order: read and cleared. The others stay. */
  drainListsOf(owns: (id: string) => boolean): string[] {
    if (!this.installed) return []
    const ids = (this.db.prepare(`SELECT id FROM temp.${LISTS} ORDER BY id`).pluck().all() as string[]).filter(owns)
    const drop = this.db.prepare(`DELETE FROM temp.${LISTS} WHERE id = ?`)
    for (const id of ids) drop.run(id)
    return ids
  }

  /** Runs `fn`, whose writes of a shared row's text and of its rows are the document's own: the triggers record none of them. */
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
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PLACE_MADE}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PLACE_GONE}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PLACE_LEFT}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PLACE_CAME}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${ROW_TRASHED}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${ROW_RESTORED}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PRIVATE_MADE}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PRIVATE_GONE}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${PRIVATE_MOVED}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${LACKED_PLACED}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${LACKED_RESTORED}`)
    this.db.exec(`DROP TRIGGER IF EXISTS temp.${REFUSED_FREED}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${REFUSED}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${LISTS}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${TOUCHED}`)
    this.db.exec(`DROP TABLE IF EXISTS temp.${PASS}`)
  }
}

/** Watches `db` for shared rows another path writes. Nothing is installed until `install`. */
export function watchTouched(db: Database, heard: () => void): Touched {
  return new Touched(db, heard)
}
