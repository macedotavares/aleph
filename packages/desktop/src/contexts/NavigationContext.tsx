import { createContext, useCallback, useContext, useState } from 'react'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'

export type Section = 'calendar' | 'library' | 'tags' | 'properties'

export type AppView =
  | { type: 'section'; section: Section }
  | { type: 'tag'; tag: string }
  | { type: 'block'; rootId: string; blockId: string; hoistStack: string[] }

interface NavigationContextValue {
  view: AppView
  activeSection: Section
  navigateToSection: (section: Section) => void
  navigateToTag: (tag: string) => void
  navigateToBlock: (blockId: string, fullPath: string[]) => void
  navigateBack: () => void
  canGoBack: boolean
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

// Maps a section-anchor block id (first element of a full ancestor path)
// to the Section it belongs to, for sidebar highlighting.
function sectionForRoot(rootId: string): Section {
  if (rootId === DAYS_BLOCK_ID) return 'calendar'
  if (rootId === PROPERTIES_BLOCK_ID) return 'properties'
  if (rootId === LIBRARY_BLOCK_ID) return 'library'
  return 'library'
}

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<AppView[]>([])
  const [view, setView] = useState<AppView>({ type: 'section', section: 'calendar' })

  const activeSection: Section =
    view.type === 'section' ? view.section
    : view.type === 'block' ? sectionForRoot(view.rootId)
    : 'tags'

  const navigateToSection = useCallback((section: Section) => {
    setStack([])
    setView({ type: 'section', section })
  }, [])

  const navigateToTag = useCallback((tag: string) => {
    setStack(s => [...s, view])
    setView({ type: 'tag', tag })
  }, [view])

  const navigateToBlock = useCallback((blockId: string, fullPath: string[]) => {
    if (fullPath.length === 0) return
    const rootId = fullPath[0]!
    setStack(s => [...s, view])
    setView({ type: 'block', rootId, blockId, hoistStack: fullPath })
  }, [view])

  const navigateBack = useCallback(() => {
    setStack(s => {
      const prev = s[s.length - 1]
      if (!prev) return s
      setView(prev)
      return s.slice(0, -1)
    })
  }, [])

  return (
    <NavigationContext.Provider value={{
      view,
      activeSection,
      navigateToSection,
      navigateToTag,
      navigateToBlock,
      navigateBack,
      canGoBack: stack.length > 0,
    }}>
      {children}
    </NavigationContext.Provider>
  )
}

export function useNavigationContext() {
  const ctx = useContext(NavigationContext)
  if (!ctx) throw new Error('useNavigationContext must be used within NavigationProvider')
  return ctx
}
