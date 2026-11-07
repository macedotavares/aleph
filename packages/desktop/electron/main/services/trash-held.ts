// The rows the trash holds (EA4, docs/plans/ea4-trash-from-the-index.md).
//
// An entry of the trash is a trashed block: a row in `trash` with no
// `root_id`. Every row that hangs only under an entry is the trash's too,
// and has a row of its own naming the entry it went with (`root_id`), so
// every statement that leaves the trash out (`NOT IN trash`, about 200 of
// them) leaves it out too: References, reference counts, inverse relations,
// the Graph, as the outline already did. A row with a place outside the
// trash lives on, and so does everything under it.
//
// The held rows are derived: `settleTrashHeld` brings them to what the
// entries hold now, from the placements, after anything that can change it
// (a trash or a restore, the session's writes that touch the trash, an open,
// a load). A held row's time is its entry's.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { liveAmong } from './library-filing.js'

/** Each connection's watch, told when a settle has run, so the session's doesn't run it again. */
const watches = new WeakMap<Database, TrashHeldWatch>()

/**
 * Bring the held rows to what the entries hold: walked down from each entry
 * through placements, a row no live block reaches, and the rows under it.
 * A row two entries hold goes with the one the walk meets first.
 */
export function settleTrashHeld(db: Database): void {
  const entries = new Map(
    (statement(db, 'SELECT block_id, trashed_at FROM trash WHERE root_id IS NULL').all() as Array<{ block_id: string; trashed_at: number }>).map(
      (r) => [r.block_id, r.trashed_at],
    ),
  )
  const held = new Map<string, string>()
  const childrenOf = statement(
    db,
    'SELECT parent_id AS parent, block_id AS id FROM placements WHERE parent_id IN (SELECT value FROM json_each(?)) ORDER BY parent_id, position, rowid',
  )
  // Each level: the frontier's children, then which of them live on.
  let frontier = new Map([...entries.keys()].map((id) => [id, id]))
  while (frontier.size > 0) {
    const candidates = new Map<string, string>()
    for (const { parent, id } of childrenOf.all(JSON.stringify([...frontier.keys()])) as Array<{ parent: string; id: string }>) {
      if (entries.has(id) || held.has(id) || candidates.has(id)) continue
      candidates.set(id, frontier.get(parent)!)
    }
    if (candidates.size === 0) break
    const live = liveAmong(db, [...candidates.keys()], 'entries')
    frontier = new Map()
    for (const [id, root] of candidates) {
      if (live.has(id)) continue
      held.set(id, root)
      frontier.set(id, root)
    }
  }

  const current = new Map(
    (statement(db, 'SELECT block_id, trashed_at, root_id FROM trash WHERE root_id IS NOT NULL').all() as Array<{
      block_id: string
      trashed_at: number
      root_id: string
    }>).map((r) => [r.block_id, r]),
  )
  const drop = statement(db, 'DELETE FROM trash WHERE block_id = ?')
  const hold = statement(
    db,
    'INSERT INTO trash (block_id, trashed_at, root_id) VALUES (?, ?, ?) ' +
      'ON CONFLICT(block_id) DO UPDATE SET trashed_at = excluded.trashed_at, root_id = excluded.root_id',
  )
  const write = () => {
    for (const id of current.keys()) if (!held.has(id)) drop.run(id)
    for (const [id, root] of held) {
      const at = entries.get(root)!
      const was = current.get(id)
      if (was?.root_id !== root || was.trashed_at !== at) hold.run(id, at, root)
    }
  }
  if (db.inTransaction) write()
  else db.transaction(write)()
  // What it wrote holds the entries as they stand: the session's settle
  // before the save has nothing left to do, until a write marks it again.
  watches.get(db)?.settled()
}

/** The function the triggers call. */
const HEARD = 'aleph_trash_held_stale'

/**
 * The writes after which the held rows may differ: an entry in or out of
 * the trash, and a place added or taken where the trash is, a block in it or
 * a parent in it, or a block with a place in it. Temporary triggers, as the
 * org writer's (`org-sync/org-writer.ts`); they go with the connection.
 */
const TRIGGERS: ReadonlyArray<readonly [name: string, sql: string]> = [
  ['trash_insert', 'AFTER INSERT ON main.trash WHEN NEW.root_id IS NULL'],
  ['trash_delete', 'AFTER DELETE ON main.trash WHEN OLD.root_id IS NULL'],
  [
    'placement_insert',
    'AFTER INSERT ON main.placements WHEN NEW.block_id IN (SELECT block_id FROM main.trash) ' +
      'OR NEW.parent_id IN (SELECT block_id FROM main.trash)',
  ],
  [
    'placement_delete',
    'AFTER DELETE ON main.placements WHEN OLD.parent_id IN (SELECT block_id FROM main.trash) ' +
      'OR OLD.block_id IN (SELECT block_id FROM main.trash) ' +
      'OR EXISTS (SELECT 1 FROM main.placements p WHERE p.block_id = OLD.block_id AND p.parent_id IN (SELECT block_id FROM main.trash))',
  ],
  [
    'placement_move',
    'AFTER UPDATE OF parent_id ON main.placements WHEN OLD.parent_id IS NOT NEW.parent_id AND (' +
      'OLD.parent_id IN (SELECT block_id FROM main.trash) OR NEW.parent_id IN (SELECT block_id FROM main.trash) ' +
      'OR NEW.block_id IN (SELECT block_id FROM main.trash) ' +
      'OR EXISTS (SELECT 1 FROM main.placements p WHERE p.block_id = NEW.block_id AND p.parent_id IN (SELECT block_id FROM main.trash)))',
  ],
]

/**
 * The session's watch on what the trash holds: a write that may change it
 * marks it, and `settle` brings the held rows up to it before the write's
 * save is asked for (`workspace-session.ts`, `requestOrgSync`).
 */
export class TrashHeldWatch {
  private stale = false

  constructor(private readonly db: Database) {}

  install(): void {
    watches.set(this.db, this)
    this.db.function(HEARD, () => {
      this.stale = true
    })
    for (const [name, when] of TRIGGERS) {
      this.db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${HEARD}_${name} ${when} BEGIN SELECT ${HEARD}(); END`)
    }
  }

  uninstall(): void {
    if (watches.get(this.db) === this) watches.delete(this.db)
    if (!this.db.open) return
    for (const [name] of TRIGGERS) this.db.exec(`DROP TRIGGER IF EXISTS temp.${HEARD}_${name}`)
  }

  /** A settle ran: the held rows hold what the entries do. */
  settled(): void {
    this.stale = false
  }

  /** Settle the held rows when a write since the last settle may have changed them. */
  settle(): void {
    if (!this.stale || !this.db.open) return
    this.stale = false
    settleTrashHeld(this.db)
  }
}
