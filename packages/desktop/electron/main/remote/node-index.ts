// Another person's node as an index of its own (docs/plans/network-2-links.md,
// section 8), so that the app's own reads answer for it, and every part that
// draws a node of the reader's draws it: its rows, its Properties table, its
// tags, its page. What was read and checked (`remote.db`) becomes the headings
// a load takes, cleaned and cut to the reader's limits (`rows.ts`), and the
// loader makes the index as it makes any other. No word of the author's is read
// as a heading, a drawer or a formula.
//
// Each id says whose it is (`remoteRowId`), so two people's nodes, and the
// reader's own, never share one, and a place's id is its two nodes', so the
// index of a newer copy keeps every row where it is. The node stands under
// Network, as the nodes shared with the reader do. The index is in memory and
// read only (`indexes.ts`).

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import {
  DEPTH_MOST,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  QUOTE_KIND,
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
import { SHARED_BLOCK_ID, SHARED_LABEL, plainOrgBlock, type OrgBlock } from '@aleph/org'
import { runMigrations, seedIfNeeded } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from '../services/context.js'
import { rowOf, typedFieldsOf } from './rows.js'
import { DEEPER } from './words.js'

/** What an index is made from, by the author's ids. */
export interface NodeCopy {
  /** The blocks that passed their checks: the node's own and the ones under it. */
  blocks: ReadonlyMap<string, SignedBlock>
  /** The words that stand in place of each block that can't be shown. */
  unshown: ReadonlyMap<string, string>
  /** The words a block's list ends with when rows of it are missing: none while they wait to be read. */
  ends: ReadonlyMap<string, string>
}

const anchor = (id: string, title: string): OrgBlock => ({ ...plainOrgBlock(title, id === ROOT_BLOCK_ID ? 1 : 2), id })

/** What no author dated has no time, so an index made from a newer copy reads the same but for what changed. */
const UNDATED = { createdAt: 0, updatedAt: 0 }

class Headings {
  private readonly tags = new Map<string, OrgBlock>()
  private readonly properties = new Map<string, OrgBlock>()
  private readonly rows: OrgBlock[] = []
  private readonly placed = new Set<string>()

  constructor(
    private readonly reference: RemoteReference,
    private readonly copy: NodeCopy,
  ) {}

  private rowId(id: string): string {
    return remoteRowId({ ...this.reference, id })
  }

  /** A text of the author's whose links to nodes held here open them here. */
  private linked(text: string): string {
    return withWebLinks(text, (href, label) => {
      const to = parseReferenceAddress(href)
      if (to?.domain !== this.reference.domain || to.author !== this.reference.author || !this.copy.blocks.has(to.id)) return null
      return formatOrgLink(this.rowId(to.id), label ?? '')
    })
  }

  private property(name: string, type: string, multi: boolean): string {
    const id = remoteNamedId(this.reference, 'property', `${type}:${name}`)
    const known = this.properties.get(id)
    if (known === undefined) this.properties.set(id, { ...plainOrgBlock(name, 3), ...UNDATED, id, propType: type, propMulti: multi })
    else if (multi) known.propMulti = true
    return id
  }

  private tag(name: string): string {
    const tag = canonicalTagName(name)
    if (tag !== '' && !this.tags.has(tag)) this.tags.set(tag, { ...plainOrgBlock(tag, 3), ...UNDATED, id: remoteNamedId(this.reference, 'tag', tag) })
    return tag
  }

  /** The row `id` and the rows under it. A row met again stands there as one more place of the same node. */
  place(id: string, level: number): void {
    const signed = this.copy.blocks.get(id)
    const unshown = this.copy.unshown.get(id)
    if (signed === undefined && unshown === undefined) return
    if (this.placed.has(id)) {
      this.rows.push(plainOrgBlock(formatOrgLink(this.rowId(id), signed === undefined ? '' : rowOf(signed, this.reference).content), level))
      return
    }
    this.placed.add(id)
    if (signed === undefined) this.words(this.rowId(id), unshown ?? '', level)
    else this.shown(signed, level)
  }

  /** A row that is Aleph's words about the author's node, in place of what can't be shown of it. */
  private words(id: string, text: string, level: number): void {
    this.rows.push({ ...plainOrgBlock(text, level), ...UNDATED, id })
  }

  private shown(signed: SignedBlock, level: number): void {
    const { id } = signed.block
    const row = rowOf(signed, this.reference)
    this.rows.push({
      ...plainOrgBlock(this.linked(row.content), level, row.task),
      id: this.rowId(id),
      createdAt: Date.parse(signed.block.created_at),
      updatedAt: Date.parse(signed.block.updated_at),
      note: row.note ?? '',
      // A quote is drawn apart and starts nothing. A block of any other kind shows its text (`rows.ts`).
      kind: signed.block.kind === QUOTE_KIND ? QUOTE_KIND : null,
      icon: row.icon,
      tags: row.tags.map((name) => this.tag(name)).filter((name) => name !== ''),
      properties: typedFieldsOf(signed, this.reference).flatMap((field) => {
        const key = `prop@${this.property(field.name, field.type, field.values.length > 1)}`
        return field.values.map((value): [string, string] => [key, this.linked(value)])
      }),
    })
    const deepest = level - 3 >= DEPTH_MOST
    const under = signed.block.children ?? []
    if (!deepest) for (const child of under) this.place(child, level + 1)
    const end = !deepest ? this.copy.ends.get(id) : under.length > 0 ? DEEPER : undefined
    if (end !== undefined) this.words(remotePartId(this.rowId(id), 'end'), end, level + 1)
  }

  all(): OrgBlock[] {
    return [
      anchor(ROOT_BLOCK_ID, 'Root'),
      anchor(SHARED_BLOCK_ID, SHARED_LABEL),
      ...this.rows,
      anchor(TAGS_BLOCK_ID, 'Tags'),
      ...this.tags.values(),
      anchor(PROPERTIES_BLOCK_ID, 'Properties'),
      ...this.properties.values(),
    ]
  }
}

/** An index with nothing in it, as its bytes: made once, since its tables are most of what a small node's index costs. */
let empty: Buffer | null = null

function emptyIndex(): Db {
  if (empty === null) {
    const db = new Database(':memory:')
    runMigrations(db)
    seedIfNeeded(db)
    empty = db.serialize()
    db.close()
  }
  const db = new Database(empty)
  db.pragma('foreign_keys = ON')
  db.pragma('recursive_triggers = ON')
  // At its version already, so this gives the connection the functions the index's triggers and reads call.
  runMigrations(db)
  return db
}

/** Gives each text a value holds, a block the loader made for it, the id of its place among its row's values: the author's, and the same in a newer copy. */
function nameValues(db: Db): void {
  const values = db
    .prepare(
      `SELECT v.ref_block_id AS made, p.block_id || '.~' || (ROW_NUMBER() OVER (PARTITION BY p.block_id ORDER BY p.rowid, v.position) - 1) AS id
         FROM block_property_values v JOIN block_properties p ON p.id = v.property_id
        WHERE p.block_id LIKE 'remote:%'`,
    )
    .all() as Array<{ made: string | null; id: string }>
  const block = db.prepare("UPDATE blocks SET id = ?, created_at = 0, updated_at = 0 WHERE id = ? AND id NOT LIKE 'remote:%'")
  const value = db.prepare('UPDATE block_property_values SET ref_block_id = ? WHERE ref_block_id = ?')
  for (const { made, id } of values) if (made !== null && block.run(id, made).changes > 0) value.run(id, made)
}

/** The index of the node `reference` names, made from the copy kept of it. */
export function nodeIndex(reference: RemoteReference, copy: NodeCopy): Ctx {
  const headings = new Headings(reference, copy)
  headings.place(reference.id, 3)
  const db = emptyIndex()
  loadWorkspace(db, headings.all(), { graph: false, days: false })
  // A tagged row is filed in the Library as the reader's are; here the Library is nobody's, and a path through it would say otherwise.
  db.prepare("DELETE FROM placements WHERE parent_id = ? AND block_id LIKE 'remote:%'").run(LIBRARY_BLOCK_ID)
  db.prepare(
    `UPDATE placements SET id = block_id || '@' || parent_id, created_at = (SELECT created_at FROM blocks WHERE id = block_id)
      WHERE block_id LIKE 'remote:%'`,
  ).run()
  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON')
    nameValues(db)
  })()
  return { db, requestOrgSync: () => {}, pastVersion: true }
}
