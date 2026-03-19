import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'

const STORAGE_KEY = 'aleph:collapsed-blocks'

function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return new Set(JSON.parse(raw) as string[])
  } catch { /* ignore corrupt data */ }
  return new Set()
}

function saveCollapsed(set: Set<string>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]))
}

interface CollapseContextValue {
  isCollapsed: (key: string) => boolean
  toggleCollapsed: (key: string) => void
}

const CollapseContext = createContext<CollapseContextValue | null>(null)

export function CollapseProvider({ children }: { children: ReactNode }) {
  // Use a ref for the Set (fast lookups) and a counter state to trigger re-renders.
  const setRef = useRef(loadCollapsed())
  const [, setTick] = useState(0)

  const isCollapsed = useCallback((key: string) => setRef.current.has(key), [])

  const toggleCollapsed = useCallback((key: string) => {
    const s = setRef.current
    if (s.has(key)) s.delete(key)
    else s.add(key)
    saveCollapsed(s)
    setTick(t => t + 1)
  }, [])

  return (
    <CollapseContext.Provider value={{ isCollapsed, toggleCollapsed }}>
      {children}
    </CollapseContext.Provider>
  )
}

export function useCollapseContext() {
  const ctx = useContext(CollapseContext)
  if (!ctx) throw new Error('useCollapseContext must be used within CollapseProvider')
  return ctx
}
