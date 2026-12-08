import { createContext, useContext, useEffect, useLayoutEffect, useMemo, type RefObject } from 'react'
import { useOutlinerContext } from './OutlinerContext.js'
import type { Rank, RowFacts, RowsModel } from '../lib/visible-rows.js'

// How the renderers feed the visible-rows model (`lib/visible-rows.ts`,
// VZ1 stage 2). A row registers itself in `BlockRowShell`; a site that
// renders a sequence of rows registers their keys with `useRowList` or
// `<RowList>`; a focusable that is no row (the title, an add row) registers
// with `useRowStop`. The row each of them sits under comes from
// `RowParentContext`, which the shell provides to its body, so nothing is
// threaded through props.

/** The row this content renders under: its instance in the model, or null at the top. */
export const RowParentContext = createContext<number | null>(null)

/**
 * Rows here are in the order for focus and no rows of the outline for
 * selection or levels: a table's key cells, a clause's node. Inherited by
 * what renders under them.
 */
export const RowScopeContext = createContext<{ hidden: boolean }>({ hidden: false })

const HIDDEN = { hidden: true }

/** Marks the rows inside as hidden (`RowScopeContext`). */
export function HiddenRows({ children }: { children: React.ReactNode }) {
  return <RowScopeContext.Provider value={HIDDEN}>{children}</RowScopeContext.Provider>
}

/** An instance id in the shell's model, for the life of the component. */
export function useRowInstance(): number {
  const { rows } = useOutlinerContext()
  return useMemo(() => rows.newId(), [rows])
}

/**
 * The keys this site renders under the current row, in order, at `rank`
 * among the row's sections (`RANK`). An empty list says nothing is shown.
 * A site that windows its rows gives their `facts` too, so a row the window
 * leaves out is known to a selection (docs/plans/select-all-windowed.md).
 */
export function useRowList(
  rank: Rank,
  keys: readonly string[],
  facts: ReadonlyMap<string, RowFacts> | null = null,
  fill: (() => Promise<void>) | null = null,
): void {
  const { rows } = useOutlinerContext()
  const parent = useContext(RowParentContext)
  const id = useRowInstance()
  const [section, index] = rank
  // Keys hold no newline, so one string tells a change.
  const joined = keys.join('\n')
  useLayoutEffect(() => {
    rows.setList(id, parent, index === undefined ? [section] : [section, index], joined === '' ? [] : joined.split('\n'), facts, fill)
  }, [rows, id, parent, section, index, joined, facts, fill])
  useLayoutEffect(
    () => () => {
      rows.removeList(id)
    },
    [rows, id],
  )
}

/** `useRowList` as an element, for a site that renders its list inside a row's body. */
export function RowList({ rank, keys, fill = null }: { rank: Rank; keys: readonly string[]; fill?: (() => Promise<void>) | null }) {
  useRowList(rank, keys, null, fill)
  return null
}

/**
 * The shell's model on its container element, as `__rows`, for a probe
 * that holds the model's order equal to the DOM's.
 */
export function useRowsHandle(containerRef: RefObject<HTMLElement | null>): void {
  const { rows } = useOutlinerContext()
  useEffect(() => {
    const el = containerRef.current as (HTMLElement & { __rows?: RowsModel }) | null
    if (el !== null) el.__rows = rows
  }, [rows, containerRef])
}

/**
 * A focusable in the order that is no row: the title, an add row. Listed by
 * its key like a row; its element is read when it mounts.
 */
export function useRowStop(key: string | undefined, ref: RefObject<HTMLElement | null>): void {
  const { rows } = useOutlinerContext()
  const parent = useContext(RowParentContext)
  const id = useRowInstance()
  useLayoutEffect(() => {
    if (key === undefined) return
    rows.setEntry(id, parent, key, ref.current, null)
    return () => {
      rows.removeEntry(id)
    }
  }, [rows, id, parent, key, ref])
}
