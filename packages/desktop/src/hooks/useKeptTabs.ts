import { useCallback, useState } from 'react'
import type { AppView } from '../contexts/NavigationContext.js'
import { IN_SECOND_WINDOW, keepTabs, readKeptTabs, type KeptTabs } from '../lib/kept-tabs.js'

/**
 * The window's tabs kept for the next launch (backlog #141): the tabs the
 * last launch left, read once as the window opens, and the keeper the
 * navigation tells of each change. `keepAs` is the workspace the side pane
 * keeps its tabs for. A second window keeps nothing (`lib/kept-tabs.ts`).
 */
export function useKeptTabs(workspace: string | null): {
  keepAs: string | null
  initialTabs: KeptTabs | null
  onTabsChange: (views: AppView[], active: number) => void
} {
  const keepAs = IN_SECOND_WINDOW ? null : workspace
  const [initialTabs] = useState(() => (keepAs === null ? null : readKeptTabs(keepAs)))
  const onTabsChange = useCallback(
    (views: AppView[], active: number) => {
      if (keepAs !== null) keepTabs(keepAs, { views, active })
    },
    [keepAs],
  )
  return { keepAs, initialTabs, onTabsChange }
}
