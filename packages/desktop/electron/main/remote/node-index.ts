// Another person's node as an index of its own (docs/plans/network-2-links.md,
// section 8), so that the app's own reads answer for it: its rows, its
// properties, its tags, its path. What was read and checked (`remote.db`)
// becomes the headings a load takes, cleaned and cut to the reader's limits
// (`rows.ts`), and the loader makes the index as it makes any other. The loader
// is given headings and no text, so no word of the author's is read as a
// heading, a drawer, a property, a tag or a formula.
//
// Every id in it says whose it is (`@aleph/shared`'s `remote-ids.ts`), the
// anchors every index has aside, and each is the same in the index of a newer
// copy, which then keeps every row where it is. The node stands under Network,
// as the nodes shared with the reader do. The index is in memory, and a write
// to it fails.
//
// Its load runs whole, 340 ms at 5,000 rows, so it runs on a thread of its own
// (`index-builds.ts`), which hands over the index as its bytes.

import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import type { Database as Db } from 'better-sqlite3'
import {
  DEPTH_MOST,
  FIELDS_KIND,
  LIBRARY_BLOCK_ID,
  NODE_BLOCKS_MOST,
  PROPERTIES_BLOCK_ID,
  QUOTE_KIND,
  REMOTE_OVER,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  canonicalTagName,
  formatOrgLink,
  parseReferenceAddress,
  remoteNamedId,
  remotePartId,
  remoteRowId,
  withWebLinks,
  type RemoteReference,
  type SignedBlock,
} from '@aleph/shared'
import { SHARED_BLOCK_ID, SHARED_LABEL, VALUE_HEADING_KIND, parsePlacementLine, plainOrgBlock, type OrgBlock } from '@aleph/org'
import { openMemoryDatabase, runMigrations } from '../db/index.js'
import { countTransactions } from '../db/transaction-units.js'
import { loadWorkspace } from '../org-sync/load.js'
import { eachInUnits } from '../published/units.js'
import type { Ctx } from '../services/context.js'
import { settleDayRows } from '../services/day-rows.js'
import { settleCounts } from '../services/kept-counts.js'
import { settlePins } from '../services/place-pins.js'
import { settleOwedFields } from '../services/tag-fields.js'
import { rowOf, typedFieldsOf, type TypedField } from './rows.js'

/** What an index is made from. The blocks are told by the ids their author gave them. */
export interface NodeCopy {
  /** The node, as its ids name it. */
  reference: RemoteReference
  /** The instance that answers for it now, which the links between its rows name. */
  domain: string
  /** The blocks that passed their checks: the node's own and the ones under it. */
  blocks: ReadonlyMap<string, SignedBlock>
  /** The words that stand in place of each block that can't be shown. */
  unshown: ReadonlyMap<string, string>
  /** The words a block's list ends with when rows of it are missing. */
  ends: ReadonlyMap<string, string>
}

/**
 * The most an index holds of what a small text can name many times: one more
 * place of a row it holds already, a tag, a property, and a value. A node at
 * its limits of bytes could name hundreds of thousands, and the loader, which
 * runs whole, would hold the app for seconds. What is past a limit is left out.
 */
const PLACES_MOST = NODE_BLOCKS_MOST
const NAMES_MOST = 500
const INDEX_VALUES_MOST = 10_000

/** The level the node's own heading stands at: under Network, which is under Root. */
const TOP = 3

/** What no author dated has no time, so an index made from a newer copy reads the same but for what changed. */
const UNDATED = { createdAt: 0, updatedAt: 0 }

const anchor = (id: string, title: string): OrgBlock => ({ ...plainOrgBlock(title, id === ROOT_BLOCK_ID ? 1 : 2), id })

/** One heading of the node's outline, before its text is read: a block, one more place of a row met before, or Aleph's words. */
type Step = { level: number } & ({ row: SignedBlock } | { again: string } | { id: string; words: string })

/** The node's outline: which blocks stand in it and where. A block no list leads to, and one deeper than Aleph shows, isn't in it. */
class Outline {
  /** The blocks that stand in it, by the author's ids. A link to one opens it here. */
  readonly rows = new Set<string>()
  private places = 0

  constructor(private readonly copy: NodeCopy) {}

  /** The row `id` and the rows under it. A row met again stands there as one more place of the same node. */
  *place(id: string, level: number): Generator<Step> {
    const row = this.copy.blocks.get(id)
    const words = this.copy.unshown.get(id)
    if (row === undefined && words === undefined) return
    if (this.rows.has(id)) {
      this.places += 1
      yield { level, again: id }
      return
    }
    this.rows.add(id)
    if (row === undefined) yield { level, id: remoteRowId({ ...this.copy.reference, id }), words: words ?? '' }
    else {
      yield { level, row }
      yield* this.under(row, level)
    }
  }

  private *under({ block }: SignedBlock, level: number): Generator<Step> {
    const listed = new Set(block.children)
    const deepest = level - TOP >= DEPTH_MOST
    let end = deepest && listed.size > 0 ? REMOTE_OVER.depth : this.copy.ends.get(block.id)
    if (!deepest) {
      for (const child of listed) {
        if (this.places >= PLACES_MOST && this.rows.has(child)) end = REMOTE_OVER.kept
        else yield* this.place(child, level + 1)
      }
    }
    if (end !== undefined) yield { level: level + 1, id: remotePartId(remoteRowId({ ...this.copy.reference, id: block.id }), 'end'), words: end }
  }
}

/** The headings of an outline's steps, every text in them cleaned and cut. */
class Headings {
  private readonly tags = new Map<string, OrgBlock>()
  private readonly properties = new Map<string, OrgBlock>()
  private values = 0
  /** The node where its instance answers now, whose address each link between its rows has. */
  private readonly at: RemoteReference

  constructor(
    private readonly copy: NodeCopy,
    private readonly rows: ReadonlySet<string>,
  ) {
    this.at = { ...copy.reference, domain: copy.domain }
  }

  private rowId(id: string): string {
    return remoteRowId({ ...this.copy.reference, id })
  }

  /** A text of the author's in which a link to a row that stands here opens it here. */
  private linked(text: string): string {
    return withWebLinks(text, (href, label) => {
      const to = parseReferenceAddress(href)
      if (to?.domain !== this.at.domain || to.author !== this.at.author || !this.rows.has(to.id)) return null
      return formatOrgLink(this.rowId(to.id), label ?? '')
    })
  }

  /** The key of a property the author names, defined here by its name and its type; null past the limit. */
  private property({ name, type, values }: TypedField): string | null {
    const id = remoteNamedId(this.copy.reference, 'property', `${type}:${name}`)
    let known = this.properties.get(id)
    if (known === undefined) {
      if (name === '' || this.properties.size >= NAMES_MOST) return null
      known = { ...plainOrgBlock(name, TOP), ...UNDATED, id, propType: type, propMulti: false }
      this.properties.set(id, known)
    }
    if (values.length > 1) known.propMulti = true
    return `prop@${id}`
  }

  private tag(name: string): string[] {
    const tag = canonicalTagName(name)
    if (tag === '') return []
    if (!this.tags.has(tag)) {
      if (this.tags.size >= NAMES_MOST) return []
      this.tags.set(tag, { ...plainOrgBlock(tag, TOP), ...UNDATED, id: remoteNamedId(this.copy.reference, 'tag', tag) })
    }
    return [tag]
  }

  /** A step's heading, with the headings of its values after it. */
  of(step: Step): OrgBlock[] {
    const { level } = step
    if ('again' in step) return [plainOrgBlock(formatOrgLink(this.rowId(step.again), ''), level)]
    if ('words' in step) return [{ ...plainOrgBlock(step.words, level), ...UNDATED, id: step.id }]
    const { block } = step.row
    const row = rowOf(step.row, this.at)
    const heading: OrgBlock = {
      ...plainOrgBlock(this.linked(row.content), level, row.task),
      id: this.rowId(row.id),
      createdAt: Date.parse(block.created_at),
      updatedAt: Date.parse(block.updated_at),
      note: row.note ?? '',
      // A quote is drawn apart and starts nothing. A block of any other kind shows its text (`rows.ts`).
      kind: block.kind === QUOTE_KIND ? QUOTE_KIND : null,
      icon: row.icon,
      tags: [...new Set(row.tags.flatMap((name) => this.tag(name)))],
    }
    return [heading, ...typedFieldsOf(step.row, this.at).flatMap((field) => this.valuesOf(heading, field))]
  }

  /** Writes a property's values on its row's heading, and answers the headings of those that are no row of this node. */
  private valuesOf(row: OrgBlock, field: TypedField): OrgBlock[] {
    const key = this.property(field)
    if (key === null) return []
    return field.values.flatMap((text) => {
      if (this.values >= INDEX_VALUES_MOST) return []
      this.values += 1
      const value = this.linked(text)
      // A value that is one link to a row held here is that row.
      if (parsePlacementLine(value) !== null) {
        row.properties.push([key, value])
        return []
      }
      const id = remotePartId(row.id ?? '', String(row.properties.length))
      row.properties.push([key, formatOrgLink(id, value)])
      return [{ ...plainOrgBlock(value, row.level + 1), ...UNDATED, id, kind: VALUE_HEADING_KIND, valueKind: null }]
    })
  }

  /** The tags and the properties the rows named, as each index holds its own. */
  names(): OrgBlock[] {
    return [
      anchor(TAGS_BLOCK_ID, 'Tags'),
      // Each tag with the list of its properties, empty here, which the loader would otherwise add under an id of its own.
      ...[...this.tags.values()].flatMap((tag) => [
        tag,
        { ...plainOrgBlock('Fields', TOP + 1), ...UNDATED, id: remotePartId(tag.id ?? '', FIELDS_KIND), kind: FIELDS_KIND },
      ]),
      anchor(PROPERTIES_BLOCK_ID, 'Properties'),
      ...this.properties.values(),
    ]
  }
}

/** The headings of a node's index, and what tells them from a newer copy's. */
export interface NodeHeadings {
  headings: readonly OrgBlock[]
  /** What each row, tag and property reads as, by its id. */
  reads: ReadonlyMap<string, string>
  /** The rows of each list, by its parent's id. */
  lists: ReadonlyMap<string, string>
}

/** Reads the node's headings a piece at a time (`published/units.ts`). */
export async function nodeHeadings(copy: NodeCopy): Promise<NodeHeadings> {
  const outline = new Outline(copy)
  const steps: Step[] = []
  await eachInUnits(outline.place(copy.reference.id, TOP), (step) => void steps.push(step))
  const texts = new Headings(copy, outline.rows)
  const headings = [anchor(ROOT_BLOCK_ID, 'Root'), anchor(SHARED_BLOCK_ID, SHARED_LABEL)]
  const reads = new Map<string, string>()
  const lists = new Map<string, string>()
  /** The rows above the one read, by their level. */
  const above: string[] = []
  const read = (heading: OrgBlock): void => {
    const { level: _level, ...told } = heading
    if (heading.id !== null) reads.set(heading.id, createHash('sha1').update(JSON.stringify(told)).digest('base64'))
  }
  await eachInUnits(steps, (step) => {
    const made = texts.of(step)
    headings.push(...made)
    made.forEach(read)
    const id = made[0]?.id ?? made[0]?.content ?? ''
    const parent = above[step.level - 1]
    above[step.level] = id
    if (parent !== undefined) lists.set(parent, `${lists.get(parent) ?? ''}${id}\n`)
  })
  const names = texts.names()
  names.forEach(read)
  return { headings: [...headings, ...names], reads, lists }
}

/** An index with nothing in it, as its bytes: made once, since its tables are most of what a small node's index costs. */
let empty: Buffer | null = null

function emptyIndex(): Db {
  if (empty === null) {
    const db = openMemoryDatabase()
    empty = db.serialize()
    db.close()
  }
  return opened(empty)
}

function opened(image: Buffer): Db {
  const db = new Database(image)
  db.pragma('foreign_keys = ON')
  db.pragma('recursive_triggers = ON')
  // At its version already, so this gives the connection the functions the index's triggers and reads call.
  runMigrations(db)
  countTransactions(db)
  return db
}

/** Gives what the loader named at random an id of the author's, the same in the index of a newer copy: each place, each property a row holds, and each of its values. */
function nameWhatTheLoadMade(db: Db): void {
  db.pragma('defer_foreign_keys = ON')
  db.exec(`
    UPDATE placements SET id = block_id || '@' || parent_id, created_at = (SELECT created_at FROM blocks WHERE id = block_id)
     WHERE block_id LIKE 'remote:%';
    UPDATE block_property_values SET id = (
      SELECT p.block_id || '.~value:' || p.property_id || ':' || block_property_values.position FROM block_properties p WHERE p.id = block_property_values.property_id
    );
    UPDATE block_property_values SET property_id = (SELECT p.block_id || '.~field:' || p.property_id FROM block_properties p WHERE p.id = block_property_values.property_id);
    UPDATE block_properties SET id = block_id || '.~field:' || property_id;
  `)
}

/** A node's index as its bytes, and what tells it from a newer copy's. */
export interface IndexBuilt extends Pick<NodeHeadings, 'reads' | 'lists'> {
  image: Uint8Array
}

/** The index of a node, made from its copy. The load runs whole. */
export async function buildIndex(copy: NodeCopy): Promise<IndexBuilt> {
  const { headings, reads, lists } = await nodeHeadings(copy)
  return { image: loaded(headings), reads, lists }
}

function loaded(headings: readonly OrgBlock[]): Uint8Array {
  const db = emptyIndex()
  loadWorkspace(db, headings, { graph: false, days: false, zone: 'UTC', now: 0 })
  db.transaction(() => {
    // A tagged row is filed in the Library as the reader's are. Here the Library is nobody's, and a path through it would say otherwise.
    db.prepare("DELETE FROM placements WHERE parent_id = ? AND block_id LIKE 'remote:%'").run(LIBRARY_BLOCK_ID)
    // A tag is the author's by name alone, and the colours are the reader's.
    db.exec('DELETE FROM tag_colors')
    nameWhatTheLoadMade(db)
  })()
  // What a write leaves for the next read to settle is settled now, since no read can write here.
  settleCounts(db)
  settleOwedFields(db)
  settlePins(db)
  settleDayRows(db)
  const image = db.serialize()
  db.close()
  return image
}

/** An index made, open for the app's reads. */
export function openIndex({ image }: Pick<IndexBuilt, 'image'>): Ctx {
  const db = opened(Buffer.from(image.buffer, image.byteOffset, image.byteLength))
  // Nothing of the reader's is written here, and nothing of the author's changes but by a newer copy.
  db.pragma('query_only = ON')
  return { db, requestOrgSync: () => {}, pastVersion: true }
}

/** Runs a read that keeps its work in temporary tables, which an index that takes no write refuses too. It runs whole, so no other read comes between. */
export function withScratchTables<T>(ctx: Ctx, read: (ctx: Ctx) => T): T {
  ctx.db.pragma('query_only = OFF')
  try {
    return read(ctx)
  } finally {
    ctx.db.pragma('query_only = ON')
  }
}
