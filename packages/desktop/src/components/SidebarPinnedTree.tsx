import { useCallback, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { BlockBullet } from './BlockBullet.js'
import { ContextMenu } from './ContextMenu.js'
import { CollapseProvider, useCollapseContext } from '../contexts/CollapseContext.js'
import { useChildren } from '../hooks/useChildren.js'
import { usePinnedBlocks, PINNED_BUMP_TOPIC } from '../hooks/usePinnedBlocks.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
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
        <PinnedNode key={child.placement.id} block={child} depth={depth} isRoot={false} />
      ))}
    </>
  )
}

function PinnedNode({ block, depth, isRoot }: { block: BlockWithPlacement; depth: number; isRoot: boolean }) {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const { navigateToBlock } = useNavigationContext()
  const { bump } = useDataVersion()
  const key = collapseKey(block.block.id)
  const collapsed = isCollapsed(key)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)

  const navigate = useCallback(async () => {
    try {
      const crumbs = await localDataService.getBlockBreadcrumbs(block.block.id)
      navigateToBlock(block.block.id, crumbs.ancestors, crumbs.propertyContext)
    } catch {
      // Trashed/missing — silently no-op.
    }
  }, [block.block.id, navigateToBlock])

  // Unpin is only meaningful at the top level of the sidebar tree —
  // descendant rows are rendered through their parent's pin and don't
  // have their own placement under Favorites to remove.
  const handleContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    if (!isRoot) return
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
  }, [isRoot])

  const closeMenu = useCallback(() => setMenuPos(null), [])

  const handleUnpin = useCallback(async () => {
    await localDataService.unpinBlock(block.block.id)
    bump([PINNED_BUMP_TOPIC])
    closeMenu()
  }, [block.block.id, bump, closeMenu])

  return (
    <>
      <div
        className="sidebar-pinned-node"
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onContextMenu={handleContextMenu}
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
      {menuPos && (
        <ContextMenu x={menuPos.x} y={menuPos.y} onClose={closeMenu} className="block-context-menu">
          <button
            className="block-context-menu-item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { void handleUnpin() }}
          >
            <span className="block-context-menu-label">Unpin from sidebar</span>
          </button>
        </ContextMenu>
      )}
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
          <PinnedNode key={item.placement.id} block={item} depth={0} isRoot />
        ))}
      </div>
    </CollapseProvider>
  )
}
