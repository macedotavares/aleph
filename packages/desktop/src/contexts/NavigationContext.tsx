import { createContext, useCallback, useContext, useState } from 'react'

export type Section = 'calendar' | 'library' | 'tags' | 'properties'

export type AppView =
  | { type: 'section'; section: Section }
  | { type: 'tag'; tag: string }

interface NavigationContextValue {
  view: AppView
  activeSection: Section
  navigateToSection: (section: Section) => void
  navigateToTag: (tag: string) => void
  navigateBack: () => void
  canGoBack: boolean
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<AppView[]>([])
  const [view, setView] = useState<AppView>({ type: 'section', section: 'calendar' })

  const activeSection: Section = view.type === 'section' ? view.section : 'tags'

  const navigateToSection = useCallback((section: Section) => {
    setStack([])
    setView({ type: 'section', section })
  }, [])

  const navigateToTag = useCallback((tag: string) => {
    setStack(s => [...s, view])
    setView({ type: 'tag', tag })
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
