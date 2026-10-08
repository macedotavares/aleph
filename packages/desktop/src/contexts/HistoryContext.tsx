// A node's history in view (H2, docs/plans/history.md).
//
// "History" on a row's menu, or the title's, opens the node's page as it was
// at its newest version: the main view, read-only, under a bar
// (`HistoryBar`). The version's scope is set for every call to the main
// process (`lib/history-scope.ts`), so the outline draws the past page
// through its own rows; links and bullets stay in the past. Older and Newer
// step through the node's versions; Restore writes the page back inside
// itself, one undo step, and returns to today; Close returns to today.
//
// While a version is in view the outline takes no edits: input, the editing
// keys, cut, paste, drops and the row menu are stopped before they reach a
// row, and the main process refuses any write that gets through.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GHOST_PREFIX, type NodeVersion, type OpenedVersion } from '@aleph/shared'
import { useDataVersion } from './DataVersion.js'
import { useNavigationContext } from './NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyScope, setHistoryScope } from '../lib/history-scope.js'
import { markTouched } from '../lib/undo-mark.js'
import { isModKey } from '../lib/keys.js'

export type HistoryMark = 'added' | 'changed' | 'removed'

export interface HistoryState {
  /** The node the history was opened for. */
  node: string
  versions: NodeVersion[]
  /** The version in view, 0 the newest. */
  index: number
  opened: OpenedVersion | null
}

interface HistoryContextValue {
  state: HistoryState | null
  openHistory: (blockId: string) => Promise<void>
  show: (index: number) => Promise<void>
  restore: () => Promise<void>
  close: () => Promise<void>
}

const HistoryContext = createContext<HistoryContextValue>({
  state: null,
  openHistory: async () => {},
  show: async () => {},
  restore: async () => {},
  close: async () => {},
})

/**
 * What every row reads: whether a version is in view, and its marks. A
 * context of its own, which changes only when a version opens or closes, so
 * the rows don't render again for the bar's own state.
 */
interface HistoryMarksValue {
  inView: boolean
  markOf: (parentId: string | null | undefined, blockId: string | undefined) => HistoryMark | null
}

const HistoryMarksContext = createContext<HistoryMarksValue>({ inView: false, markOf: () => null })

export function useHistory(): HistoryContextValue {
  return useContext(HistoryContext)
}

/** The row's mark in the version in view, or null. */
export function useHistoryMark(parentId: string | null | undefined, blockId: string | undefined): HistoryMark | null {
  return useContext(HistoryMarksContext).markOf(parentId, blockId)
}

/** Whether a version is in view, for a row. */
export function useHistoryInView(): boolean {
  return useContext(HistoryMarksContext).inView
}

/** Keys that change the outline, stopped while a version is in view. Typing is stopped at `beforeinput`. */
function editsOutline(e: KeyboardEvent): boolean {
  if (isModKey(e)) {
    const key = e.key.toLowerCase()
    // Copy, select all, find, Back and Forward, Settings, and stepping a trail read.
    if (!e.shiftKey && ['c', 'a', 'f', '[', ']', ','].includes(key)) return false
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return false
    if (!e.shiftKey && !e.altKey && e.key.startsWith('Arrow')) return false
    return true
  }
  return ['Enter', 'Tab', 'Backspace', 'Delete'].includes(e.key) || (e.altKey && e.shiftKey && e.key.startsWith('Arrow'))
}

/** In the outline the version draws: the main view, its bar aside. */
const inMain = (target: EventTarget | null) =>
  target instanceof Element && target.closest('.app-main') !== null && target.closest('.history-bar') === null

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<HistoryState | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const { bump: bumpNow } = useDataVersion()
  const { jumpToBlock: jumpNow, view } = useNavigationContext()
  const viewRef = useRef(view)
  viewRef.current = view
  // Read through refs, so the actions stay the same functions for the session.
  const jumpRef = useRef(jumpNow)
  jumpRef.current = jumpNow
  const bumpRef = useRef(bumpNow)
  bumpRef.current = bumpNow
  const jumpToBlock = useCallback((id: string, via: 'link') => jumpRef.current(id, via), [])
  const bump = useCallback(() => bumpRef.current(), [])

  /** The node in view: what Restore restores and Close returns to. */
  const nodeInView = useCallback((): string | null => {
    const v = viewRef.current
    // A removed row put back as a ghost is the past's alone: the history's node stands in.
    if (v.type === 'block' && !v.blockId.startsWith(GHOST_PREFIX)) return v.blockId
    return stateRef.current?.node ?? null
  }, [])

  const show = useCallback(
    async (index: number) => {
      const s = stateRef.current
      if (s === null) return
      const version = s.versions[index]
      if (version === undefined) return
      const opened = await localDataService.historyOpen(version.commit, s.node)
      if (opened === null) return
      setHistoryScope(opened.scope)
      setState({ ...s, index, opened })
      document.documentElement.dataset['history'] = 'open'
      // Every list reads again, from the version.
      bump()
      if (opened.exists) await jumpToBlock(s.node, 'link').catch(() => {})
    },
    [bump, jumpToBlock],
  )

  const openHistory = useCallback(
    async (blockId: string) => {
      const versions = await localDataService.historyVersions(blockId)
      const next: HistoryState = { node: blockId, versions, index: 0, opened: null }
      stateRef.current = next
      setState(next)
      if (versions.length > 0) await show(0)
    },
    [show],
  )

  /** Back to today, on `blockId`, or the node the history was opened for. */
  const leave = useCallback(
    async (blockId: string | null) => {
      const s = stateRef.current
      setHistoryScope(null)
      delete document.documentElement.dataset['history']
      setState(null)
      stateRef.current = null
      await localDataService.historyClose().catch(() => {})
      bump()
      const target = blockId ?? s?.node ?? null
      if (target === null) return
      await jumpToBlock(target, 'link').catch(async () => {
        // A node the past held and today doesn't: back to the history's own.
        if (s !== null && s.node !== target) await jumpToBlock(s.node, 'link').catch(() => {})
      })
    },
    [bump, jumpToBlock],
  )

  const close = useCallback(() => leave(nodeInView()), [leave, nodeInView])

  const restore = useCallback(async () => {
    const s = stateRef.current
    const blockId = nodeInView()
    if (s?.opened == null || blockId === null) return
    const receipt = await localDataService.restoreVersion(s.opened.scope, blockId)
    await leave(blockId)
    // Undo's wash marks what it changed (design-system D44).
    requestAnimationFrame(() => requestAnimationFrame(() => markTouched({ blocks: receipt.blocks, placements: [] })))
  }, [leave, nodeInView])

  // A workspace switch or a reload leaves no scope behind.
  useEffect(() => () => setHistoryScope(null), [])

  // The outline takes no edits while a version is in view.
  useEffect(() => {
    if (state === null) return
    const stop = (e: Event) => {
      if (!inMain(e.target)) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onKey = (e: KeyboardEvent) => {
      if (inMain(e.target) && editsOutline(e)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const events = ['beforeinput', 'paste', 'cut', 'drop', 'dragstart', 'contextmenu'] as const
    for (const name of events) document.addEventListener(name, stop, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      for (const name of events) document.removeEventListener(name, stop, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [state])

  const marks = useMemo(() => {
    const m = state?.opened?.marks
    return {
      added: new Set(m?.added ?? []),
      changed: new Set(m?.changed ?? []),
      removed: new Set(m?.removed ?? []),
    }
  }, [state?.opened])

  const opened = state?.opened ?? null
  const marksValue = useMemo<HistoryMarksValue>(
    () => ({
      inView: opened !== null,
      markOf: (parentId, blockId) => {
        if (opened === null || blockId === undefined) return null
        const key = `${parentId ?? ''}>${blockId}`
        if (marks.removed.has(key)) return 'removed'
        if (marks.added.has(key)) return 'added'
        if (marks.changed.has(blockId)) return 'changed'
        return null
      },
    }),
    [marks, opened],
  )

  const value = useMemo(
    () => ({ state, openHistory, show, restore, close }),
    [state, openHistory, show, restore, close],
  )
  return (
    <HistoryContext.Provider value={value}>
      <HistoryMarksContext.Provider value={marksValue}>{children}</HistoryMarksContext.Provider>
    </HistoryContext.Provider>
  )
}

/** Whether a version is in view, for code outside React (the row's blur, undo). */
export function historyInView(): boolean {
  return historyScope() !== null
}
