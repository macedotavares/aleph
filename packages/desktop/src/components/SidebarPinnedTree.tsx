import { useCallback, useEffect, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { BlockBullet } from './BlockBullet.js'
import { ContextMenu } from './ContextMenu.js'
import { CollapseProvider, useCollapseContext } from '../contexts/CollapseContext.js'
import { useChildren } from '../hooks/useChildren.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { usePinnedBlocks, PINNED_BUMP_TOPIC } from '../hooks/usePinnedBlocks.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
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

// Pinned search nodes render their live results in place of stored children
// so the sidebar entry behaves like the hoisted view — no query config UI is
// shown here; expanding just reveals what currently matches.
function PinnedSearchChildren({ blockId, depth }: { blockId: string; depth: number }) {
  const { query } = useSearchQuery(blockId)
  const { items } = useSearchResults(blockId, query)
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

  // Pinned-list rows render with a snapshot of the block's content from
  // `usePinnedBlocks`, which only refetches when a block is pinned/unpinned —
  // not when its content changes elsewhere. Subscribe to this block's content
  // topic so an edit anywhere (outliner, hoist title) refreshes the label.
  const blockVersion = useTopicVersion(`block:${block.block.id}`)
  const [content, setContent] = useState(block.block.content)
  useEffect(() => {
    setContent(block.block.content)
  }, [block.block.content])
  useEffect(() => {
    if (blockVersion === 0) return
    let cancelled = false
    localDataService.getBlock(block.block.id).then((b) => {
      if (cancelled || !b) return
      setContent(b.content)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [blockVersion, block.block.id])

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
          title={contentToPlainText(content)}
        >
          {contentToPlainText(content) || '(untitled)'}
        </button>
      </div>
      {!collapsed && (
        block.block.kind === 'search'
          ? <PinnedSearchChildren blockId={block.block.id} depth={depth + 1} />
          : <PinnedChildren parentId={block.block.id} depth={depth + 1} />
      )}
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
