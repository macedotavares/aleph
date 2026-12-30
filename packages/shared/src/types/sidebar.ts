// The sidebar's settings (TASKS.md, Sidebar, your answers of 2026-10-18):
// Settings › Sidebar sets how many nodes Recent lists, and shows or hides
// the sections under the main ones, Pinned and Recent for now (others will
// join). Their order is kept here, set by dragging on the sidebar later
// (TASKS.md, Sidebar, 2026-10-19). They are the workspace's, kept in its
// settings (docs/plans/v2-self-contained-workspace.md).

/**
 * The sidebar's width until it is dragged, and the narrowest the main column
 * gets, by the window's edge or the sidebar's (#2230).
 */
export const SIDEBAR_DEFAULT_WIDTH = 220

/** The narrowest the side pane is. */
export const SIDE_PANE_MIN_WIDTH = 320

export type SidebarSectionId = 'pinned' | 'recent'

export interface SidebarSettings {
  /** How many nodes Recent lists. */
  recentCount: number
  /** The sections, in their order, each shown or not. */
  sections: Array<{ id: SidebarSectionId; shown: boolean }>
}

export const DEFAULT_SIDEBAR_SETTINGS: SidebarSettings = {
  recentCount: 5,
  sections: [
    { id: 'pinned', shown: true },
    { id: 'recent', shown: true },
  ],
}

/** The counts Settings › Sidebar offers for Recent: four, a segmented control's. */
export const RECENT_COUNTS: readonly number[] = [3, 5, 10, 15]

/** Settings as stored, read safely: what isn't understood falls back to the defaults. */
export function readSidebarSettings(raw: unknown): SidebarSettings {
  const out: SidebarSettings = { recentCount: DEFAULT_SIDEBAR_SETTINGS.recentCount, sections: DEFAULT_SIDEBAR_SETTINGS.sections.map((s) => ({ ...s })) }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out
  const r = raw as Record<string, unknown>
  if (typeof r['recentCount'] === 'number' && Number.isInteger(r['recentCount']) && r['recentCount'] >= 1 && r['recentCount'] <= 50) {
    out.recentCount = r['recentCount']
  }
  if (Array.isArray(r['sections'])) out.sections = readSections(r['sections'] as unknown[])
  return out
}

/** The stored sections that are understood, each once; one the list leaves out keeps its place at the end, shown. */
function readSections(stored: readonly unknown[]): SidebarSettings['sections'] {
  const seen = new Set<SidebarSectionId>()
  const sections: SidebarSettings['sections'] = []
  for (const s of stored) {
    if (s === null || typeof s !== 'object') continue
    const { id, shown } = s as Record<string, unknown>
    if ((id !== 'pinned' && id !== 'recent') || seen.has(id) || typeof shown !== 'boolean') continue
    seen.add(id)
    sections.push({ id, shown })
  }
  for (const s of DEFAULT_SIDEBAR_SETTINGS.sections) if (!seen.has(s.id)) sections.push({ ...s })
  return sections
}
