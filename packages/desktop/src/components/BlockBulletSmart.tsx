import { BlockBullet } from './BlockBullet.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'

interface BlockBulletSmartProps {
  blockId: string
  ancestorIds: string[]
  hasHiddenContent: boolean
  isClone: boolean
  onHoist: (blockId: string, ancestorIds: string[]) => void
  tinted?: boolean
  // True when the block was seeded by a tag template — bullet is rendered
  // in a distinct accent color so the user can spot template content at
  // a glance.
  templated?: boolean
  isSearch?: boolean
  // Override the key under which collapse state is stored. Defaults to the
  // bare blockId. Property-value renderings pass a `propvalue:<value-id>`
  // key so their collapse state is scoped to the value field rather than
  // shared with the same block elsewhere in the outline.
  collapseKey?: string | undefined
  // Drop the pointer cursor on hover. Forwarded to BlockBullet.
  passive?: boolean | undefined
}

// BlockBullet wired to the block's own collapse state and a hoist callback
// that takes (blockId, ancestorIds). Callers no longer thread toggle
// handlers manually.
export function BlockBulletSmart({
  blockId,
  ancestorIds,
  hasHiddenContent,
  isClone,
  onHoist,
  tinted,
  templated,
  isSearch,
  collapseKey,
  passive,
}: BlockBulletSmartProps) {
  const { collapsed, toggle } = useBlockCollapse(collapseKey ?? blockId)
  return (
    <BlockBullet
      hasHiddenContent={hasHiddenContent}
      collapsed={collapsed}
      isClone={isClone}
      onToggleCollapse={toggle}
      onHoist={() => onHoist(blockId, ancestorIds)}
      tinted={tinted}
      templated={templated}
      isSearch={isSearch}
      passive={passive}
    />
  )
}
