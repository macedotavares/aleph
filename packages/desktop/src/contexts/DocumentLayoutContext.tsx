import { createContext, useContext } from 'react'
import { viewLayout, type Block } from '@aleph/shared'

// The document a row stands in (docs/plans/document-view.md): the node
// whose view lays its rows out as a document, a page's or a row's own. Each
// row under it reads its depth from it and takes the document's dress, a
// decoration of the row (rule §10): no bullet, no indent, a heading when it
// has rows under it, a paragraph when it has none. A search node's results
// each read as a paragraph of their own text (`search`). What a row shows
// besides its rows (its fields, its references, a portal) stands in no
// document: the row provides null there.
export interface DocumentLayout {
  /** The node laid out as a document. */
  rootId: string
  /** The node is a search node: its results are paragraphs, their rows left closed. */
  search: boolean
}

export const DocumentLayoutContext = createContext<DocumentLayout | null>(null)

/** The document the rows here stand in, or null. */
export function useDocumentLayout(): DocumentLayout | null {
  return useContext(DocumentLayoutContext)
}

/**
 * A row's depth in the document it stands in: 1 for the node's own rows,
 * 2 under them, and so on; 0 outside one. `ancestorIds` is the row's path,
 * which ends at its parent.
 */
export function documentDepth(doc: DocumentLayout | null, ancestorIds: readonly string[]): number {
  if (doc === null) return 0
  const at = ancestorIds.lastIndexOf(doc.rootId)
  return at < 0 ? 0 : ancestorIds.length - at
}

/** The classes of a row's dress in a document, on its item: a heading at its depth, or a paragraph; null outside one. */
export function documentRowClasses(depth: number, heading: boolean): string | null {
  if (depth === 0) return null
  // Deeper than six levels, a heading keeps the sixth's look: the body's size, semibold.
  return heading ? `doc-row doc-heading doc-depth-${Math.min(depth, 6)}` : 'doc-row doc-paragraph'
}

const documents = new Map<string, DocumentLayout>()

/**
 * The document a row's own rows stand in: the row's node, when its view lays
 * its rows out as one, else the one the row stands in. One object a node,
 * so the rows under it render again only when it changes.
 */
export function rowDocument(block: Pick<Block, 'id' | 'view'>, isSearch: boolean, inherited: DocumentLayout | null): DocumentLayout | null {
  if (viewLayout(block.view) !== 'document') return inherited
  const key = `${block.id}:${isSearch ? 'search' : 'rows'}`
  let doc = documents.get(key)
  if (doc === undefined) documents.set(key, (doc = { rootId: block.id, search: isSearch }))
  return doc
}
