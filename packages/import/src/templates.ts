// A tag's Template and the nodes an import tags. Aleph copies a Template's
// rows onto every node with the tag, at the tagging and again at every load,
// so an imported node says which of its rows are those copies and which it
// goes without: otherwise a load would add to nodes the person never gave them.

import type { ImportedDay, ImportedPlace, ImportedRow, ImportedTag, ImportedWorkspace, ImportTarget, ImportTemplateRow } from '@aleph/shared'

type Child = ImportedRow | ImportedPlace

export const isPlace = (child: Child): child is ImportedPlace => 'place' in child

/** What a row is to a Template: a copy is of its source's kind. */
const kindOf = (row: ImportedRow): ImportTemplateRow['copy'] => (row.code !== null ? null : row.query === null ? 'plain' : 'search')

function templateRows(children: readonly Child[]): ImportTemplateRow[] {
  return children.map((c) =>
    isPlace(c) ? { id: c.place, text: c.label, copy: null, children: [] } : { id: c.id, text: c.text, copy: kindOf(c), children: templateRows(c.children) },
  )
}

interface TagTemplate {
  extends: readonly string[]
  rows: ImportTemplateRow[]
}

class TemplateMatcher {
  private readonly templates = new Map<string, TagTemplate>()

  constructor(tags: readonly ImportedTag[], target: ImportTarget) {
    for (const [name, tag] of target.tags) this.templates.set(name, { extends: tag.extends, rows: tag.template })
    for (const tag of tags) this.templates.set(tag.name, { extends: tag.extends, rows: templateRows(tag.template) })
  }

  /** Settles `node`, then every row under it. */
  settle(node: Pick<ImportedDay, 'tags' | 'children' | 'fields' | 'declined'>): void {
    for (const name of this.lineage(node.tags)) this.match(node.children, this.templates.get(name)?.rows ?? [], name, node.declined)
    for (const field of node.fields) this.settleRows(field.values)
    this.settleRows(node.children)
  }

  settleRows(children: ReadonlyArray<Child | string>): void {
    for (const child of children) if (typeof child !== 'string' && !isPlace(child)) this.settle(child)
  }

  /** The tags, and every one they extend. */
  private lineage(tags: readonly string[]): Set<string> {
    const all = new Set(tags)
    for (const name of all) for (const parent of this.templates.get(name)?.extends ?? []) all.add(parent)
    return all
  }

  /** Marks the row that is each Template row's copy, by its text; the others are declined, and what is under them with them. */
  private match(children: readonly Child[], rows: readonly ImportTemplateRow[], tag: string, declined: ImportedPlace[]): void {
    for (const row of rows) {
      // A row with no text seeds nothing, unless it is a search.
      if (row.copy === 'plain' && row.text === '') continue
      const copy =
        row.copy === null
          ? undefined
          : children.find((c): c is ImportedRow => !isPlace(c) && c.template === null && kindOf(c) === row.copy && c.text === row.text)
      if (copy === undefined) {
        declined.push({ place: row.id, label: row.text })
        continue
      }
      copy.template = { tag, source: row.id }
      this.match(copy.children, row.children, tag, declined)
    }
  }
}

/** Settles every tagged node of `ws` against its tags' Templates, the workspace's own included. */
export function settleTemplates(ws: ImportedWorkspace, target: ImportTarget): void {
  const matcher = new TemplateMatcher(ws.tags, target)
  matcher.settleRows([...ws.rows, ...ws.library])
  for (const tag of ws.tags) matcher.settleRows(tag.template)
  for (const field of ws.fields) matcher.settleRows(field.options)
  matcher.settleRows(ws.options.map((o) => o.option))
  for (const day of ws.days.values()) matcher.settle(day)
}
