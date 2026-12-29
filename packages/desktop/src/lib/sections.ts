import { DAYS_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { Features } from '@aleph/shared'
import type { Section } from '../contexts/NavigationContext.js'
import { identityAvailable } from '../services/identity-service.js'

// The main sections: what each is called, and where it is opened from (the
// icons are `SectionIcon`'s). The sidebar keeps the three a day is spent in
// at its top, and folds the rest at its bottom, so a new workspace starts
// with less to take in (TASKS.md, Sidebar, 2026-09-26 and 2026-10-09).
// Network is there where identity is on (docs/plans/network.md, rule 21).

export const SECTION_LABELS: Record<Section, string> = {
  calendar: 'Calendar',
  home: 'Notebook',
  library: 'Library',
  tags: 'Tags',
  properties: 'Properties',
  graph: 'Graph',
  map: 'Map',
  network: 'Network',
  trash: 'Trash',
}

/** The Map fourth, after the Graph (docs/plans/map-section.md), and Network last. */
export const SIDEBAR_SECTIONS: Section[] = ['calendar', 'home', 'graph', 'map', 'network']

/**
 * The section each of Cmd+1 to Cmd+9 opens: the sidebar's five, then the
 * folded four (your order, 2026-11-18, and Network's place in it, 2026-12-29).
 * Where Network is off, the folded four start at Cmd+5.
 */
export const DIGIT_SECTIONS: Section[] = ['calendar', 'home', 'graph', 'map', 'network', 'library', 'tags', 'properties', 'trash']

/**
 * Folded at the sidebar's bottom, behind its disclosure button (TV1,
 * docs/plans/trash-view.md): the Library, Tags, Properties and the Trash
 * (Tags and Properties each a section of its own since 2026-10-14).
 * Settings sits across from their disclosure (2026-11-09).
 */
export const FOLDED_SECTIONS: Section[] = ['library', 'tags', 'properties', 'trash']

/** Whether this computer has `section` on: the Graph and the Map can be off (Settings › Features), and Network is off where identity is. */
export function sectionOn(section: Section, features: Features): boolean {
  if (section === 'network') return identityAvailable()
  return section === 'graph' ? features.graph : section === 'map' ? features.map : true
}

/**
 * `list` without the sections this computer has off: nothing leads to one,
 * and the Cmd+digit keys close up over the rest (your answer, 2026-11-18).
 */
export function shownSections(list: readonly Section[], features: Features): Section[] {
  return list.filter((s) => sectionOn(s, features))
}

/** The section a Go to action opens (`go.map`), or null for another action. */
export function goSection(actionId: string): Section | null {
  const id = actionId.startsWith('go.') ? actionId.slice(3) : ''
  return (DIGIT_SECTIONS as readonly string[]).includes(id) ? (id as Section) : null
}

/**
 * Whether an action belongs to a section this computer has off: its Go to,
 * and a row's Show in graph.
 */
export function actionOff(actionId: string, features: Features): boolean {
  if (actionId === 'row.show-in-graph') return !features.graph
  const section = goSection(actionId)
  return section !== null && !sectionOn(section, features)
}

/** A section's Cmd+digit, by its place among the sections shown; none for one off. */
export function sectionKeys(section: Section, features: Features): string | undefined {
  const at = shownSections(DIGIT_SECTIONS, features).indexOf(section)
  return at < 0 ? undefined : `Mod+${at + 1}`
}

const ANCHOR_SECTIONS: Readonly<Record<string, Section>> = {
  [HOME_BLOCK_ID]: 'home',
  [DAYS_BLOCK_ID]: 'calendar',
  [LIBRARY_BLOCK_ID]: 'library',
  [TAGS_BLOCK_ID]: 'tags',
  [PROPERTIES_BLOCK_ID]: 'properties',
  [SHARED_BLOCK_ID]: 'network',
}

/**
 * The section an anchor opens, whose icon starts a breadcrumb trail in place
 * of its name (ST1, docs/plans/sticky-trail.md); null for any other block.
 */
export function anchorSection(blockId: string): Section | null {
  return ANCHOR_SECTIONS[blockId] ?? null
}
