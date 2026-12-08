import { createContext, useContext } from 'react'

// The tools of the side pane (TQ5, docs/plans/trail-queries.md; design system
// D106, revised by D135): a tool takes a tab in the side pane, Connect… the
// first (side-pane-tabs, docs/plans/side-pane-tabs.md). The tab's frame is
// the helper pane (`HelperPane`, `.helper-pane`). What it shows is the
// tool's, never a place in the history: no Back or Forward. One tab per tool;
// opening one again replaces its question.

/** A tool the pane holds. */
export interface HelperTool {
  kind: 'connect'
  from: string
}

/** A tool's name, on its tab and on the lone bar. */
export const TOOL_NAMES: Record<HelperTool['kind'], string> = { connect: 'Connect' }

/**
 * True inside a tool's tab: Shift means the other pane in the side pane
 * (your answer, 2026-11-18), so a Shift+press asks for nothing there and
 * opens in the main view as a press does.
 */
export const InHelperPane = createContext(false)

export function useInHelperPane(): boolean {
  return useContext(InHelperPane)
}
