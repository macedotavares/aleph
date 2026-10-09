import type { Section } from '../contexts/NavigationContext.js'

// The main sections: what each is called, and where it is opened from (the
// icons are `SectionIcon`'s). The sidebar keeps the three a day is spent in;
// the Library and Schema open from the profile menu, so a new workspace
// starts with less to take in (TASKS.md, Sidebar, 2026-09-26).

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
