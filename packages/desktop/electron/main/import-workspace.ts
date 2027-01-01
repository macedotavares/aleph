// What another app holds, written into a workspace's files
// (docs/plans/tana-import.md): read against the tags and properties the
// workspace has, put into its org text, loaded and saved as Aleph loads and
// saves, and checked before a byte is written. It works on the files' texts,
// so a script and the app run the same import.

import { importTana, writeImport, type TanaImportOptions, type TanaSource } from '@aleph/import'
import { joinFolder, parseSolePlacementHeading, splitText } from '@aleph/org'
import {
  OPTIONS_KIND,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  type ImportedPlace,
  type ImportedRow,
  type ImportedWorkspace,
  type ImportTarget,
  type ImportTemplateRow,
} from '@aleph/shared'
import { statement } from './db/statements.js'
import { renderFolder } from './org-sync/sync.js'
import { render, same, withIndex, type Files } from './outside-write.js'
import type { Ctx } from './services/context.js'
import { getPropertyDefinitions } from './services/property-definitions.js'
import { nameBasedId } from './services/tag-fields.js'
import { effectiveFieldIds, parentsOf } from './services/tag-lineage.js'

/** The namespace of the ids an import makes from the other app's. */
const IMPORT_NAMESPACE = Buffer.from('7c1f0a52e4d94b1f9a36c2d85b7e40f3', 'hex')

export interface ImportResult {
  files: Files
  imported: ImportedWorkspace
  /** The nodes it writes, days aside. */
  nodes: number
}

export type TanaIntoOptions = Pick<TanaImportOptions, 'asHome' | 'full' | 'media'>

/** The files of a workspace with nothing in it yet. */
export function emptyWorkspace(zone: string): Files {
  return withIndex({ org: new Map(), trash: '', zone }, (ctx) => render(ctx.db))
}

/** `before` with Tana's export in it. Throws, with nothing changed, when it can't come in whole. */
export function importTanaInto(before: Files, sources: readonly TanaSource[], options: TanaIntoOptions): ImportResult {
  const { canonical, target, ids } = withIndex(before, (ctx) => ({
    canonical: same(render(ctx.db), before),
    target: readTarget(ctx),
    ids: new Set(statement(ctx.db, 'SELECT id FROM blocks', { pluck: true }).all() as string[]),
  }))
  if (!canonical) throw new Error('The workspace’s files aren’t as Aleph writes them. Open it in Aleph once, let it save, and import again.')
  const imported = importTana(sources, {
    idOf: (key) => nameBasedId(IMPORT_NAMESPACE, key),
    zone: before.zone,
    target,
    ...options,
  })
  const { made, links, placed } = nodesOf(imported)
  const known = made.filter((id) => ids.has(id))
  if (known.length > 0) throw new Error(`This export was imported before: ${String(known.length)} of its nodes are in the workspace already.`)
  // A place of a node nothing holds would load as an empty node.
  const all = new Set([...made, ...links, ...ids])
  const loose = placed.filter((p) => !all.has(p.place))
  if (loose.length > 0)
    throw new Error(`The import has places of ${String(loose.length)} nodes it doesn’t hold (${loose[0]?.label ?? ''}). Nothing was written.`)
  const text = writeImport(joinFolder(before.org).text, imported, { zone: before.zone, fieldNames: new Map(target.fields.map((f) => [f.id, f.name])) })
  const files = withIndex({ ...before, org: splitText(text, before.zone) }, (ctx) => render(ctx.db))
  checkWhole(before, files, made)
  return { files, imported, nodes: made.length }
}

/** Refuses a result a save would change, or that lost a node, imported or not. */
function checkWhole(before: Files, files: Files, made: readonly string[]): void {
  const written = (of: Files): { ids: Set<string>; stable: boolean } =>
    withIndex(of, ({ db }) => ({ ids: renderFolder(db).written, stable: same(render(db), of) }))
  const after = written(files)
  const lost = [...made, ...written(before).ids].filter((id) => !after.ids.has(id))
  if (lost.length > 0) throw new Error(`The import would lose ${String(lost.length)} nodes (${lost.slice(0, 3).join(', ')}). Nothing was written.`)
  if (!after.stable) throw new Error('A save after the import would change its files. Nothing was written.')
}

/** A row that is one link and nothing else, which a load may turn into a place of the node it links. */
function isLoneLink(row: ImportedRow): boolean {
  const bare = row.note === '' && row.task === null && row.query === null && row.tags.length + row.fields.length + row.children.length === 0
  return bare && parseSolePlacementHeading(row.text) !== null
}

/** Every node an import makes (its rows at any depth, its tags and its properties), its rows that are one link, and every place it gives a node. */
function nodesOf(ws: ImportedWorkspace): { made: string[]; links: string[]; placed: ImportedPlace[] } {
  const made = [...ws.tags, ...ws.fields].map((n) => n.id)
  const links: string[] = []
  const placed: ImportedPlace[] = []
  const walk = (children: ReadonlyArray<ImportedRow | ImportedPlace | string>): void => {
    for (const child of children) {
      if (typeof child === 'string') continue
      if ('place' in child) {
        placed.push(child)
        continue
      }
      if (isLoneLink(child)) links.push(child.id)
      else made.push(child.id)
      for (const field of child.fields) walk(field.values)
      walk(child.children)
    }
  }
  walk([...ws.rows, ...ws.library, ...ws.options.map((o) => o.option)])
  for (const tag of ws.tags) walk(tag.template)
  for (const field of ws.fields) walk(field.options)
  for (const day of ws.days.values()) walk([...day.children, ...day.fields.flatMap((f) => f.values)])
  return { made, links, placed }
}

/** The tags and properties of the workspace, as an import joins them. */
function readTarget(ctx: Ctx): ImportTarget {
  const { db } = ctx
  const under = statement(
    db,
    `SELECT b.id AS id, b.content AS text, b.kind AS kind FROM placements p JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position`,
  )
  const childrenOf = (id: string): Array<{ id: string; text: string; kind: string | null }> =>
    under.all(id) as Array<{ id: string; text: string; kind: string | null }>
  const inContainer = (id: string, kind: string): Array<{ id: string; text: string; kind: string | null }> =>
    childrenOf(id).flatMap((c) => (c.kind === kind ? childrenOf(c.id) : []))
  const template = (rows: ReturnType<typeof childrenOf>): ImportTemplateRow[] =>
    rows.map(({ id, text, kind }) => ({ id, text, copy: kind === null ? 'plain' : kind === 'search' ? 'search' : null, children: template(childrenOf(id)) }))
  return {
    tags: new Map(
      childrenOf(TAGS_BLOCK_ID).map(({ id, text }) => [
        text,
        { id, extends: parentsOf(db, id), fieldIds: effectiveFieldIds(db, text), template: template(inContainer(id, TEMPLATE_KIND)) },
      ]),
    ),
    fields: getPropertyDefinitions(ctx).map((d) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      mode: d.valuesMode,
      multi: d.multi,
      options: inContainer(d.id, OPTIONS_KIND),
    })),
  }
}
