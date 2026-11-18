import { DAYS_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import type { Section } from '../contexts/NavigationContext.js'

// The main sections: what each is called, and where it is opened from (the
// icons are `SectionIcon`'s). The sidebar keeps the three a day is spent in
// at its top, and folds the rest at its bottom, so a new workspace starts
// with less to take in (TASKS.md, Sidebar, 2026-09-26 and 2026-10-09).

export const SECTION_LABELS: Record<Section, string> = {
  home: 'Home',
  calendar: 'Calendar',
  library: 'Library',
  tags: 'Tags',
  properties: 'Properties',
  graph: 'Graph',
  map: 'Map',
  trash: 'Trash',
}

/** The Map fourth, after the Graph (docs/plans/map-section.md). */
export const SIDEBAR_SECTIONS: Section[] = ['home', 'calendar', 'graph', 'map']

/**
 * The section each of Cmd+1 to Cmd+7 opens. The Map came after the others
 * had their keys (2026-11-18), so it takes the next one and theirs stay.
 */
export const DIGIT_SECTIONS: Section[] = ['home', 'calendar', 'graph', 'library', 'tags', 'properties', 'map']

/**
 * Folded at the sidebar's bottom, behind its disclosure button (TV1,
 * docs/plans/trash-view.md): the Library, Tags, Properties and the Trash
 * (Tags and Properties each a section of its own since 2026-10-14).
 * Settings sits across from their disclosure (2026-11-09).
 */
export const FOLDED_SECTIONS: Section[] = ['library', 'tags', 'properties', 'trash']

const ANCHOR_SECTIONS: Readonly<Record<string, Section>> = {
  [HOME_BLOCK_ID]: 'home',
  [DAYS_BLOCK_ID]: 'calendar',
  [LIBRARY_BLOCK_ID]: 'library',
  [TAGS_BLOCK_ID]: 'tags',
  [PROPERTIES_BLOCK_ID]: 'properties',
}

/**
 * The section an anchor opens, whose icon starts a breadcrumb trail in place
 * of its name (ST1, docs/plans/sticky-trail.md); null for any other block.
 */
export function anchorSection(blockId: string): Section | null {
  return ANCHOR_SECTIONS[blockId] ?? null
}
