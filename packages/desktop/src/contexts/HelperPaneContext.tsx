import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

// The helper pane (TQ5, docs/plans/trail-queries.md; design system D106): a
// pane on the window's right that holds a tool, Connect… the first. It
// takes the side pane's place, over a page open there, which waits under it
// and shows again when the tool closes (your answer, 2026-10-20). What it
// shows is the tool's, never a place in the history: no Back, Forward or
// tab. One tool at a time; opening one closes the one before.

/** A tool the pane holds. */
export type HelperTool = { kind: 'connect'; from: string }

interface HelperPaneValue {
  /** False where there is no pane to open: quick capture's window. */
  available: boolean
  /** The open tool, and a key that changes with each open. */
  open: { key: number; tool: HelperTool } | null
  show: (tool: HelperTool) => void
  close: () => void
}

const NONE: HelperPaneValue = { available: false, open: null, show: () => {}, close: () => {} }

const HelperPaneContext = createContext<HelperPaneValue>(NONE)

/** Whether the focus is inside the helper pane. */
export function focusInHelperPane(): boolean {
  return document.activeElement?.closest('.helper-pane') != null
}

export function HelperPaneProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<{ key: number; tool: HelperTool } | null>(null)
  const opens = useRef(0)
  const show = useCallback((tool: HelperTool) => setOpen({ key: ++opens.current, tool }), [])
  const close = useCallback(() => setOpen(null), [])
  const value = useMemo<HelperPaneValue>(() => ({ available: true, open, show, close }), [open, show, close])
  return <HelperPaneContext.Provider value={value}>{children}</HelperPaneContext.Provider>
}

export function useHelperPane(): HelperPaneValue {
  return useContext(HelperPaneContext)
}

/**
 * True inside the helper pane: the side pane is under its tool there, so a
 * Shift+press asks for nothing and opens in the main view as a press does.
 */
export const InHelperPane = createContext(false)

export function useInHelperPane(): boolean {
  return useContext(InHelperPane)
}
