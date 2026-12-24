import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { numberText, type ListNumbers } from '../lib/row-number.js'

// A row's number (docs/plans/numbered-rows.md), handed to it from the list
// that draws it: `NumberedRow` around each row, read by the row's own
// `RowNumber` and by the lists under it, which carry on from it. A context,
// so a number that changes draws the number again, never the row's editor.
// It names its row, so a row drawn under another one outside its list (a
// portal, a reference) shows none.

export interface RowNumber {
  /** The row's placement. */
  placementId: string
  text: string
  /** The characters its column holds: the widest number of its list. */
  width: number
}

const RowNumberContext = createContext<RowNumber | null>(null)

/** The number of the row at `placementId`, or null. */
export function useRowNumber(placementId: string | null | undefined): RowNumber | null {
  const number = useContext(RowNumberContext)
  return number?.placementId === placementId ? number : null
}

/** One row of a list, with its number when the list, or the row above it, numbers it. */
export function NumberedRow({ list, placementId, children }: { list: ListNumbers | null; placementId: string; children: ReactNode }) {
  const above = useRowNumber(list?.under)
  const under = list?.rule.inherit === true ? (above?.text ?? null) : null
  const place = list !== null && (under !== null || list.rule.own) ? list.places().get(placementId) : undefined
  const text = place === undefined ? null : numberText(under, place)
  const width = list === null ? 0 : (under === null ? 0 : under.length + 1) + list.digits
  const value = useMemo(() => (text === null ? null : { placementId, text, width }), [placementId, text, width])
  return <RowNumberContext.Provider value={value}>{children}</RowNumberContext.Provider>
}
