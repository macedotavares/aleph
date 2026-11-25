// The Library's view, kept in the workspace's settings (EA12c,
// docs/plans/ea12-the-folder-of-org-files.md, The drawer trimmed): the files
// hold the Library's pages in the order they were made, whatever it shows,
// and its view travels with the folder in `.aleph/settings.json`, in the
// drawer's own words (`:SORT: created desc` as `"sort": "created desc"`).

/** A view as a drawer writes its lines; null for a line it doesn't write. */
export interface DrawerViewLines {
  sort: string | null
  group: string | null
  filter: string | null
  /**
   * The `:FILTER_QUERY:` text, the query's JSON, kept as one string so the
   * document between devices keeps it whole.
   */
  where: string | null
  show: string | null
}

export interface LibrarySettings {
  /** Its view; null when you turned it off, which lists the pages oldest first. */
  view: DrawerViewLines | null
}

export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  view: { sort: 'created desc', group: null, filter: null, where: null, show: null },
}

const line = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null)

/** Settings as stored, read safely: what isn't understood is the default. */
export function readLibrarySettings(raw: unknown): LibrarySettings {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_LIBRARY_SETTINGS
  const view = (raw as Record<string, unknown>)['view']
  if (view === null) return { view: null }
  if (view === undefined || typeof view !== 'object' || Array.isArray(view)) return DEFAULT_LIBRARY_SETTINGS
  const v = view as Record<string, unknown>
  const lines: DrawerViewLines = { sort: line(v['sort']), group: line(v['group']), filter: line(v['filter']), where: line(v['where']), show: line(v['show']) }
  return { view: lines.sort === null && lines.group === null && lines.filter === null && lines.where === null && lines.show === null ? null : lines }
}
