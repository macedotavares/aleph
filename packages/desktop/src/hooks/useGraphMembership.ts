import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { localDataService } from '../services/local-data-service.js'

// Which blocks the graph draws (`GraphMembership`, the graph's own rule):
// "Show in graph" is offered only for those (your word, 2026-10-16: "Don't
// show that option for non-graph rows"). The row's menu reads its block's
// as it opens, and `/` its row's as it opens, its list following; the
// palette and a shortcut can't wait, so a row is also read once the caret
// settles in it (`useGraphMembershipUpkeep`), and they take that. Each read
// asks for those blocks alone: until 2026-10-24 each projected the whole
// graph on the main process, 158 to 248 ms at 100,000 blocks (the
// efficiency ledger's E16).

/** The node standing for each block read so far, null for none. */
const nodeOf = new Map<string, string | null>()
let version = 0
const listeners = new Set<() => void>()

/** Read which node stands for each of `ids`; resolves once read. */
export async function refreshGraphMembership(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  try {
    const m = await localDataService.getGraphMembership(ids)
    for (const [id, node] of Object.entries(m.nodeOf)) nodeOf.set(id, node)
    version += 1
    for (const l of listeners) l()
  } catch {
    // why: unread, the entry stays offered, as it was before.
  }
}

/**
 * The node standing for a block in the graph, as last read: its own, or
 * its tag's for a tag's block; null when the graph draws none; undefined
 * before its first read.
 */
export function graphNodeOf(blockId: string): string | null | undefined {
  return nodeOf.get(blockId)
}

/** What the caret can be in: a row's text, a row that is one pill, a page's title. */
const ROW = '.block-editor-input, [data-pill-widget], .hoist-title'

/** The block of the row holding `el`, the focus by default; null outside a row. */
export function rowBlockOf(el: Element | null = document.activeElement): string | null {
  return el?.closest<HTMLElement>(ROW)?.dataset.blockId ?? null
}

/** After the caret's last move into a row: a read per pause, never per keystroke. */
const SETTLE_MS = 400

/** Calls `read` with a row's block once the caret settles in it, until the answer's call stops it. */
export function watchSettledRow(read: (blockId: string) => void): () => void {
  let timer = 0
  const onFocus = (e: FocusEvent) => {
    const row = e.target instanceof Element ? rowBlockOf(e.target) : null
    if (row === null) return
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      read(row)
    }, SETTLE_MS)
  }
  document.addEventListener('focusin', onFocus)
  return () => {
    document.removeEventListener('focusin', onFocus)
    window.clearTimeout(timer)
  }
}

/** Read the membership again once the caret settles in a row. Mounted once, by the app. */
export function useGraphMembershipUpkeep(): void {
  useEffect(() => watchSettledRow((row) => void refreshGraphMembership([row])), [])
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
