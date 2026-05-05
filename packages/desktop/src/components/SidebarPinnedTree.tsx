import { useCallback } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { BlockBullet } from './BlockBullet.js'
import { CollapseProvider, useCollapseContext } from '../contexts/CollapseContext.js'
import { useChildren } from '../hooks/useChildren.js'
import { usePinnedBlocks } from '../hooks/usePinnedBlocks.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'

const SIDEBAR_COLLAPSE_KEY = 'aleph:sidebar-pinned-expanded'

function collapseKey(blockId: string) {
  return `sidebar-pinned:${blockId}`
}

function PinnedChildren({ parentId, depth }: { parentId: string; depth: number }) {
  const { items } = useChildren(parentId)
  if (items.length === 0) return null
  return (
    <>
      {items.map((child) => (
        <PinnedNode key={child.placement.id} block={child} depth={depth} />
      ))}
    </>
  )
}

function PinnedNode({ block, depth }: { block: BlockWithPlacement; depth: number }) {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const { navigateToBlock } = useNavigationContext()
  const key = collapseKey(block.block.id)
  const collapsed = isCollapsed(key)

  const navigate = useCallback(async () => {
    try {
      const crumbs = await localDataService.getBlockBreadcrumbs(block.block.id)
      navigateToBlock(block.block.id, crumbs.ancestors, crumbs.propertyContext)
    } catch {
      // Trashed/missing — silently no-op.
    }
  }, [block.block.id, navigateToBlock])

  return (
    <>
      <div
        className="sidebar-pinned-node"
        style={{ paddingLeft: `${8 + depth * 14}px` }}
      >
        <BlockBullet
          hasHiddenContent
          collapsed={collapsed}
          isClone={false}
          onToggleCollapse={() => toggleCollapsed(key)}
          onHoist={() => { void navigate() }}
        />
        <button
          className="sidebar-pinned-title"
          onClick={() => { void navigate() }}
          title={contentToPlainText(block.block.content)}
        >
          {contentToPlainText(block.block.content) || '(untitled)'}
        </button>
      </div>
      {!collapsed && <PinnedChildren parentId={block.block.id} depth={depth + 1} />}
    </>
  )
}

export function SidebarPinnedSection() {
  const { items, loading } = usePinnedBlocks()

  if (loading || items.length === 0) return null

  return (
    <CollapseProvider storageKey={SIDEBAR_COLLAPSE_KEY} defaultCollapsed>
      <div className="sidebar-pinned-section">
        <div className="sidebar-pinned-section-title">Pinned</div>
        {items.map((item) => (
          <PinnedNode key={item.placement.id} block={item} depth={0} />
        ))}
      </div>
    </CollapseProvider>
  )
}
