import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/shared'
import { useHistory } from '../contexts/HistoryContext.js'
import { useInSidePane } from '../contexts/SidePaneContext.js'
import { useProvideActions } from '../lib/action-registry.js'
import { catalogAction } from '../lib/action-catalog.js'

/**
 * The sections whose own page is rows the person writes, and so opens its
 * History from its title as a node's page does (backlog #2134): the Notebook
 * and the Library. The Calendar's own page lists the years, and Tags' and
 * Properties' the schema.
 */
const SECTIONS_WITH_HISTORY: ReadonlySet<string> = new Set([HOME_BLOCK_ID, LIBRARY_BLOCK_ID])

/** Whether a section's own page, titled by its anchor, offers History. */
export function sectionOffersHistory(anchorId: string): boolean {
  return SECTIONS_WITH_HISTORY.has(anchorId)
}

/** Whether the caret is in a row or a title, whose own menu then offers History for its node. */
function caretInText(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && (active.isContentEditable || active.closest('[contenteditable="true"]') !== null)
}

/**
 * The palette's History for the page in the main view, while no row and no
 * title holds the caret (backlog #2134): the page's node, a section's anchor
 * included where its title offers History. With the caret in a row, the
 * row's own menu offers History for that row, under the same id.
 * `pageId` null: the page offers none.
 */
export function usePageHistoryAction(pageId: string | null): void {
  const history = useHistory()
  const inSidePane = useInSidePane()
  useProvideActions('page-history', () => {
    if (pageId === null || inSidePane || history.state !== null || caretInText()) return []
    const entry = catalogAction('row.history')
    if (entry === undefined) return []
    return [{ id: entry.id, name: entry.name, group: entry.group, run: () => void history.openHistory(pageId) }]
  })
}
