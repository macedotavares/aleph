import { DAYS_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, SCHEMA_BLOCK_ID } from '@aleph/shared'
import type { Section } from '../contexts/NavigationContext.js'

// The main sections: what each is called, and where it is opened from (the
// icons are `SectionIcon`'s). The sidebar keeps the three a day is spent in
// at its top, and folds the rest at its bottom, so a new workspace starts
// with less to take in (TASKS.md, Sidebar, 2026-09-26 and 2026-10-09).

export const SECTION_LABELS: Record<Section, string> = {
  home: 'Home',
  calendar: 'Calendar',
  library: 'Library',
  schema: 'Schema',
  graph: 'Graph',
  trash: 'Trash',
}

export const SIDEBAR_SECTIONS: Section[] = ['home', 'calendar', 'graph']

/**
 * Folded at the sidebar's bottom, behind its disclosure button (TV1,
 * docs/plans/trash-view.md): the Library, Schema and the Trash. The profile
 * menu holds Settings alone.
 */
export const FOLDED_SECTIONS: Section[] = ['library', 'schema', 'trash']

const ANCHOR_SECTIONS: Readonly<Record<string, Section>> = {
  [HOME_BLOCK_ID]: 'home',
  [DAYS_BLOCK_ID]: 'calendar',
  [LIBRARY_BLOCK_ID]: 'library',
  [SCHEMA_BLOCK_ID]: 'schema',
}

/**
 * The section an anchor opens, whose icon starts a breadcrumb trail in place
 * of its name (ST1, docs/plans/sticky-trail.md); null for any other block.
 */
export function anchorSection(blockId: string): Section | null {
  return ANCHOR_SECTIONS[blockId] ?? null
}
