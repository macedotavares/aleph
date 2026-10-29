// The writer between the index and the folder of org files, kept for the
// session (P2, docs/plans/p2-saves-write-what-changed.md; the folder since
// EA12a, docs/plans/ea12-the-folder-of-org-files.md).
//
// A save used to read the whole index and build the whole text: 0.5–1 s on
// the main process at 100,000 blocks. The writer keeps the serializer's input
// (`SerializeModel`) and every placement's own lines (`OwnLinesCache`)
// between saves. Temporary triggers record the ids each write touches; a
// save reads those blocks again, drops their placements from the cache, and
// runs the serializer's walk, which renders only what the cache lacks.
//
// The triggers and their table are temporary: they live in the connection
// that writes the index, need no migration, and go when it closes. A
// rollback takes their rows with it.
//
// An update that changes no column records nothing, and the tables read
// whole at every save record that they changed, so the session can tell a
// write that changed nothing the file holds (`changed`): it then asks for no
// save and tells no window (E5, docs/efficiency-audit.md).

import type { Database, Statement } from 'better-sqlite3'
import { serializeFolder, type OwnLinesCache, type SerializeData } from '@aleph/org'
import { holdsRows, isAnchor } from '../org-file-state.js'
import { SerializeModel } from './serialize-data.js'

const CHANGES = 'temp.org_changes'
/** Parents whose child lists changed: only these lists are read again. */
const PARENTS = 'temp.org_changed_parents'
/** The tables read whole that changed: they name no block, and stale the file. */
const GLOBALS = 'temp.org_changed_globals'

/**
 * The tables the writer reads per block, and the ids a row names: the block
 * it belongs to, a value's holder and target, and for a placement its block
 * and, as a parent whose child list changed, its parent. The small global
 * tables (tag settings, bindings, the preamble) are read in full every save.
 */
type Named = readonly [expr: string, into: typeof CHANGES | typeof PARENTS]
const WATCHED: ReadonlyArray<readonly [table: string, ids: (row: 'new' | 'old') => Named[]]> = [
  ['blocks', r => [[`${r}.id`, CHANGES]]],
  ['trash', r => [[`${r}.block_id`, CHANGES]]],
  ['placements', r => [[`${r}.block_id`, CHANGES], [`${r}.parent_id`, PARENTS]]],
  ['block_tags', r => [[`${r}.block_id`, CHANGES]]],
  ['block_search_queries', r => [[`${r}.block_id`, CHANGES]]],
  ['block_trails', r => [[`${r}.block_id`, CHANGES]]],
  ['block_properties', r => [[`${r}.block_id`, CHANGES]]],
  ['block_hidden_fields', r => [[`${r}.block_id`, CHANGES]]],
  ['block_views', r => [[`${r}.block_id`, CHANGES]]],
  [
    'block_property_values',
    r => [
      [`(SELECT block_id FROM main.block_properties WHERE id = ${r}.property_id)`, CHANGES],
      [`${r}.ref_block_id`, CHANGES],
    ],
  ],
  ['property_definitions', r => [[`${r}.id`, CHANGES]]],
  // Read in full every save, but a tag's settings also say whether a tag
  // block the files leave out holds rows (`recordOrgFiles`).
  ['tag_colors', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_extends', r => [[`${r}.tag_id`, CHANGES], [`${r}.parent_id`, CHANGES]]],
  ['tag_tasks', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_clippings', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_children', r => [[`${r}.tag_id`, CHANGES], [`${r}.child_id`, CHANGES]]],
]
/** The tables read whole at every save that name no block: the tags' bindings and the preamble. */
const READ_WHOLE = ['tag_properties', 'org_preamble'] as const
const EVENTS = ['insert', 'update', 'delete'] as const

/** An update's condition: a column changed. One that writes what was there records nothing. */
function whenChanged(db: Database, table: string): string {
  const columns = db.prepare(`SELECT name FROM pragma_table_info(?, 'main')`).pluck().all(table) as string[]
  return `WHEN ${columns.map(c => `old."${c}" IS NOT new."${c}"`).join(' OR ')}`
}

/** Above this share of the index changed, a full read costs less than limited ones. */
const FULL_READ_SHARE = 0.25

/** Own lines by placement, dropped block by block. */
class OwnLines implements OwnLinesCache {
  private readonly byBlock = new Map<string, Map<string, string>>()
  /** Placements rendered since the counter was last read. */
  rendered = 0

  get(blockId: string, parentId: string): string | undefined {
    return this.byBlock.get(blockId)?.get(parentId)
  }

  set(blockId: string, parentId: string, text: string): void {
    let lines = this.byBlock.get(blockId)
    if (lines === undefined) {
      lines = new Map()
      this.byBlock.set(blockId, lines)
    }
    lines.set(parentId, text)
    this.rendered++
  }

  drop(blockId: string): void {
    this.byBlock.delete(blockId)
  }

  clear(): void {
    this.byBlock.clear()
  }
}

/** What the writes since the last render touched: the trash file renders again when they reach it (EA4). */
export interface Touched {
  blocks: string[]
  /** Parents whose child lists changed. */
  parents: string[]
  /** A table read whole changed: the tags' bindings or the preamble. */
  globals: boolean
}

/** What a render produced, and how. */
export interface RenderedOrg {
  /** Each file's text, by its path in the folder (`serializeFolder`). */
  files: Map<string, string>
  /** Every block the files carry (`serializeFolder`'s `written`). */
  written: Set<string>
  /** The blocks the files leave out that still hold rows, for `recordOrgFiles`. */
  unwritten: string[]
  /** Why everything was read, or null for a save that read what changed. */
  full: string | null
  /** Blocks read again. */
  read: number
  /** Child lists read again. */
  lists: number
  /** Placements rendered. */
  rendered: number
  /** What the writes since the last render touched, a copy's read included. */
  touched: Touched
}

export class OrgWriter {
  private model: SerializeModel | null = null
  private readonly cache = new OwnLines()
  /**
   * For each block the file leaves out, whether it holds rows (P1's record of
   * what the next open drops). Most are values written on drawer lines, and
   * asking SQLite about each at every save cost more than the rest of it.
   * An answer changes only with the block's own rows or a child list under
   * it, so a save asks again only for those.
   */
  private readonly holds = new Map<string, boolean>()
  private coldReason = 'the first save of the session'
  private anyChange: Statement | null = null
  /** What the reads since the last render consumed, for that render to report. */
  private touched = { blocks: new Set<string>(), parents: new Set<string>(), globals: false }

  constructor(private readonly db: Database) {}

  /** Start recording what each write touches. Call once the open is done. */
  install(): void {
    const db = this.db
    db.exec(`CREATE TABLE IF NOT EXISTS ${CHANGES} (id TEXT PRIMARY KEY)`)
    db.exec(`CREATE TABLE IF NOT EXISTS ${PARENTS} (id TEXT PRIMARY KEY)`)
    db.exec(`CREATE TABLE IF NOT EXISTS ${GLOBALS} (name TEXT PRIMARY KEY)`)
    const trigger = (table: string, event: (typeof EVENTS)[number], body: string) =>
      db.exec(
        `CREATE TEMP TRIGGER IF NOT EXISTS org_changes_${table}_${event} ` +
          `AFTER ${event.toUpperCase()} ON main.${table} ${event === 'update' ? whenChanged(db, table) : ''} BEGIN ${body} END`,
      )
    for (const [table, ids] of WATCHED) {
      for (const [event, rows] of [
        ['insert', ['new']],
        ['update', ['new', 'old']],
        ['delete', ['old']],
      ] as const) {
        const inserts = rows
          .flatMap(r => ids(r))
          // No conflict clause: an upsert's own ON CONFLICT overrides the
          // trigger's, so the trigger checks for the id itself.
          .map(
            ([expr, into]) =>
              `INSERT INTO ${into} (id) SELECT ${expr} WHERE ${expr} IS NOT NULL ` +
              `AND NOT EXISTS (SELECT 1 FROM ${into} WHERE id = ${expr});`,
          )
          .join(' ')
        trigger(table, event, inserts)
      }
    }
    for (const table of READ_WHOLE) {
      for (const event of EVENTS) {
        trigger(table, event, `INSERT INTO ${GLOBALS} (name) SELECT '${table}' WHERE NOT EXISTS (SELECT 1 FROM ${GLOBALS} WHERE name = '${table}');`)
      }
    }
    this.anyChange = db.prepare(
      `SELECT EXISTS (SELECT 1 FROM ${CHANGES}) OR EXISTS (SELECT 1 FROM ${PARENTS}) OR EXISTS (SELECT 1 FROM ${GLOBALS})`,
    ).pluck()
  }

  /** Stop recording; the connection may close after. */
  uninstall(): void {
    for (const table of [...WATCHED.map(([t]) => t), ...READ_WHOLE]) {
      for (const event of EVENTS) {
        this.db.exec(`DROP TRIGGER IF EXISTS temp.org_changes_${table}_${event}`)
      }
    }
    this.anyChange = null
    this.db.exec(`DROP TABLE IF EXISTS ${CHANGES}`)
    this.db.exec(`DROP TABLE IF EXISTS ${PARENTS}`)
    this.db.exec(`DROP TABLE IF EXISTS ${GLOBALS}`)
    this.reset('the writer stopped')
  }

  /**
   * Whether a write since the last render changed what the file holds. A
   * writer not recording says so, since it can't tell.
   */
  changed(): boolean {
    return this.anyChange === null || this.anyChange.get() === 1
  }

  /**
   * Forget the model and the cache: the next render reads everything. After
   * a write that failed, or a check that found the file and the index apart.
   */
  reset(reason: string): void {
    this.model = null
    this.cache.clear()
    this.holds.clear()
    this.coldReason = reason
    // Whatever reads this writer's renders reads everything again too.
    this.touched.globals = true
  }

  /**
   * The writer's input as of now: the model brought up to the index, with no
   * save. A copy of rows writes its clipboard text from it
   * (docs/plans/rows-on-the-clipboard.md), so a copy reads what changed and
   * no more, as a save does. Call it outside a transaction that may roll
   * back: the model would keep what the rollback undid.
   */
  currentData(): SerializeData {
    return this.refresh().model.data
  }

  /**
   * The texts the folder's files should hold now. `keep` leaves what the
   * writes touched for the save's own render: a reload reads what Aleph
   * holds unsaved so, and the save after it still hears the writes.
   */
  render(keep = false): RenderedOrg {
    const { model, full, read, lists } = this.refresh()
    const db = this.db

    this.cache.rendered = 0
    const written = new Set<string>()
    const files = serializeFolder(model.data, written, this.cache)

    const unwritten: string[] = []
    let ask: ((id: string) => boolean) | null = null
    for (const id of model.blockIds) {
      if (written.has(id) || isAnchor(id)) continue
      let held = this.holds.get(id)
      if (held === undefined) {
        ask ??= holdsRows(db)
        held = ask(id)
        this.holds.set(id, held)
      }
      if (held) unwritten.push(id)
    }

    const touched = { blocks: [...this.touched.blocks], parents: [...this.touched.parents], globals: this.touched.globals }
    if (!keep) this.touched = { blocks: new Set(), parents: new Set(), globals: false }
    return { files, written, unwritten, full, read, lists, rendered: this.cache.rendered, touched }
  }

  /** Bring the model up to the index: what the writes since the last call touched, or all of it. */
  private refresh(): { model: SerializeModel; full: string | null; read: number; lists: number } {
    const db = this.db
    const changed = db.prepare(`SELECT id FROM ${CHANGES}`).pluck().all() as string[]
    const parents = db.prepare(`SELECT id FROM ${PARENTS}`).pluck().all() as string[]
    if (db.prepare(`SELECT EXISTS (SELECT 1 FROM ${GLOBALS})`).pluck().get() === 1) this.touched.globals = true
    for (const id of changed) this.touched.blocks.add(id)
    for (const id of parents) this.touched.parents.add(id)
    db.prepare(`DELETE FROM ${CHANGES}`).run()
    db.prepare(`DELETE FROM ${PARENTS}`).run()
    db.prepare(`DELETE FROM ${GLOBALS}`).run()

    let full: string | null = null
    let read = changed.length
    if (this.model !== null && changed.length > this.model.blockIds.size * FULL_READ_SHARE) {
      this.reset(`${changed.length} blocks changed`)
    }
    if (this.model === null) {
      full = this.coldReason
      this.model = SerializeModel.load(db)
      this.cache.clear()
      read = this.model.blockIds.size
    } else {
      const { dirty } = this.model.patch(db, changed, parents)
      for (const id of dirty) this.cache.drop(id)
      for (const id of changed) this.holds.delete(id)
      for (const id of parents) this.holds.delete(id)
    }
    return { model: this.model, full, read, lists: full === null ? parents.length : 0 }
  }
}
