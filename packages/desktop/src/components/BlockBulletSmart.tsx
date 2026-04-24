import { BlockBullet } from './BlockBullet.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'

interface BlockBulletSmartProps {
  blockId: string
  ancestorIds: string[]
  hasHiddenContent: boolean
  isClone: boolean
  onHoist: (blockId: string, ancestorIds: string[]) => void
  tinted?: boolean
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
}: BlockBulletSmartProps) {
  const { collapsed, toggle } = useBlockCollapse(blockId)
  return (
    <BlockBullet
      hasHiddenContent={hasHiddenContent}
      collapsed={collapsed}
      isClone={isClone}
      onToggleCollapse={toggle}
      onHoist={() => onHoist(blockId, ancestorIds)}
      tinted={tinted}
    />
  )
}
