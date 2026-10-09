// A list's view (V1, docs/plans/views.md): how a parent or a search node
// shows the rows under it, sorted, filtered and grouped. Something the user
// configures, so it is kept in the file, on the block, as `:SORT:`,
// `:GROUP:` and `:FILTER:`; the file keeps the rows in your order.

/** What a list sorts by: the row's text, its times, or a field's value. */
export type ViewSortKey = 'text' | 'created' | 'edited' | 'field'

export const VIEW_SORT_KEYS: readonly ViewSortKey[] = ['text', 'created', 'edited', 'field']

export interface ViewSort {
  by: ViewSortKey
  /** The field, when `by` is `field`: its definition's id. */
  propertyId: string | null
  desc: boolean
}

export interface BlockView {
  sort: ViewSort | null
  /** The field the rows are grouped by: its definition's id. */
  groupPropertyId: string | null
  /** Done tasks are left out (the first filter, "Hide completed"). */
  hideDone: boolean
}

/** The default: your order, every row, no groups. */
export const NO_VIEW: BlockView = { sort: null, groupPropertyId: null, hideDone: false }

export function isNoView(view: BlockView | null | undefined): boolean {
  return view == null || (view.sort === null && view.groupPropertyId === null && !view.hideDone)
}

/**
 * The group a row falls in: a value that is a node heads it as that node's
 * row; any other value as a label. `key` is empty for the rows with no
 * value, which come last.
 */
export interface ViewGroup {
  key: string
  label: string
  nodeId: string | null
}

/** Where a row shows in its list's view: its place, and its group. */
export interface ViewPlace {
  rank: number
  group: ViewGroup | null
  /** The list is sorted: a row moved by hand can't show where it went. */
  sorted: boolean
}

// --- the drawer's words ------------------------------------------------------

/**
 * `:SORT:`'s value: `text`, `created` or `edited`, or `field <key>`, then
 * `desc` when it runs high to low. A field is named by its drawer key, as
 * `:HIDDEN:` names one; the caller turns the key into a definition.
 */
export function formatViewSort(sort: ViewSort, fieldKey: string | null): string | null {
  if (sort.by === 'field') {
    if (fieldKey === null) return null
    return `field ${fieldKey}${sort.desc ? ' desc' : ''}`
  }
  return `${sort.by}${sort.desc ? ' desc' : ''}`
}

/** `:SORT:` read back: the key, the field's drawer key, the direction. */
export function parseViewSort(text: string): { by: ViewSortKey; fieldKey: string | null; desc: boolean } | null {
  const words = text.trim().split(/\s+/).filter(w => w !== '')
  const desc = words[words.length - 1]?.toLowerCase() === 'desc'
  if (desc) words.pop()
  else if (words[words.length - 1]?.toLowerCase() === 'asc') words.pop()
  const by = words[0]?.toLowerCase()
  if (by === 'field') return words.length === 2 ? { by: 'field', fieldKey: words[1]!, desc } : null
  if ((by === 'text' || by === 'created' || by === 'edited') && words.length === 1) return { by, fieldKey: null, desc }
  return null
}

/** `:GROUP:`'s value: `field <key>`. */
export function formatViewGroup(fieldKey: string): string {
  return `field ${fieldKey}`
}

export function parseViewGroup(text: string): string | null {
  const words = text.trim().split(/\s+/)
  return words.length === 2 && words[0]!.toLowerCase() === 'field' ? words[1]! : null
}

/** `:FILTER:`'s value. One filter so far. */
export const FILTER_HIDE_DONE = 'hide-done'

export function parseViewFilter(text: string): boolean {
  return text.trim().toLowerCase().split(/\s+/).includes(FILTER_HIDE_DONE)
}
