import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

// Stage 6: inline apply-tag prompt — when a tag is applied to a block
// and the tag has required fields the block hasn't filled, this
// context tracks which blocks currently have their prompt expanded.
// Keyed by block id (not placement id): the missing-required state is
// a property of the block, not of any single rendering. Every clone
// shows the prompt in sync — filling the value from one clone closes
// the prompt at all of them.
//
// State is ephemeral: provider unmount resets every prompt to closed.
// `useTags.addTag` auto-opens the prompt after a successful tag
// application when missing required fields exist; the user can close
// it via Escape or the row's warning indicator.
interface RequiredFieldsContextValue {
  isOpen(blockId: string): boolean
  open(blockId: string): void
  close(blockId: string): void
  toggle(blockId: string): void
}

const RequiredFieldsContext = createContext<RequiredFieldsContextValue | null>(null)

export function RequiredFieldsProvider({ children }: { children: ReactNode }) {
  const [openSet, setOpenSet] = useState<ReadonlySet<string>>(() => new Set())

  const isOpen = useCallback(
    (blockId: string) => openSet.has(blockId),
    [openSet],
  )

  const open = useCallback((blockId: string) => {
    setOpenSet((prev) => {
      if (prev.has(blockId)) return prev
      const next = new Set(prev)
      next.add(blockId)
      return next
    })
  }, [])

  const close = useCallback((blockId: string) => {
    setOpenSet((prev) => {
      if (!prev.has(blockId)) return prev
      const next = new Set(prev)
      next.delete(blockId)
      return next
    })
  }, [])

  const toggle = useCallback((blockId: string) => {
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(blockId)) {
        next.delete(blockId)
      } else {
        next.add(blockId)
      }
      return next
    })
  }, [])

  const value = useMemo<RequiredFieldsContextValue>(
    () => ({ isOpen, open, close, toggle }),
    [isOpen, open, close, toggle],
  )

  return <RequiredFieldsContext.Provider value={value}>{children}</RequiredFieldsContext.Provider>
}

export function useRequiredFieldsContext(): RequiredFieldsContextValue {
  const ctx = useContext(RequiredFieldsContext)
  if (!ctx) {
    return {
      isOpen: () => false,
      open: () => {},
      close: () => {},
      toggle: () => {},
    }
  }
  return ctx
}
