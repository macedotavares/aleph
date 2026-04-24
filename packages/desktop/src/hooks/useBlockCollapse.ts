import { useCallback } from 'react'
import { useCollapseContext } from '../contexts/CollapseContext.js'

// Thin wrapper over CollapseContext bound to a specific key.
// Key conventions:
//   - blockId              — collapses a block's subtree (children + properties)
//   - `${blockId}:props`   — collapses just the Properties section heading
export function useBlockCollapse(key: string): {
  collapsed: boolean
  toggle: () => void
} {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const collapsed = isCollapsed(key)
  const toggle = useCallback(() => toggleCollapsed(key), [toggleCollapsed, key])
  return { collapsed, toggle }
}
