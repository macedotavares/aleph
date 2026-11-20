// The writer between the index and the folder of org files (P2,
// docs/plans/p2-saves-write-what-changed.md; the folder since EA12a, and by
// file since EA12b, docs/plans/ea12-the-folder-of-org-files.md, §3).
//
// Temporary triggers record the ids each write touches. A save reads those
// records, finds the files they reach (`touchedFiles`), and renders each
// alone (`HeldFile`, `./file-scope.ts`): by heading since EA15b
// (docs/plans/ea15-the-budgets.md, part 1), the headings the writes reached
// from the index and every other one from the text the last save wrote. It
// keeps no model of the workspace between saves: at 100,000 blocks the model
// and every placement's lines held 338 MB, and a save walked every heading.
//
// The triggers and their tables are temporary: they live in the connection
// that writes the index, need no migration, and go when it closes. A
// rollback takes their rows with it.
//
// An update that changes no column records nothing, and the tables read
// whole at every save record that they changed, so the session can tell a
// write that changed nothing the files hold (`changed`): it then asks for no
// save and tells no window (E5, docs/efficiency-audit.md).
//
// A value whose label follows its node writes the node's name (EA15b part
// 2, E22, docs/plans/ea15-the-budgets.md). A rename writes the node's row
// alone, and `labels_behind` lists the node (migration v40). Its holders'
// headings keep the old name until the writes pause; then the session asks
// for the catch-up a step at a time (`stepLabels`), each step marking a few
// files' holders changed for the next render, and a node leaves the list
// with the landing of the step that wrote its last holder (`landed`), so a
// crash or a quit resumes at the next launch.

import type { Database, Statement } from 'better-sqlite3'
import { HOME_FILE, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, libraryFile, monthFile, yearFile, type HeadingCut } from '@aleph/org'
import { readMonthHeading, readYearHeading } from '@aleph/shared'
import { FilesCarry, HeldFile, IndexFiles, renderHeld, type WalkChanges } from './file-scope.js'
import { readIndexZone, readOrgFileRecords } from '../org-file-state.js'
import { definitionKeys } from './serialize-data.js'
import { renderFolder } from './sync.js'
import { deferredLabelsFrom } from '../services/labels.js'
import { nodeValueLabel } from '../services/value-labels.js'
import { statement } from '../db/statements.js'

const CHANGES = 'temp.org_changes'
/** Parents whose child lists changed. */
const PARENTS = 'temp.org_changed_parents'
/** The tables read whole that changed: they name no block, and stale the file. */
const GLOBALS = 'temp.org_changed_globals'
/** Blocks whose places or trash entry changed: what lies under them may be written elsewhere now. */
const MOVED = 'temp.org_moved'
/** Blocks into or out of the trash: their links stop or start counting. */
const TRASHED = 'temp.org_trashed'
/** Blocks whose links in changed: a value written on its line reads them, and so does an empty date. */
const LINKED = 'temp.org_linked'
/** Blocks whose creation time changed, with the old one: a Library page's month file. */
const REDATED = 'temp.org_redated'

type Into = typeof CHANGES | typeof PARENTS | typeof MOVED | typeof TRASHED | typeof LINKED

/**
 * The tables the files read per block, and the ids a row names: the block it
 * belongs to, a value's holder and target, a placement's block and, as a
 * list that changed, its parent; and what else each says about a block
 * elsewhere. The small tables read whole (the tags' bindings, the preamble)
 * name no block.
 */
type Named = readonly [expr: string, into: Into]
const WATCHED: ReadonlyArray<readonly [table: string, ids: (row: 'new' | 'old') => Named[]]> = [
  ['blocks', r => [[`${r}.id`, CHANGES], [`${r}.template_source_id`, LINKED]]],
  ['trash', r => [[`${r}.block_id`, CHANGES], [`${r}.block_id`, MOVED], [`${r}.block_id`, TRASHED]]],
  ['placements', r => [[`${r}.block_id`, CHANGES], [`${r}.parent_id`, PARENTS], [`${r}.block_id`, MOVED]]],
  ['block_tags', r => [[`${r}.block_id`, CHANGES]]],
  ['block_search_queries', r => [[`${r}.block_id`, CHANGES]]],
  ['block_trails', r => [[`${r}.block_id`, CHANGES], [`${r}.from_id`, LINKED], [`${r}.to_id`, LINKED]]],
  ['block_properties', r => [[`${r}.block_id`, CHANGES]]],
  ['block_hidden_fields', r => [[`${r}.block_id`, CHANGES]]],
  ['block_template_declines', r => [[`${r}.block_id`, CHANGES]]],
  ['block_views', r => [[`${r}.block_id`, CHANGES]]],
  [
    'block_property_values',
    r => [
      [`(SELECT block_id FROM main.block_properties WHERE id = ${r}.property_id)`, CHANGES],
      [`${r}.ref_block_id`, CHANGES],
    ],
  ],
  ['block_links', r => [[`${r}.target`, LINKED]]],
  ['property_definitions', r => [[`${r}.id`, CHANGES]]],
  // A tag's settings are written on its heading, and say whether a tag
  // block the files leave out holds rows (`recordOrgFiles`).
  ['tag_colors', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_extends', r => [[`${r}.tag_id`, CHANGES], [`${r}.parent_id`, CHANGES]]],
  ['tag_tasks', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_clippings', r => [[`${r}.tag_id`, CHANGES]]],
  ['tag_children', r => [[`${r}.tag_id`, CHANGES], [`${r}.child_id`, CHANGES]]],
  // A field's heading and switch per tag, on the definition's drawer (docs/plans/inverse-by-tag.md).
  ['tag_field_settings', r => [[`${r}.property_id`, CHANGES]]],
]
/** The tables read whole at every save that name no block: the tags' bindings and the preamble. */
const READ_WHOLE = ['tag_properties', 'org_preamble'] as const
/** The files those are written in. */
const WHOLE_FILES = [HOME_FILE, 'tags.org', 'properties.org']
const EVENTS = ['insert', 'update', 'delete'] as const
const MONTH_FILE = /^calendar\/(\d{4})-\d{2}\.org$/u

/** An update's condition: a column changed. One that writes what was there records nothing. */
function whenChanged(db: Database, table: string): string {
  const columns = db.prepare(`SELECT name FROM pragma_table_info(?, 'main')`).pluck().all(table) as string[]
  return `WHEN ${columns.map(c => `old."${c}" IS NOT new."${c}"`).join(' OR ')}`
}

/** The files the writer keeps between saves, at most: the last ones written (EA12b). */
const HELD_FILES = 4
/**
 * The text the files written before the last save may hold between them, in
 * UTF-16 units (EA15b part 2c). The last save's files stay whatever their
 * length: one let go is cut again from its copy at its next save, 90 ms at
 * 106 MB.
 */
const HELD_TEXT = 64 * 1024 * 1024
/** The ids a kept file's unrendered writes may name before a fresh start costs less. */
const HELD_OWED = 50_000

/** Above this share of the index changed, a full render costs less than reading what each block reaches. */
const FULL_RENDER_SHARE = 0.25
/** Below this many blocks changed, the share isn't asked. */
const FULL_RENDER_FLOOR = 5_000

/** A step of a rename's catch-up marks this many holders at most (EA15b part 2c). */
const STEP_HOLDERS = 250
/** And the holders of this many files at most. */
const STEP_FILES = 4

/** A node's catch-up: its holders in the order the steps take them, as far as the steps got, for one name. */
export interface Catching {
  /** The name the files take for it. */
  name: string | null
  holders: string[]
  /** The next holder a step marks. */
  at: number
}

/**
 * The nodes a render wrote every holder of, each with the name it wrote:
 * its landing takes them off `labels_behind` (`landed`). `entry` is the
 * catch-up that got there; null after a full render.
 */
export type LabelsWritten = ReadonlyArray<{ id: string; name: string | null; entry: Catching | null }>

/** What the writes since the last render touched: the trash file renders again when they reach it (EA4). */
export interface Touched {
  blocks: string[]
  /** Parents whose child lists changed. */
  parents: string[]
  /** A table read whole changed: the tags' bindings or the preamble. */
  globals: boolean
}

/** What the triggers recorded since the last render. */
interface Recorded {
  changed: string[]
  parents: string[]
  globals: boolean
  moved: string[]
  trashed: string[]
  linked: string[]
  redated: Array<{ id: string; was: number }>
}

/** What a render produced, and how. */
export interface RenderedOrg {
  /**
   * Each file the writes reached, as it should read now: a text, or null for
   * a file the folder no longer holds. A file whose text is the one it holds
   * is here too: the caller compares each with its record.
   */
  files: Map<string, string | null>
  /** Every file was rendered: a file the records name and `files` doesn't is gone. */
  whole: boolean
  /** Whether the files carry a block, as a full render's `written` says. */
  carries: { has(id: string): boolean }
  /**
   * The blocks whose place in the files the writes may have changed: the
   * record of what the files leave out asks again about these alone. Null
   * after a full render, which asks about every block.
   */
  asked: string[] | null
  /**
   * The blocks whose places or trash entry changed: one the files no longer
   * carry takes what lies under it out of them too.
   */
  moved: string[]
  /** Why everything was rendered, or null for a save that rendered what the writes reached. */
  full: string | null
  /** Blocks the writes named. */
  read: number
  /** Child lists the writes changed. */
  lists: number
  /** Files rendered. */
  rendered: number
  /**
   * The rows the renders read from the index: the headings they opened, and
   * the values those write (EA15b). Null after a full render, which reads every row.
   */
  rows: number | null
  /** What the writes since the last render touched. */
  touched: Touched
  /** The renamed nodes whose holders the files now hold in full, for the landing (`landed`). */
  labels: LabelsWritten
}

export class OrgWriter {
  /** Why the next render takes the whole folder, or null for one by file. */
  private coldReason: string | null
  private anyChange: Statement | null = null
  /** Each live definition's drawer key at the last render: a rename moves its holders' keys. */
  private keys: Map<string, string> | null = null
  /** The files kept between saves, the last written last (EA12b). */
  private readonly held = new Map<string, HeldFile>()
  /** Files the next render takes whatever the writes reached, and whether the trash file renders again (`touch`). */
  private forced: { paths: Set<string>; trash: boolean } | null = null
  /** Each renamed node's catch-up, as far as the steps got (EA15b part 2c). */
  private readonly catching = new Map<string, Catching>()
  /** The nodes the step asked for since the last render finishes. */
  private stepped: LabelsWritten = []
  /**
   * The holders the steps marked since the last render, by the file their
   * heading is in: a value's label is written in its holder's drawer alone,
   * so that file is all a step renders (EA15b part 2d).
   */
  private relabel = new Map<string, string[]>()
  /**
   * The nodes whose catch-up started since the last render: the trash file
   * hears them, and writes the rows in it that name one (F5, EA15b part 2d).
   */
  private named = new Set<string>()

  /**
   * `whole` renders the folder whole at the first save: after a rebuild,
   * whose load may have written what the files lack. `base` gives the text
   * the last save wrote to a file the writer doesn't hold, when the caller
   * has it (`LastWritten.rendered`): its render takes every heading the
   * writes since didn't reach from there (EA15b). `held` caps the files kept.
   */
  constructor(
    private readonly db: Database,
    whole: string | null = null,
    private readonly base: (path: string) => string | null = () => null,
    private readonly heldFiles = HELD_FILES,
  ) {
    this.coldReason = whole
  }

  /** Start recording what each write touches. Call once the open is done. */
  install(): void {
    const db = this.db
    for (const table of [CHANGES, PARENTS, MOVED, TRASHED, LINKED]) db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY)`)
    db.exec(`CREATE TABLE IF NOT EXISTS ${GLOBALS} (name TEXT PRIMARY KEY)`)
    db.exec(`CREATE TABLE IF NOT EXISTS ${REDATED} (id TEXT PRIMARY KEY, was INTEGER NOT NULL)`)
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
    db.exec(
      `CREATE TEMP TRIGGER IF NOT EXISTS org_redated AFTER UPDATE OF created_at ON main.blocks WHEN old.created_at IS NOT new.created_at ` +
        `BEGIN INSERT INTO ${REDATED} (id, was) SELECT old.id, old.created_at WHERE NOT EXISTS (SELECT 1 FROM ${REDATED} WHERE id = old.id); END`,
    )
    // A Library page whose entry goes leaves its month's file, as one whose
    // time moved does: a row an undo takes away for good is gone from the
    // index by the save, so its time is kept here as its entry goes, with
    // the block still there (take-away.ts deletes the places first).
    db.exec(
      `CREATE TEMP TRIGGER IF NOT EXISTS org_unfiled AFTER DELETE ON main.placements WHEN old.parent_id = '${LIBRARY_BLOCK_ID}' ` +
        `BEGIN INSERT INTO ${REDATED} (id, was) SELECT b.id, b.created_at FROM main.blocks b WHERE b.id = old.block_id ` +
        `AND NOT EXISTS (SELECT 1 FROM ${REDATED} WHERE id = old.block_id); END`,
    )
    this.anyChange = db.prepare(
      `SELECT EXISTS (SELECT 1 FROM ${CHANGES}) OR EXISTS (SELECT 1 FROM ${PARENTS}) OR EXISTS (SELECT 1 FROM ${GLOBALS})`,
    ).pluck()
    this.keys = definitionKeys(db)
  }

  /** Stop recording; the connection may close after. */
  uninstall(): void {
    for (const table of [...WATCHED.map(([t]) => t), ...READ_WHOLE]) {
      for (const event of EVENTS) {
        this.db.exec(`DROP TRIGGER IF EXISTS temp.org_changes_${table}_${event}`)
      }
    }
    this.db.exec('DROP TRIGGER IF EXISTS temp.org_redated')
    this.db.exec('DROP TRIGGER IF EXISTS temp.org_unfiled')
    this.anyChange = null
    for (const table of [CHANGES, PARENTS, GLOBALS, MOVED, TRASHED, LINKED, REDATED]) this.db.exec(`DROP TABLE IF EXISTS ${table}`)
    this.reset('the writer stopped')
  }

  /**
   * Whether a write since the last render changed what the files hold. A
   * writer not recording says so, since it can't tell.
   */
  changed(): boolean {
    return this.forced !== null || this.relabel.size > 0 || this.anyChange === null || this.anyChange.get() === 1
  }

  /**
   * Whether a renamed node's holders still write its old name somewhere
   * (EA15b part 2c): its typing goes on, or the catch-up hasn't written them
   * all. What reads the folder as a whole waits for it (the idle check,
   * History's next version, a rebuild from the files).
   */
  labelsBehind(): boolean {
    return labelsBehind(this.db)
  }

  /** Whether the catch-up has a step to take: a node no typing defers. */
  labelsDue(): boolean {
    return labelsDue(this.db).length > 0
  }

  /**
   * The next step of the catch-up: up to `STEP_HOLDERS` holders, of up to
   * `STEP_FILES` files, marked for the next render, which writes their
   * headings' files with the node's name, and no file they are only placed
   * in (EA15b part 2d). The nodes whose last holder it marks are that
   * render's `labels`. False when no step is due.
   */
  stepLabels(): boolean {
    const db = this.db
    const due = labelsDue(db)
    if (due.length === 0) return false
    const where = new IndexFiles(db)
    const files = new Set<string>()
    let picked = 0
    const finished: Array<{ id: string; name: string | null; entry: Catching }> = []
    let full = false
    for (const id of due) {
      const name = writtenName(db, id)
      let entry = this.catching.get(id)
      if (entry === undefined || entry.name !== name) {
        entry = { name, holders: orderedHolders(db, id), at: 0 }
        this.catching.set(id, entry)
        this.named.add(id)
      }
      while (entry.at < entry.holders.length) {
        if (picked >= STEP_HOLDERS) {
          full = true
          break
        }
        const holder = entry.holders[entry.at]!
        // A holder no file writes (one in the trash) has nothing to catch up.
        const file = where.headingFile(holder)
        if (file !== null && !files.has(file)) {
          if (files.size >= STEP_FILES) {
            full = true
            break
          }
          files.add(file)
        }
        if (file !== null) {
          picked++
          const marked = this.relabel.get(file)
          if (marked === undefined) this.relabel.set(file, [holder])
          else marked.push(holder)
        }
        entry.at++
      }
      if (entry.at >= entry.holders.length) finished.push({ id, name, entry })
      if (full) break
    }
    this.stepped = [...this.stepped, ...finished]
    return true
  }

  /**
   * A render landed in the files: the nodes it wrote every holder of leave
   * `labels_behind`, unless their name moved since, or a typing defers it.
   */
  landed(labels: LabelsWritten): void {
    const db = this.db
    for (const { id, name, entry } of labels) {
      if (entry !== null && this.catching.get(id) !== entry) continue
      if (deferredLabelsFrom(db, id) !== undefined || writtenName(db, id) !== name) continue
      statement(db, 'DELETE FROM labels_behind WHERE id = ?').run(id)
      this.catching.delete(id)
    }
  }

  /**
   * The next render takes `paths` too, and the trash file whole: the files a
   * computer held back while another wrote them (EA13b,
   * docs/plans/ea13-devices-in-sync.md, §6), written once it holds the role.
   */
  touch(paths: Iterable<string>): void {
    this.forced ??= { paths: new Set(), trash: true }
    for (const path of paths) this.forced.paths.add(path)
  }

  /**
   * The next render takes the whole folder: after a write that failed, or a
   * check that found the files and the index apart.
   */
  reset(reason: string): void {
    this.coldReason = reason
  }

  /** The texts of the files the writes since the last render reached. */
  render(): RenderedOrg {
    const db = this.db
    const recorded = this.drain()
    const forced = this.forced
    this.forced = null
    // A catch-up whose node's name moved starts again: the holders written
    // so far took the name before (EA15b part 2c).
    for (const [id, entry] of this.catching) if (writtenName(db, id) !== entry.name) this.catching.delete(id)
    const stepped = this.stepped
    this.stepped = []
    // What the catch-up's steps marked: each holder's heading file renders,
    // hearing its own holders alone. Their place didn't change, so they join
    // what the writes touched and stay out of what the files are asked about.
    const relabel = this.relabel
    this.relabel = new Map()
    const named = this.named
    this.named = new Set()
    const relabelled = [...relabel.values()].flat()
    const touched: Touched = {
      blocks: relabelled.length === 0 && named.size === 0 ? recorded.changed : [...recorded.changed, ...relabelled, ...named],
      parents: recorded.parents,
      globals: recorded.globals || forced?.trash === true,
    }
    const counts = { read: recorded.changed.length + relabelled.length, lists: recorded.parents.length }
    if (
      this.coldReason === null &&
      recorded.changed.length > FULL_RENDER_FLOOR &&
      recorded.changed.length > (db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number) * FULL_RENDER_SHARE
    ) {
      this.coldReason = `${recorded.changed.length} blocks changed`
    }
    if (this.coldReason === null) {
      const reached = touchedFiles(db, recorded, this.keys)
      this.keys = reached.keys
      // Every kept file hears what the writes named, reached or not: what
      // it read from the index may have changed all the same.
      for (const file of this.held.values()) file.heard(reached.changes)
      const paths = forced === null ? reached.paths : new Set([...reached.paths, ...forced.paths])
      for (const path of relabel.keys()) paths.add(path)
      const rendering = [...paths].map(path => this.held.get(path) ?? this.start(path, reached.changes))
      for (const file of rendering) {
        const ids = relabel.get(file.path)
        if (ids !== undefined) file.heard({ blocks: new Set(ids), unreached: new Set(), library: false, definitions: false })
      }
      let files = renderHeld(rendering)
      // A month's file that went or came may take its year's with it.
      if (files !== null) {
        const records = readOrgFileRecords(db)
        const years = new Set<string>()
        for (const [path, text] of files) {
          const month = MONTH_FILE.exec(path)
          if (month !== null && (text === null) === records.has(path)) years.add(yearFile(Number(month[1])))
        }
        const more = [...years].filter(path => !files!.has(path)).map(path => this.held.get(path) ?? this.start(path, reached.changes))
        const yearsRendered = more.length === 0 ? new Map() : renderHeld(more)
        if (yearsRendered === null) files = null
        else {
          for (const [path, text] of yearsRendered) files.set(path, text)
          rendering.push(...more)
        }
      }
      if (files !== null) {
        this.keep(rendering)
        const cuts = new Map<string, HeadingCut>()
        for (const file of rendering) if (file.headings !== null) cuts.set(file.path, file.headings)
        return {
          files,
          whole: false,
          carries: new FilesCarry(db, files, cuts),
          asked: reached.asked,
          moved: reached.moved,
          full: null,
          ...counts,
          rendered: files.size,
          rows: rendering.reduce((n, file) => n + file.read.rows, 0),
          touched,
          labels: stepped,
        }
      }
      this.coldReason = 'a file a render alone can\'t scope'
    }
    const full = this.coldReason
    this.coldReason = null
    this.held.clear()
    this.keys = definitionKeys(db)
    // Every holder is written: each node no typing defers is caught up.
    this.catching.clear()
    const labels = labelsDue(db).map(id => ({ id, name: writtenName(db, id), entry: null }))
    const rendered = renderFolder(db)
    return {
      files: rendered.files,
      whole: true,
      carries: rendered.written,
      asked: null,
      moved: [],
      full,
      ...counts,
      rendered: rendered.files.size,
      rows: null,
      // Whatever reads this writer's renders reads everything again too.
      touched: { ...touched, globals: true },
      labels,
    }
  }

  /**
   * A file the writer doesn't hold, from the text its last save wrote when
   * there is one, hearing what this save's writes named: that text is from
   * before them.
   */
  private start(path: string, changes: WalkChanges): HeldFile {
    const file = new HeldFile(this.db, path, this.base(path))
    file.heard(changes)
    return file
  }

  /**
   * Keep the files just rendered, the last written last, within the bounds:
   * `heldFiles` files, and `HELD_TEXT` of text among the ones written before
   * this save (EA15b part 2c). A file let go starts again from the text its
   * save wrote: what the writes since named, which it hadn't rendered, its
   * text didn't need.
   */
  private keep(rendered: readonly HeldFile[]): void {
    const now = new Set<string>()
    for (const file of rendered) {
      this.held.delete(file.path)
      this.held.set(file.path, file)
      now.add(file.path)
    }
    let before = 0
    for (const [path, file] of this.held) if (!now.has(path)) before += file.text?.length ?? 0
    for (const [path, file] of this.held) {
      const last = this.held.size === 1
      const older = !now.has(path)
      if (!last && (this.held.size > this.heldFiles || file.owed > HELD_OWED || file.text === null || (older && before > HELD_TEXT))) {
        this.held.delete(path)
        if (older) before -= file.text?.length ?? 0
      }
    }
  }

  /** Read and clear what the triggers recorded. */
  private drain(): Recorded {
    const db = this.db
    const ids = (table: string) => db.prepare(`SELECT id FROM ${table}`).pluck().all() as string[]
    const recorded: Recorded = {
      changed: ids(CHANGES),
      parents: ids(PARENTS),
      globals: db.prepare(`SELECT EXISTS (SELECT 1 FROM ${GLOBALS})`).pluck().get() === 1,
      moved: ids(MOVED),
      trashed: ids(TRASHED),
      linked: ids(LINKED),
      redated: db.prepare(`SELECT id, was FROM ${REDATED}`).all() as Array<{ id: string; was: number }>,
    }
    for (const table of [CHANGES, PARENTS, GLOBALS, MOVED, TRASHED, LINKED, REDATED]) db.prepare(`DELETE FROM ${table}`).run()
    return recorded
  }
}

/** The nodes in `labels_behind` whose name the files can take now, in the order they were listed: no typing defers it. */
function labelsDue(db: Database): string[] {
  const ids = statement(db, 'SELECT id FROM labels_behind ORDER BY rowid', { pluck: true }).all() as string[]
  return ids.filter(id => deferredLabelsFrom(db, id) === undefined)
}

/** Whether the index lists a renamed node whose holders' files keep its old name (EA15b part 2c). */
export function labelsBehind(db: Database): boolean {
  return statement(db, 'SELECT EXISTS (SELECT 1 FROM labels_behind)', { pluck: true }).get() === 1
}

/** The name a value that follows `id` writes: the one a typing still defers its labels from, else its own; null for a node gone. */
function writtenName(db: Database, id: string): string | null {
  const row = statement(db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as { content: string; kind: string | null } | undefined
  if (row === undefined) return null
  return nodeValueLabel(deferredLabelsFrom(db, id) ?? row.content, row.kind)
}

/**
 * The blocks holding a value whose label follows `id`, in the order the
 * catch-up writes them: by the parent of each one's first place, then by
 * its making, so a step's holders share a few files (a Library page's month
 * follows its making, a day's rows their day).
 */
function orderedHolders(db: Database, id: string): string[] {
  return statement(
    db,
    'SELECT h.id FROM (SELECT DISTINCT bp.block_id AS id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
      "WHERE v.ref_block_id = ? AND v.value = '') h LEFT JOIN blocks b ON b.id = h.id " +
      'ORDER BY (SELECT p.parent_id FROM placements p WHERE p.block_id = h.id ORDER BY p.rowid LIMIT 1), b.created_at, h.id',
    { pluck: true },
  ).all(id) as string[]
}

/** The files a save renders, the blocks it asks about, and the definitions' keys it compared. */
interface Reached {
  paths: Set<string>
  /** Every block whose place in the files the writes may have changed. */
  asked: string[]
  /** The blocks whose places or trash entry changed. */
  moved: string[]
  keys: Map<string, string>
  /** What the kept files read again. */
  changes: WalkChanges
}

/**
 * The files the recorded writes reach, as the writer's model found them
 * when it held the workspace (P2's `patch`), each fact read from the index.
 * A block's files are the file its heading is in and the files its places
 * are written in, after the writes; the file a block left is its old
 * parent's, which the triggers record. Beside the blocks the writes named:
 *
 * - what lies under a block whose places changed, placed elsewhere too: its
 *   home may be another place now (a block into the trash, or out of it);
 * - the holders of a value whose facts changed: a value written on its
 *   line reads its row, its places, its children and the links into it;
 * - a date whose links in changed: an empty one is written while linked;
 * - the holders a definition's new drawer key moves;
 * - a tag whose task setting names a changed block: its heading writes the
 *   field's and the options' names;
 * - a Library page's month, after it left the Library or its time changed;
 * - a date's own file, after it moved, and a year's months' files.
 *
 * `org-writer.test.ts`'s walk holds every file, after each save, to a full
 * render: a fact a heading's text reads from another block joins here.
 */
function touchedFiles(db: Database, recorded: Recorded, keysBefore: Map<string, string> | null): Reached {
  const where = new IndexFiles(db)
  const json = (ids: Iterable<string>) => JSON.stringify([...ids])
  const paths = new Set<string>()
  const add = (path: string | null) => {
    if (path !== null) paths.add(path)
  }
  const blocks = new Set(recorded.changed)
  // A tag's task setting writes its field and its two options as links with
  // their names, on the tag's heading: `:TASK_FIELD:`, `:TASK_DONE:` and
  // `:TASK_TODO:` (F1, EA15b part 2d).
  if (recorded.changed.length > 0) {
    for (const id of db
      .prepare(
        'SELECT tag_id FROM tag_tasks WHERE field_id IN (SELECT value FROM json_each(@ids)) ' +
          'OR done_id IN (SELECT value FROM json_each(@ids)) OR todo_id IN (SELECT value FROM json_each(@ids))',
      )
      .pluck()
      .all({ ids: json(recorded.changed) }) as string[]) {
      blocks.add(id)
    }
  }
  // A block's `:TEMPLATE_DELETED:` line reads the text of each Template row
  // it names (docs/plans/template-rows-you-delete.md).
  if (recorded.changed.length > 0) {
    for (const id of db
      .prepare('SELECT block_id FROM block_template_declines WHERE source_id IN (SELECT value FROM json_each(?))')
      .pluck()
      .all(json(recorded.changed)) as string[]) {
      blocks.add(id)
    }
  }
  // The lists that changed: the triggers', and those a block into or out of
  // the trash left or joined, its places' parents.
  const lists = new Set(recorded.parents)
  if (recorded.trashed.length > 0) {
    for (const id of db
      .prepare('SELECT DISTINCT parent_id FROM placements WHERE block_id IN (SELECT value FROM json_each(?)) AND parent_id IS NOT NULL')
      .pluck()
      .all(json(recorded.trashed)) as string[]) {
      lists.add(id)
    }
  }

  // What lies under a block whose places changed: its reach may have
  // changed, and one placed elsewhere too may have its home there now.
  const unreached = new Set([...recorded.moved, ...recorded.trashed])
  if (unreached.size > 0) {
    for (const r of db
      .prepare(
        'WITH RECURSIVE under(id) AS (SELECT p.block_id FROM placements p WHERE p.parent_id IN (SELECT value FROM json_each(?)) ' +
          'UNION SELECT p.block_id FROM placements p JOIN under ON p.parent_id = under.id) ' +
          'SELECT id, (SELECT COUNT(*) FROM placements q WHERE q.block_id = under.id AND q.parent_id IS NOT NULL) AS places FROM under',
      )
      .all(json(unreached)) as Array<{ id: string; places: number }>) {
      unreached.add(r.id)
      if (r.places > 1) blocks.add(r.id)
    }
  }

  // The links a block into or out of the trash makes stop or start counting.
  const linked = new Set(recorded.linked)
  if (recorded.trashed.length > 0) {
    for (const id of db
      .prepare('SELECT target FROM block_links WHERE source_id IN (SELECT value FROM json_each(?))')
      .pluck()
      .all(json(recorded.trashed)) as string[]) {
      linked.add(id)
    }
  }

  // A definition whose drawer key changed moves its holders' keys.
  const keys = keysBefore === null || blocks.size > 0 ? definitionKeys(db) : keysBefore
  let definitions = false
  if (keysBefore !== null && keys !== keysBefore) {
    const moved = [...new Set([...keysBefore.keys(), ...keys.keys()])].filter(id => keysBefore.get(id) !== keys.get(id))
    definitions = moved.length > 0
    if (moved.length > 0) {
      const named = json(moved)
      for (const id of db
        .prepare(
          'SELECT block_id FROM block_properties WHERE property_id IN (SELECT value FROM json_each(@named)) ' +
            'UNION SELECT block_id FROM block_hidden_fields WHERE property_id IN (SELECT value FROM json_each(@named)) ' +
            'UNION SELECT v.block_id FROM block_views v, json_each(@named) d ' +
            'WHERE v.sort_property_id = d.value OR v.group_property_id = d.value OR instr(v.show_fields, d.value) > 0',
        )
        .pluck()
        .all({ named }) as string[]) {
        blocks.add(id)
      }
    }
  }

  // The holders of a value whose facts changed: only a value with no place
  // is written from its row (`ownLine`) or under its first holder (FD5),
  // and one whose places changed may have just lost or gained its last.
  // And the values a changed holder keeps children of (FD5), whose heading
  // may move to another holder.
  for (const id of db
    .prepare(
      'SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
        'WHERE v.ref_block_id IN (SELECT value FROM json_each(@facts)) AND (v.ref_block_id IN (SELECT value FROM json_each(@moved)) ' +
        'OR NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = v.ref_block_id AND p.parent_id IS NOT NULL))',
    )
    .pluck()
    .all({ facts: json([...blocks, ...linked, ...lists]), moved: json(recorded.moved) }) as string[]) {
    blocks.add(id)
  }
  for (const id of db
    .prepare(
      'SELECT DISTINCT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
        'WHERE bp.block_id IN (SELECT value FROM json_each(?)) AND v.ref_block_id IS NOT NULL ' +
        'AND EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = v.ref_block_id) ' +
        'AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = v.ref_block_id AND p.parent_id IS NOT NULL)',
    )
    .pluck()
    .all(json(recorded.changed)) as string[]) {
    blocks.add(id)
  }

  for (const id of blocks) {
    add(where.headingFile(id))
    for (const path of where.placeFiles(id)) paths.add(path)
  }
  for (const parent of lists) add(parent === ROOT_BLOCK_ID ? HOME_FILE : where.headingFile(parent))
  // An empty date is written while something links to it.
  for (const id of linked) {
    const path = where.headingFile(id)
    if (path !== null && path.startsWith('calendar/')) paths.add(path)
  }
  // A page that left the Library, or whose time moved, leaves its month.
  if (lists.has(LIBRARY_BLOCK_ID)) {
    const created = db.prepare('SELECT id, created_at FROM blocks WHERE id IN (SELECT value FROM json_each(?))').all(json(recorded.changed)) as Array<{
      id: string
      created_at: number
    }>
    for (const r of created) paths.add(libraryFile(r.created_at, readIndexZone(db)))
  }
  for (const r of recorded.redated) paths.add(libraryFile(r.was, readIndexZone(db)))
  // A date that moved leaves the file it started, and a year its months'.
  if (recorded.moved.length > 0) {
    const text = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
    const children = db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck()
    for (const id of recorded.moved) {
      const content = (text.get(id) as string | undefined) ?? ''
      const month = readMonthHeading(content)
      if (month !== null) paths.add(monthFile(month.y, month.m))
      const y = readYearHeading(content)
      if (y === null) continue
      paths.add(yearFile(y))
      for (const child of children.all(id) as string[]) {
        const m = readMonthHeading((text.get(child) as string | undefined) ?? '')
        if (m !== null && m.y === y) paths.add(monthFile(y, m.m))
      }
    }
  }
  if (recorded.globals) for (const path of WHOLE_FILES) paths.add(path)

  // The blocks whose place in the files may have changed, with the dates
  // above each: a day emptied may empty its month, and a month its year.
  const asked = new Set([...blocks, ...linked, ...lists, ...recorded.trashed])
  if (asked.size > 0) {
    for (const id of db
      .prepare(
        'WITH RECURSIVE up(id, depth) AS (SELECT value, 0 FROM json_each(?) ' +
          'UNION SELECT p.parent_id, up.depth + 1 FROM up JOIN placements p ON p.block_id = up.id WHERE up.depth < 3 AND p.parent_id IS NOT NULL) ' +
          'SELECT id FROM up',
      )
      .pluck()
      .all(json(asked)) as string[]) {
      asked.add(id)
    }
  }
  const changes: WalkChanges = {
    blocks: new Set([...blocks, ...linked, ...lists, ...recorded.trashed, ...recorded.moved]),
    unreached,
    library: lists.has(LIBRARY_BLOCK_ID) || recorded.redated.length > 0,
    definitions,
  }
  return { paths, asked: [...asked], keys, moved: recorded.moved, changes }
}
