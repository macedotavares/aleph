import { createContext, useCallback, useContext, useRef } from 'react'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from './DataVersion.js'

export type HistoryEntry =
  | { type: 'content'; blockId: string; before: string; after: string }
  // undo = trash, redo = restore (placement is preserved in the trash table)
  | { type: 'create'; blockId: string }
  // undo = restore, redo = trash
  | { type: 'trash'; blockId: string }
  | {
      type: 'move'
      placementId: string
      oldParentId: string | null
      oldPos: string
      newParentId: string | null
      newPos: string
    }

interface HistoryContextValue {
  push: (entries: HistoryEntry[]) => void
  undo: () => Promise<void>
  redo: () => Promise<void>
}

const HistoryContext = createContext<HistoryContextValue>({
  push: () => {},
  undo: async () => {},
  redo: async () => {},
})

export function useHistoryContext() {
  return useContext(HistoryContext)
}

// Update the DOM of an editor div directly (for instant feedback during undo/redo).
function setBlockDomContent(blockId: string, content: string): void {
  const el = document.querySelector<HTMLDivElement>(`[data-block-id="${blockId}"]`)
  if (el) {
    el.textContent = content
    // Reset autosave timer with the new content.
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.focus()
  }
}

export function HistoryProvider({ children }: { children: React.ReactNode }) {
  const { bump } = useDataVersion()
  const past = useRef<HistoryEntry[][]>([])
  const future = useRef<HistoryEntry[][]>([])

  const push = useCallback((entries: HistoryEntry[]) => {
    if (entries.length === 0) return
    past.current.push(entries)
    future.current = []
  }, [])

  const undo = useCallback(async () => {
    const batch = past.current.pop()
    if (!batch) return
    future.current.push(batch)
    // Apply entries in reverse order.
    for (const entry of [...batch].reverse()) {
      if (entry.type === 'content') {
        await localDataService.updateBlock(entry.blockId, entry.before, null)
        setBlockDomContent(entry.blockId, entry.before)
      } else if (entry.type === 'create') {
        await localDataService.trashBlock(entry.blockId)
      } else if (entry.type === 'trash') {
        await localDataService.restoreBlock(entry.blockId)
      } else if (entry.type === 'move') {
        await localDataService.movePlacement(entry.placementId, entry.oldParentId, entry.oldPos)
      }
    }
    bump()
  }, [bump])

  const redo = useCallback(async () => {
    const batch = future.current.pop()
    if (!batch) return
    past.current.push(batch)
    for (const entry of batch) {
      if (entry.type === 'content') {
        await localDataService.updateBlock(entry.blockId, entry.after, null)
        setBlockDomContent(entry.blockId, entry.after)
      } else if (entry.type === 'create') {
        await localDataService.restoreBlock(entry.blockId)
      } else if (entry.type === 'trash') {
        await localDataService.trashBlock(entry.blockId)
      } else if (entry.type === 'move') {
        await localDataService.movePlacement(entry.placementId, entry.newParentId, entry.newPos)
      }
    }
    bump()
  }, [bump])

  return (
    <HistoryContext.Provider value={{ push, undo, redo }}>
      {children}
    </HistoryContext.Provider>
  )
}
