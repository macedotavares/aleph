import { createContext, useCallback, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useRememberedState } from '../hooks/useRememberedState.js'

// Inline references panel: same content as the prior popover-rendered
// ReferencesSection, but expanded directly under the host row (the way
// link portals and the properties table already do). Keyed by the host
// row's *placement id*, so a clone block can have one inline panel
// open at one rendering and closed at another.
//
// Kept for the session per outline (`rememberAs`, the outline's own key):
// a page whose shell mounts again, a tab switched back to or a section come
// back to, shows its panels as it was left (2026-10-18). The badge button is
// the only affordance for opening/closing.
interface ReferencesContextValue {
  // True when the row's references panel is currently expanded.
  isOpen(placementId: string): boolean

  // Toggle the panel under `placementId`. The badge button calls this.
  toggle(placementId: string): void

  // Force close — currently unused by the row affordance, but exposed so
  // navigation handlers (or the panel's own children, if they ever
  // navigate away) can dismiss it without inventing a new pathway.
  close(placementId: string): void
}

const ReferencesContext = createContext<ReferencesContextValue | null>(null)

export function ReferencesProvider({ children, rememberAs = null }: { children: ReactNode; rememberAs?: string | null }) {
  const [open, setOpen] = useRememberedState<ReadonlySet<string>>(rememberAs === null ? null : `references:${rememberAs}`, () => new Set())

  const isOpen = useCallback(
    (placementId: string) => open.has(placementId),
    [open],
  )

  const toggle = useCallback((placementId: string) => {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(placementId)) {
        next.delete(placementId)
      } else {
        next.add(placementId)
      }
      return next
    })
  }, [setOpen])

  const close = useCallback((placementId: string) => {
    setOpen((prev) => {
      if (!prev.has(placementId)) return prev
      const next = new Set(prev)
      next.delete(placementId)
      return next
    })
  }, [setOpen])

  const value = useMemo<ReferencesContextValue>(
    () => ({ isOpen, toggle, close }),
    [isOpen, toggle, close],
  )

  return <ReferencesContext.Provider value={value}>{children}</ReferencesContext.Provider>
}

export function useReferencesContext(): ReferencesContextValue {
  const ctx = useContext(ReferencesContext)
  if (!ctx) {
    return {
      isOpen: () => false,
      toggle: () => {},
      close: () => {},
    }
  }
  return ctx
}
