import { useNodeIcon } from '../contexts/NodeIconsContext.js'

/**
 * A node's icon (docs/plans/page-icons-and-covers.md): the emoji drawn before
 * its name wherever the name shows. A decoration of the name (rule §10),
 * never part of its text, so the caret never enters it and the name sorts
 * and is found without it. Nothing for a node with none.
 */
export function NodeIcon({ id, className }: { id: string | null | undefined; className?: string }) {
  const icon = useNodeIcon(id)
  if (icon === undefined) return null
  return (
    <span className={className === undefined ? 'node-icon' : `node-icon ${className}`} aria-hidden="true">
      {icon}
    </span>
  )
}
