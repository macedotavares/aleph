import { useCallback } from 'react'
import { useCollapseContext, useCollapsed } from '../contexts/CollapseContext.js'

// Thin wrapper over CollapseContext bound to a specific key.
// Key conventions:
//   - blockId              — collapses a block's subtree (children + properties)
//   - `${blockId}:props`   — collapses just the Properties section heading
export function useBlockCollapse(key: string): {
  collapsed: boolean
  toggle: () => void
} {
  const { toggleCollapsed } = useCollapseContext()
  // Read by key: another row opening renders this one not at all (EA6).
  const collapsed = useCollapsed(key)
  const toggle = useCallback(() => {
    toggleCollapsed(key)
  }, [toggleCollapsed, key])
  return { collapsed, toggle }
}
