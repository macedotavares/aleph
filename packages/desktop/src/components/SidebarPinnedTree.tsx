import { useCallback, useEffect, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { TAGS_BLOCK_ID, type BlockWithPlacement } from '@aleph/shared'
import { BlockBullet } from './BlockBullet.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { bulletGlyphFor } from '../lib/bullet-glyph.js'
import { usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { ContextMenu } from './ContextMenu.js'
import { CollapseProvider, useCollapseContext, useCollapsed } from '../contexts/CollapseContext.js'
import { useChildren } from '../hooks/useChildren.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { usePinnedBlocks, useShowPinned } from '../hooks/usePinnedBlocks.js'
import { useRecentNodes } from '../hooks/useRecentNodes.js'
import { SidebarSection } from './SidebarSection.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useSidePane } from '../contexts/SidePaneContext.js'
import { useOpenElsewhere, type OpenKeys } from '../hooks/useOpenElsewhere.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { blockTimesTitle } from '../lib/block-times.js'
import type { AncestorEntry } from '@aleph/shared'

const SIDEBAR_COLLAPSE_KEY = 'aleph:sidebar-pinned-expanded'

function collapseKey(blockId: string) {
  return `sidebar-pinned:${blockId}`
}

// A node in the sidebar's lists: Pinned, and Recent (TASKS.md, Sidebar,
// 2026-10-18), whose rows open their node by the way they were reached.
function PinnedNode({ block, depth, isRoot, via = 'pin' }: { block: BlockWithPlacement; depth: number; isRoot: boolean; via?: 'pin' | 'recent' }) {
  const { toggleCollapsed } = useCollapseContext()
  const { jumpToBlock, openInNewTab } = useNavigationContext()
  const openElsewhere = useOpenElsewhere()
  const sidePane = useSidePane()
  const { bump } = useDataVersion()
  const key = collapseKey(block.block.id)
  const collapsed = useCollapsed(key)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)

  // Children resolution: regular blocks pull from useChildren; search
  // nodes pull live results, a collapsed one too, so its chevron follows
  // the write that gives it a first result. Both hooks are called
  // unconditionally so hook order stays stable across re-renders (the
  // irrelevant call returns []). The counted result drives `hasHiddenContent` on the
  // bullet — without this the chevron appears for every pinned block,
  // even childless ones, and clicking it cycles glyphs without
  // revealing anything.
  const isSearch = block.block.kind === 'search'
  const { items: storedChildren } = useChildren(block.block.id)
  const { query: searchQuery } = useSearchQuery(isSearch ? block.block.id : '')
  const { items: searchChildren } = useSearchResults(block.block.id, isSearch ? searchQuery : null)
  const childItems = isSearch ? searchChildren : storedChildren
  const hasChildren = childItems.length > 0

  // The same shape the block's outline row draws. A clone is a block with
  // more than one rendering anywhere in the workspace (other placements OR
  // property-value references). Pinned-tree rows are read-only, so we don't
  // ship the full pill chrome here, but the user still needs to see at a
  // glance that a pinned item is a clone.
  const definitionTypes = usePropertyDefinitionTypes()
  const glyph = bulletGlyphFor({
    isSearch,
    isTag: block.placement.parentId === TAGS_BLOCK_ID,
    fieldType: definitionTypes?.get(block.block.id) ?? null,
    isClone: block.placementCount + (block.propValueRefCount ?? 0) > 1,
  })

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

  // Fetch ancestor entries (id + content) so formatBlockLabel can detect
  // calendar day blocks via their Calendar > year > month chain. The
  // backend now returns content alongside IDs (`ancestorEntries` on
  // BlockBreadcrumbs), so this is a single round-trip per pinned row.
  const [ancestors, setAncestors] = useState<AncestorEntry[]>([])
  useEffect(() => {
    let cancelled = false
    localDataService.getBlockBreadcrumbs(block.block.id).then((c) => {
      if (cancelled) return
      setAncestors(c.ancestorEntries)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [block.block.id, blockVersion])
  const label = formatBlockLabel(content, ancestors)

  // A pin opens its node as a jump: where it lives, with no path, so
  // Pinned is never a breadcrumb (docs/plans/library-out-of-paths.md, §1).
  const navigate = useCallback(() => {
    void jumpToBlock(block.block.id, via)
  }, [block.block.id, jumpToBlock, via])

  // With Cmd in a new tab, with Shift in the side pane, as a bullet or a
  // link opens (your Inbox, 2026-10-28): a click on the name, a double
  // click on the bullet.
  const openKeyed = useCallback(
    (keys: OpenKeys) => openElsewhere(block.block.id, keys),
    [openElsewhere, block.block.id],
  )

  // Every entry opens elsewhere from its menu too. Unpin is only meaningful
  // at the top level of Pinned: descendant rows are rendered through their
  // parent's pin and don't have their own placement under Favorites to
  // remove.
  const canUnpin = isRoot && via === 'pin'
  const handleContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
  }, [])

  const closeMenu = useCallback(() => setMenuPos(null), [])

  const handleUnpin = useCallback(async () => {
    await localDataService.unpinBlock(block.block.id)
    bump()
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
          title={blockTimesTitle(block.block.createdAt, block.block.updatedAt)}
          hasHiddenContent={hasChildren}
          collapsed={collapsed}
          glyph={glyph}
          onToggleCollapse={() => toggleCollapsed(key)}
          onHoist={() => { void navigate() }}
          onOpenElsewhere={openKeyed}
        />
        <button
          className="sidebar-pinned-title"
          onClick={(e) => {
            if (openKeyed(e)) return
            void navigate()
          }}
          title={label}
        >
          {label || '(untitled)'}
        </button>
      </div>
      {/* Its rows open and close on the disclosure's tween, as a row's
          children do in the outline (motion rule 2; your Inbox, 2026-11-15). */}
      <CollapsibleBody open={!collapsed && hasChildren} className="sidebar-pinned-children">
        {childItems.map((child) => (
          <PinnedNode
            key={child.placement.id}
            block={child}
            depth={depth + 1}
            isRoot={false}
            via={via}
          />
        ))}
      </CollapsibleBody>
      {menuPos && (
        <ContextMenu x={menuPos.x} y={menuPos.y} onClose={closeMenu} className="block-context-menu">
          <button
            className="block-context-menu-item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              closeMenu()
              void openInNewTab(block.block.id)
            }}
          >
            <span className="block-context-menu-label">Open in new tab</span>
          </button>
          {sidePane.available && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                closeMenu()
                void sidePane.openToSide(block.block.id)
              }}
            >
              <span className="block-context-menu-label">Open to the side</span>
            </button>
          )}
          {canUnpin && (
            <button
              className="block-context-menu-item"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { void handleUnpin() }}
            >
              <span className="block-context-menu-label">Unpin from sidebar</span>
            </button>
          )}
        </ContextMenu>
      )}
    </>
  )
}

export function SidebarPinnedSection() {
  const { items, loading } = usePinnedBlocks()
  useShowPinned(items, loading)

  if (loading || items.length === 0) return null

  return (
    <CollapseProvider storageKey={SIDEBAR_COLLAPSE_KEY} defaultCollapsed>
      <SidebarSection id="pinned" title="Pinned">
        {items.map((item) => (
          <PinnedNode key={item.placement.id} block={item} depth={0} isRoot />
        ))}
      </SidebarSection>
    </CollapseProvider>
  )
}

const RECENT_COLLAPSE_KEY = 'aleph:sidebar-recent-expanded'

/**
 * The sidebar's Recent (TASKS.md, Sidebar, your answers of 2026-10-18): the
 * last nodes opened, the page in view included, the latest first, drawn as
 * Pinned's rows are, and folding as Pinned does. Hidden while empty.
 */
export function SidebarRecentSection({ count }: { count: number }) {
  const items = useRecentNodes(count)
  if (items.length === 0) return null
  return (
    <CollapseProvider storageKey={RECENT_COLLAPSE_KEY} defaultCollapsed>
      <SidebarSection id="recent" title="Recent">
        {items.map((item) => (
          <PinnedNode key={item.block.id} block={item} depth={0} isRoot via="recent" />
        ))}
      </SidebarSection>
    </CollapseProvider>
  )
}
