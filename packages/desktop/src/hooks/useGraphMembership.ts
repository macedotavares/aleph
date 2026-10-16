import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { localDataService } from '../services/local-data-service.js'

// Which blocks the graph draws (`GraphMembership`, the graph's own rule):
// "Show in graph" is offered only for those (your word, 2026-10-16: "Don't
// show that option for non-graph rows"). The row's menu reads it as it
// opens, and `/` as it opens, its list following; the palette, a shortcut
// and the selection toolbar can't wait, so it is also read once the caret
// settles in a row (`useGraphMembershipUpkeep`), and they take that.

let nodeOf: Record<string, string> | null = null
let version = 0
let latest = 0
const listeners = new Set<() => void>()

/** Read which blocks the graph draws; resolves once read, or once a later read took its place. */
export async function refreshGraphMembership(): Promise<void> {
  const mine = ++latest
  try {
    const m = await localDataService.getGraphMembership()
    if (mine !== latest) return
    nodeOf = m.nodeOf
    version += 1
    for (const l of listeners) l()
  } catch {
    // Unread, the entry stays offered, as it was before.
  }
}

/**
 * The node standing for a block in the graph, as last read: its own, or
 * its tag's for a tag's block; null when the graph draws none; undefined
 * before the first read.
 */
export function graphNodeOf(blockId: string): string | null | undefined {
  return nodeOf === null ? undefined : nodeOf[blockId] ?? null
}

/** After the caret's last move into a row: a read per pause, never per keystroke. */
const SETTLE_MS = 400

/** Read the membership again once the caret settles in a row. Mounted once, by the app. */
export function useGraphMembershipUpkeep(): void {
  useEffect(() => {
    let timer = 0
    const onFocus = (e: FocusEvent) => {
      if (!(e.target instanceof Element) || e.target.closest('.block-editor-input, [data-pill-widget]') === null) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void refreshGraphMembership(), SETTLE_MS)
    }
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('focusin', onFocus)
      window.clearTimeout(timer)
    }
  }, [])
}

const noSubscribe = () => () => {}

/** The reads so far, for a list to follow while `active`, and only then. */
export function useGraphMembershipVersion(active: boolean): number {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  return useSyncExternalStore(active ? subscribe : noSubscribe, () => version)
}
