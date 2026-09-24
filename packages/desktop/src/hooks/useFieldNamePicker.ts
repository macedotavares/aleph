// The property picker on a row in a tag's `Fields`.
//
// docs/plans/fields-property-picker.md. A decoration of the row primitive:
// `OutlineItem` turns it on for any row whose parent is a Fields container,
// so it appears wherever such a row renders, with no surface opting in.
// The state and keys are the value cell's saved-value suggestions
// (`PropertyValueOutlineItem`), lifted into a hook so the primitive gains a
// few lines and not a second copy.
//
// Decisions P1–P4 (2026-09-24):
//   P1  Enter claims nothing until the user has moved into the list with an
//       arrow key. Before that it commits the typed name, as it always has.
//   P2  A pick opens a new empty row below — the caller's `onPick` does it.
//   P3  The list shows on an empty row, ranked by use on the tag's blocks.
//   P4  Definitions the tag already binds are shown greyed and skipped.

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FieldCandidate, FieldCandidates } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { parseSoleLink } from '../lib/render-links.js'
import type { RowContext } from '../lib/row-gestures.js'
import { localDataService } from '../services/local-data-service.js'

/** A selectable entry: a definition to bind, or the Create entry (`null`). */
export type FieldPick = FieldCandidate | null

export interface FieldNamePicker {
  onFocus: () => void
  onBlur: () => void
  /** The editor's live text, after each input. */
  onInput: (text: string) => void
  /**
   * Close the list until the next keystroke. Escape does this whichever
   * popup it closed: the # popup giving way must not reveal this one.
   */
  dismiss: () => void
  /** True when the key was the picker's. Runs after the @ and # popups. */
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>, row: RowContext) => boolean
  /** Whether the list is showing for this row state. */
  isOpen: (row: RowContext) => boolean
  query: string
  candidates: FieldCandidate[]
  showCreate: boolean
  /** Index into `selectable`, or -1 while the user has not moved into the list. */
  selectedIndex: number
  selectable: FieldPick[]
  pick: (entry: FieldPick) => void
}

const EMPTY: FieldCandidates = { candidates: [], exactMatch: false }

export function useFieldNamePicker({
  enabled,
  tag,
  initialText,
  onPick,
}: {
  enabled: boolean
  tag: string | null
  initialText: string
  /** Bind `defId`, or create by the typed name when null. */
  onPick: (defId: string | null) => void
}): FieldNamePicker {
  const [focused, setFocused] = useState(false)
  const [query, setQuery] = useState(initialText)
  const [dismissed, setDismissed] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const [data, setData] = useState<FieldCandidates>(EMPTY)
  const { version } = useDataVersion()

  const active = enabled && focused && tag !== null && parseSoleLink(query) === null
  useEffect(() => {
    if (!active) {
      setData(EMPTY)
      return
    }
    let cancelled = false
    localDataService
      .searchFieldCandidates(tag!, query)
      .then((result) => { if (!cancelled) setData(result) })
      .catch(() => { if (!cancelled) setData(EMPTY) })
    return () => { cancelled = true }
  }, [active, tag, query, version])

  const showCreate = query.trim() !== '' && !data.exactMatch
  const selectable = useMemo<FieldPick[]>(
    () => [...data.candidates.filter(c => !c.bound), ...(showCreate ? [null] : [])],
    [data, showCreate],
  )
  // Navigation resets when the user TYPES, so Enter goes back to meaning
  // "commit what I typed" (P1). Resetting when results arrive instead lost
  // an arrow press made while the query was still in flight. A result set
  // that shrinks keeps the index in range.
  useEffect(() => {
    setSelectedIndex(i => (i >= selectable.length ? selectable.length - 1 : i))
  }, [selectable])

  const isOpen = useCallback(
    (row: RowContext) =>
      active && !dismissed && !row.mentionActive && !row.tagActive &&
      (data.candidates.length > 0 || showCreate),
    [active, dismissed, data, showCreate],
  )

  const pick = useCallback((entry: FieldPick) => {
    onPick(entry === null ? null : entry.definition.id)
  }, [onPick])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>, row: RowContext): boolean => {
      if (!isOpen(row) || selectable.length === 0) return false
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(i => (i < 0 ? 0 : Math.min(i + 1, selectable.length - 1)))
        return true
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(i => (i < 0 ? selectable.length - 1 : Math.max(i - 1, 0)))
        return true
      }
      if (e.key === 'Enter' && selectedIndex >= 0 && !e.shiftKey) {
        const entry = selectable[selectedIndex]
        if (entry !== undefined) {
          e.preventDefault()
          pick(entry)
          return true
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setDismissed(true)
        return true
      }
      return false
    },
    [isOpen, selectable, selectedIndex, pick],
  )

  return {
    onFocus: useCallback(() => { setFocused(true); setDismissed(false) }, []),
    onBlur: useCallback(() => { setFocused(false) }, []),
    onInput: useCallback((text: string) => {
      setQuery(text)
      setDismissed(false)
      setSelectedIndex(-1)
    }, []),
    dismiss: useCallback(() => { setDismissed(true) }, []),
    onKeyDown,
    isOpen,
    query,
    candidates: data.candidates,
    showCreate,
    selectedIndex,
    selectable,
    pick,
  }
}
