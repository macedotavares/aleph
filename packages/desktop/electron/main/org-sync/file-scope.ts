// A few of the folder's files rendered alone from the index (EA12a,
// docs/plans/ea12-the-folder-of-org-files.md, §2, the idle check).
//
// A full render reads the whole index: 1.3 s at 100,000 blocks, on the main
// process. The idle check asks only for the files the saves wrote since it
// last ran. Each file's blocks are found from its node down, as the writer's
// walk (`serializeFolder`) finds them: through each list, into a row whose
// heading the file writes, and no further into a row written as a placement
// line, or one that starts a file of its own. The model then reads those
// blocks, with what their text reads from elsewhere (`loadFiles`), and
// `serializeFiles` renders them with the writer's own walk.
//
// A shape the walk can't scope exactly returns null, and the caller renders
// the folder whole: two years or two months under one heading, an anchor
// placed below Root, a path the layout doesn't name.

import type { Database, Statement } from 'better-sqlite3'
import {
  ANCHOR_FILE,
  ANCHOR_IDS,
  DAYS_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  serializeFiles,
  type FileRequest,
} from '@aleph/org'
import { readMonthHeading, readYearHeading } from '@aleph/shared'
import { SerializeModel, liveDefinitionIds } from './serialize-data.js'

const ANCHORS = new Set<string>(ANCHOR_IDS)
const YEAR_FILE = /^calendar\/(\d{4})\.org$/u
const MONTH_FILE = /^calendar\/(\d{4})-(\d{2})\.org$/u
const LIBRARY_FILE = /^library\/(-?\d+)-(\d{2})\.org$/u

/** How the walk reads a block's list: as `writeChildren` writes it under that block. */
type Visit =
  /** A row: its values that keep children first (FD5), then its children. */
  | 'row'
  /** A tag block, a definition or a value's heading: its children alone. */
  | 'children'
  /** The Tags anchor: each named tag block, in full. */
  | 'tags'
  /** The Properties anchor: each definition, and the rows beside them. */
  | 'properties'
  /** The Calendar: each year a file of its own. */
  | 'calendar'
  /** A year in a file of its own: each of its months a file too. */
  | 'year'
  /** The Library: every page in a month's file. */
  | 'library'

/** No exact scope: the caller renders whole. */
class Unscoped extends Error {}

/**
 * The files at `paths` as a full render writes them, each read and rendered
 * alone: a text, or null for a file the render writes nothing to. Null when
 * the files hold a shape the walk can't scope.
 */
export function renderFiles(db: Database, paths: Iterable<string>): Map<string, string | null> | null {
  try {
    return new FileScopeWalk(db).render([...paths])
  } catch (err) {
    if (err instanceof Unscoped) return null
    throw err
  }
}

interface Place {
  parent: string
  rowid: number
}

class FileScopeWalk {
  /** Every block the files write, as a heading or a placement line, and the values they hold. */
  private readonly blocks = new Set<string>()
  /** The blocks whose lists are read. */
  private readonly parents = new Set<string>()
  private readonly reachable = new Set<string>([ROOT_BLOCK_ID])
  private readonly unreachable = new Set<string>()
  private readonly valueHeadings = new Map<string, string[]>()
  private readonly placesOf = new Map<string, Place[]>()
  private readonly trashed = new Set<string>()
  private readonly visited = new Set<string>()
  private readonly valuesHeld = new Map<string, string[]>()
  private defs: Set<string> | null = null
  private readonly childrenOf: Statement
  private readonly rowOf: Statement
  private readonly valuesOf: Statement
  private readonly firstHolder: Statement

  constructor(private readonly db: Database) {
    this.childrenOf = db
      .prepare('SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY position, rowid')
      .pluck()
    this.rowOf = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
    this.valuesOf = db
      .prepare(
        'SELECT DISTINCT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
          'WHERE bp.block_id = ? AND v.ref_block_id IS NOT NULL',
      )
      .pluck()
    // `setValueHeadings`: the first live holder by id, the value itself aside.
    this.firstHolder = db
      .prepare(
        'SELECT MIN(bp.block_id) FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
          'JOIN blocks b ON b.id = bp.block_id WHERE v.ref_block_id = ? AND bp.block_id != ? AND bp.block_id NOT IN (SELECT block_id FROM trash)',
      )
      .pluck()
  }

  render(paths: readonly string[]): Map<string, string | null> {
    const out = new Map<string, string | null>()
    const requests: FileRequest[] = []
    for (const path of paths) {
      const request = this.request(path)
      if (request === null) out.set(path, null)
      else requests.push(request)
    }
    // The values the files' drawers write: `ownLine` reads their rows.
    for (const holder of [...this.parents]) {
      for (const ref of this.values(holder)) {
        this.blocks.add(ref)
        this.parents.add(ref)
      }
    }
    // Every block's places, and whether each place's parent reaches Root:
    // what its canonical place is read from.
    this.places([...this.blocks])
    const model = SerializeModel.loadFiles(this.db, {
      blocks: this.blocks,
      parents: this.parents,
      reachable: this.reachable,
      valueHeadings: this.valueHeadings,
    })
    for (const [path, text] of serializeFiles(model.data, requests)) out.set(path, text)
    return new Map(paths.map(path => [path, out.get(path)!]))
  }

  /** A path's request, its blocks walked; null for a date's file no node takes. */
  private request(path: string): FileRequest | null {
    for (const [id, file] of ANCHOR_FILE) {
      if (file !== path) continue
      const roots = this.root()
      if (!roots.includes(id)) throw new Unscoped()
      // A row Root holds beside its anchors goes to Home's file.
      if (id === HOME_BLOCK_ID) {
        const seen = new Set<string>()
        for (const child of roots) {
          const anchorPath = ANCHOR_FILE.get(child)
          if (anchorPath !== undefined && !seen.has(anchorPath)) seen.add(anchorPath)
          else this.child(child, ROOT_BLOCK_ID)
        }
      }
      const visit: Visit =
        id === TAGS_BLOCK_ID ? 'tags' : id === PROPERTIES_BLOCK_ID ? 'properties' : id === DAYS_BLOCK_ID ? 'calendar' : id === LIBRARY_BLOCK_ID ? 'library' : 'row'
      this.visit(id, visit)
      return { path, kind: 'anchor', nodeId: id }
    }
    const year = YEAR_FILE.exec(path)
    if (year !== null) {
      const y = Number(year[1])
      const node = this.yearNode(y)
      if (node === null) return null
      this.visit(node, 'year', y)
      // Whether the year writes a file reads its months, and their days.
      for (const month of this.children(node)) {
        const m = readMonthHeading(this.content(month))
        if (m === null || m.y !== y || this.elsewhere(month, node)) continue
        this.blocks.add(month)
        this.parents.add(month)
        for (const day of this.children(month)) {
          this.blocks.add(day)
          this.parents.add(day)
        }
      }
      return { path, kind: 'year', nodeId: node, year: y }
    }
    const month = MONTH_FILE.exec(path)
    if (month !== null) {
      const y = Number(month[1])
      const yearNode = this.yearNode(y)
      const node = yearNode === null ? null : this.monthNode(yearNode, y, Number(month[2]))
      if (yearNode === null || node === null) return null
      this.visit(node, 'row')
      return { path, kind: 'month', nodeId: node, yearId: yearNode }
    }
    const page = LIBRARY_FILE.exec(path)
    // Only the spelling `libraryFile` writes: another is a file the writer never makes.
    if (page !== null && path === `library/${Number(page[1])}-${page[2]}.org`) {
      this.root()
      const pages = this.libraryMonth(Number(page[1]), Number(page[2]))
      this.places(pages)
      for (const id of pages) this.child(id, LIBRARY_BLOCK_ID)
      return { path, kind: 'library', pages }
    }
    throw new Unscoped()
  }

  /** Root's list, whose live blocks the walk reaches. */
  private root(): string[] {
    const roots = this.children(ROOT_BLOCK_ID)
    this.parents.add(ROOT_BLOCK_ID)
    for (const id of roots) {
      this.blocks.add(id)
      this.reachable.add(id)
    }
    return roots
  }

  /** The year under the Calendar whose file `y` names; null with none. */
  private yearNode(y: number): string | null {
    if (!this.root().includes(DAYS_BLOCK_ID)) throw new Unscoped()
    const years = this.list(DAYS_BLOCK_ID)
    let found: string | null = null
    for (const child of years) {
      if (readYearHeading(this.content(child)) !== y || this.elsewhere(child, DAYS_BLOCK_ID)) continue
      if (found !== null) throw new Unscoped()
      found = child
    }
    return found
  }

  /** The month under `yearNode` whose file `y`-`m` names; null with none. */
  private monthNode(yearNode: string, y: number, m: number): string | null {
    let found: string | null = null
    for (const child of this.list(yearNode)) {
      const read = readMonthHeading(this.content(child))
      if (read === null || read.y !== y || read.m !== m || this.elsewhere(child, yearNode)) continue
      if (found !== null) throw new Unscoped()
      found = child
    }
    return found
  }

  /** The Library's pages made in month `m` of `y`, local time, in its order. */
  private libraryMonth(y: number, m: number): string[] {
    const start = new Date(0)
    start.setFullYear(y, m - 1, 1)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setMonth(end.getMonth() + 1)
    return this.db
      .prepare(
        'SELECT p.block_id FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = ? ' +
          'WHERE b.created_at >= ? AND b.created_at < ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
      )
      .pluck()
      .all(LIBRARY_BLOCK_ID, start.getTime(), end.getTime()) as string[]
  }

  /** `parent`'s live list, its blocks in the scope with their places read; each reached when `parent` is. */
  private list(parent: string): string[] {
    const kids = this.children(parent)
    this.parents.add(parent)
    this.places(kids)
    for (const kid of kids) {
      this.blocks.add(kid)
      if (this.reachable.has(parent)) this.reachable.add(kid)
    }
    return kids
  }

  /** Walk `id`'s list, written as `visit` says. */
  private visit(id: string, visit: Visit, year?: number): void {
    if (this.visited.has(id)) return
    this.visited.add(id)
    this.blocks.add(id)
    if (visit !== 'children') {
      for (const ref of this.values(id)) this.valueHeading(ref, id)
    }
    if (visit === 'library') return
    const kids = this.list(id)
    if (visit === 'tags') {
      for (const tag of kids) if (this.content(tag) !== '') this.visit(tag, 'children')
      return
    }
    if (visit === 'properties') {
      const defs = this.definitions()
      for (const child of kids) {
        if (defs.has(child)) continue
        if (this.content(child).trim() === '' && this.children(child).length === 0) continue
        this.child(child, id)
      }
      for (const def of defs) this.visit(def, 'children')
      return
    }
    // A date that starts a file of its own is that file's; two under one
    // heading read which is empty to know which takes it, beyond the walk.
    const dated: number[] = []
    for (const child of kids) {
      if (visit === 'calendar' && !this.elsewhere(child, id)) {
        const y = readYearHeading(this.content(child))
        if (y !== null) {
          dated.push(y)
          continue
        }
      }
      if (visit === 'year' && !this.elsewhere(child, id)) {
        const m = readMonthHeading(this.content(child))
        if (m !== null && m.y === year) {
          dated.push(m.m)
          continue
        }
      }
      this.child(child, id)
    }
    if (new Set(dated).size !== dated.length) throw new Unscoped()
  }

  /** A child the walk writes under `parent`: in full, or as a placement line. */
  private child(id: string, parent: string): void {
    this.blocks.add(id)
    if (ANCHORS.has(id)) throw new Unscoped()
    // A live block under a block the walk reaches is reached.
    if (this.reachable.has(parent)) this.reachable.add(id)
    if (this.elsewhere(id, parent)) return
    this.visit(id, 'row')
  }

  /** A value `holder` holds, written as a heading under it when it keeps children, has no place, and `holder` is its first live holder (FD5). */
  private valueHeading(ref: string, holder: string): void {
    if (ref === holder || this.rowOf.get(ref) === undefined || this.isTrashed(ref)) return
    if (this.children(ref).length === 0 || this.places([ref]).get(ref)!.length > 0) return
    if (this.firstHolder.get(ref, ref) !== holder) return
    const list = this.valueHeadings.get(holder)
    if (list === undefined) this.valueHeadings.set(holder, [ref])
    else if (!list.includes(ref)) list.push(ref)
    this.visit(ref, 'children')
  }

  /** Whether the writer puts `id` under `parent` as a placement line: its canonical place is elsewhere. */
  private elsewhere(id: string, parent: string): boolean {
    const canonical = this.canonical(id)
    return canonical !== undefined && canonical !== parent && !ANCHORS.has(id)
  }

  /** `setCanonical`'s answer: a definition's is Properties; a block in several reached places, the Library's or its first. */
  private canonical(id: string): string | undefined {
    if (this.definitions().has(id)) return PROPERTIES_BLOCK_ID
    if (this.isTrashed(id)) return undefined
    const parents = this.places([id]).get(id)!.map(p => p.parent).filter(p => this.reaches(p))
    if (parents.length <= 1) return undefined
    return parents.includes(LIBRARY_BLOCK_ID) ? LIBRARY_BLOCK_ID : parents[0]
  }

  /** Each of `ids`' places, read once, with whether each place's parent reaches Root. */
  private places(ids: readonly string[]): Map<string, Place[]> {
    const wanted = ids.filter(id => !this.placesOf.has(id))
    if (wanted.length > 0) {
      const json = JSON.stringify(wanted)
      for (const id of wanted) this.placesOf.set(id, [])
      for (const r of this.db
        .prepare(
          'SELECT block_id, parent_id, rowid FROM placements WHERE parent_id IS NOT NULL AND block_id IN (SELECT value FROM json_each(?)) ORDER BY rowid',
        )
        .all(json) as Array<{ block_id: string; parent_id: string; rowid: number }>) {
        this.placesOf.get(r.block_id)!.push({ parent: r.parent_id, rowid: r.rowid })
      }
      for (const id of this.db.prepare('SELECT block_id FROM trash WHERE block_id IN (SELECT value FROM json_each(?))').pluck().all(json) as string[]) {
        this.trashed.add(id)
      }
      const parents = new Set<string>()
      for (const id of wanted) for (const p of this.placesOf.get(id)!) parents.add(p.parent)
      this.settleReach([...parents])
    }
    return new Map(ids.map(id => [id, this.placesOf.get(id)!]))
  }

  private isTrashed(id: string): boolean {
    this.places([id])
    return this.trashed.has(id)
  }

  /** The writer's `reachable`: Root, or a live block placed under one that is. */
  private reaches(id: string): boolean {
    this.settleReach([id])
    return this.reachable.has(id)
  }

  private settleReach(ids: readonly string[]): void {
    const open = ids.filter(id => !this.reachable.has(id) && !this.unreachable.has(id))
    if (open.length === 0) return
    const reached = new Set(
      this.db
        .prepare(
          'WITH RECURSIVE up(start, id) AS (SELECT value, value FROM json_each(?) ' +
            'UNION SELECT up.start, p.parent_id FROM up JOIN placements p ON p.block_id = up.id ' +
            'WHERE up.id != ? AND p.parent_id IS NOT NULL AND up.id NOT IN (SELECT block_id FROM trash)) ' +
            'SELECT DISTINCT start FROM up WHERE id = ?',
        )
        .pluck()
        .all(JSON.stringify(open), ROOT_BLOCK_ID, ROOT_BLOCK_ID) as string[],
    )
    for (const id of open) (reached.has(id) ? this.reachable : this.unreachable).add(id)
  }

  /** The values `holder`'s fields hold, as blocks. */
  private values(holder: string): string[] {
    let refs = this.valuesHeld.get(holder)
    if (refs === undefined) this.valuesHeld.set(holder, (refs = this.valuesOf.all(holder) as string[]))
    return refs
  }

  private definitions(): Set<string> {
    return (this.defs ??= new Set(liveDefinitionIds(this.db)))
  }

  private children(id: string): string[] {
    return this.childrenOf.all(id) as string[]
  }

  private content(id: string): string {
    return (this.rowOf.get(id) as string | undefined) ?? ''
  }
}
