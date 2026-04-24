import { useState, useCallback } from 'react'
import type { ReferenceEntry, AncestorEntry } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { useBlockReferences } from '../hooks/useBlockReferences.js'
import { useChildren } from '../hooks/useChildren.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { contentToPlainText, renderLinksHTML } from '../lib/render-links.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { localDataService } from '../services/local-data-service.js'
import { BlockBullet } from './BlockBullet.js'

const ROOT_LABELS: Record<string, string> = {
  [DAYS_BLOCK_ID]: 'Calendar',
  [LIBRARY_BLOCK_ID]: 'Library',
  [PROPERTIES_BLOCK_ID]: 'Properties',
}

// ---------------------------------------------------------------------------
// ReferencesSection — master container
// ---------------------------------------------------------------------------

interface ReferencesSectionProps {
  blockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

export function ReferencesSection({ blockId, onHoist, onNavigateAbsolute }: ReferencesSectionProps) {
  const {
    references,
    unlinkedMentions,
    loading,
    unlinkedExpanded,
    setUnlinkedExpanded,
    propertyPages,
    loadMoreMentions,
    loadMoreClones,
    loadMoreProperty,
    loadMoreUnlinked,
  } = useBlockReferences(blockId)

  if (loading || !references) return null

  const hasMentions = references.mentionedInTotal > 0
  const hasClones = references.clonedInTotal > 0
  const hasProperties = references.appearsAsProperty.some((g) => g.total > 0)
  const showUnlinked = !unlinkedMentions || unlinkedMentions.total > 0

  if (!hasMentions && !hasClones && !hasProperties && !showUnlinked) return null

  return (
    <div className="references-section">
      <div className="references-heading">References</div>

      {hasMentions && (
        <ReferenceSubsection
          title="Mentioned in"
          entries={references.mentionedIn}
          total={references.mentionedInTotal}
          defaultExpanded
          onLoadMore={loadMoreMentions}
          onNavigateAbsolute={onNavigateAbsolute}
        />
      )}

      {hasClones && (
        <ReferenceSubsection
          title="Cloned in"
          entries={references.clonedIn}
          total={references.clonedInTotal}
          defaultExpanded
          onLoadMore={loadMoreClones}
          onNavigateAbsolute={onNavigateAbsolute}
        />
      )}

      {references.appearsAsProperty.map((group) => {
        const page = propertyPages.get(group.propertyId)
        if (!page || page.total === 0) return null
        return (
          <ReferenceSubsection
            key={group.propertyId}
            title={`Appears as ${group.propertyName}`}
            entries={page.entries}
            total={page.total}
            defaultExpanded
            onLoadMore={() => loadMoreProperty(group.propertyId)}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        )
      })}

      {showUnlinked && (
        <ReferenceSubsection
          title="Unlinked mentions"
          entries={unlinkedMentions?.entries ?? []}
          total={unlinkedMentions?.total ?? -1}
          defaultExpanded={false}
          onLoadMore={loadMoreUnlinked}
          onNavigateAbsolute={onNavigateAbsolute}
          onToggle={(expanded) => {
            if (expanded) setUnlinkedExpanded(true)
          }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// ReferenceSubsection — collapsible group
// ---------------------------------------------------------------------------

interface ReferenceSubsectionProps {
  title: string
  entries: ReferenceEntry[]
  total: number
  defaultExpanded: boolean
  onLoadMore: () => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  onToggle?: (expanded: boolean) => void
}

function ReferenceSubsection({
  title,
  entries,
  total,
  defaultExpanded,
  onLoadMore,
  onNavigateAbsolute,
  onToggle,
}: ReferenceSubsectionProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)

  const handleToggle = useCallback(() => {
    const next = !expanded
    setExpanded(next)
    onToggle?.(next)
  }, [expanded, onToggle])

  const countLabel = total >= 0 ? total : ''
  const showLoadMore = expanded && total > 0 && entries.length < total

  return (
    <div className="references-subsection">
      <button className="references-subsection-header" onClick={handleToggle}>
        <span className="references-subsection-toggle">
          {expanded ? '▾' : '▸'}
        </span>
        <span className="references-subsection-title">{title}</span>
        {countLabel !== '' && (
          <span className="references-subsection-count">({countLabel})</span>
        )}
      </button>

      {expanded && entries.map((entry) => (
        <ReferenceEntryItem
          key={`${entry.block.id}-${entry.placement.id}`}
          entry={entry}
          onNavigateAbsolute={onNavigateAbsolute}
        />
      ))}

      {showLoadMore && (
        <button className="references-load-more" onClick={onLoadMore}>
          Show more…
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// ReferenceEntryItem — breadcrumb + block with BlockBullet
// ---------------------------------------------------------------------------

interface ReferenceEntryItemProps {
  entry: ReferenceEntry
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

function ReferenceEntryItem({ entry, onNavigateAbsolute }: ReferenceEntryItemProps) {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const blockId = entry.block.id
  const collapsed = isCollapsed(blockId)
  const { items: children } = useChildren(blockId)
  const { properties } = useBlockProperties(blockId)
  const hasChildren = children.length > 0
  const hasProperties = properties.some(
    (p) => p.source === 'tag' || p.values.length > 0,
  )
  const hasHiddenContent = hasChildren || hasProperties

  const handleHoist = useCallback(() => {
    const ancestorIds = entry.ancestors.map((a) => a.blockId)
    onNavigateAbsolute(blockId, ancestorIds)
  }, [blockId, entry.ancestors, onNavigateAbsolute])

  const handleBreadcrumbClick = useCallback(
    (index: number) => {
      const target = entry.ancestors[index]
      if (!target) return
      const path = entry.ancestors.slice(0, index).map((a) => a.blockId)
      onNavigateAbsolute(target.blockId, path)
    },
    [entry.ancestors, onNavigateAbsolute],
  )

  const handleLinkMouseDown = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()
      const fullPath = await localDataService.getBlockAncestors(linkId)
      onNavigateAbsolute(linkId, fullPath)
    },
    [onNavigateAbsolute],
  )

  const contentHtml = renderLinksHTML(entry.block.content)

  return (
    <div className="references-entry">
      {entry.ancestors.length > 0 && (
        <nav className="references-entry-breadcrumb">
          {entry.ancestors.map((ancestor, i) => {
            const label = ROOT_LABELS[ancestor.blockId]
              ?? contentToPlainText(ancestor.content || '…')
            const truncated = label.length > 30 ? label.slice(0, 30) + '…' : label
            return (
              <span key={ancestor.blockId} className="breadcrumb-segment">
                <button
                  className="references-entry-breadcrumb-crumb"
                  onClick={() => handleBreadcrumbClick(i)}
                  title={label}
                >
                  {truncated}
                </button>
                <span className="references-entry-breadcrumb-sep">›</span>
              </span>
            )
          })}
        </nav>
      )}

      <div className="outline-item">
        <div className="outline-item-row">
          <div className="outline-item-actions" />
          <BlockBullet
            hasHiddenContent={hasHiddenContent}
            collapsed={collapsed}
            isClone={entry.placementCount > 1}
            onToggleCollapse={() => toggleCollapsed(blockId)}
            onHoist={handleHoist}
          />
          <div
            className="block-editor-input"
            dangerouslySetInnerHTML={{ __html: contentHtml }}
            onMouseDown={handleLinkMouseDown}
          />
        </div>

        {hasChildren && !collapsed && (
          <div className="outline-item-children">
            {children.map((child) => (
              <ReferenceChildBlock
                key={child.block.id}
                blockId={child.block.id}
                content={child.block.content}
                placementCount={child.placementCount}
                onNavigateAbsolute={onNavigateAbsolute}
                ancestors={[...entry.ancestors, { blockId, content: entry.block.content }]}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ReferenceChildBlock — recursive child rendering with BlockBullet
// ---------------------------------------------------------------------------

interface ReferenceChildBlockProps {
  blockId: string
  content: string
  placementCount: number
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  ancestors: AncestorEntry[]
}

function ReferenceChildBlock({
  blockId,
  content,
  placementCount,
  onNavigateAbsolute,
  ancestors,
}: ReferenceChildBlockProps) {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const collapsed = isCollapsed(blockId)
  const { items: children } = useChildren(blockId)
  const hasChildren = children.length > 0

  const handleHoist = useCallback(() => {
    const path = ancestors.map((a) => a.blockId)
    onNavigateAbsolute(blockId, path)
  }, [blockId, ancestors, onNavigateAbsolute])

  const handleLinkMouseDown = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()
      const fullPath = await localDataService.getBlockAncestors(linkId)
      onNavigateAbsolute(linkId, fullPath)
    },
    [onNavigateAbsolute],
  )

  const contentHtml = renderLinksHTML(content)

  return (
    <div className="outline-item">
      <div className="outline-item-row">
        <div className="outline-item-actions" />
        <BlockBullet
          hasHiddenContent={hasChildren}
          collapsed={collapsed}
          isClone={placementCount > 1}
          onToggleCollapse={() => toggleCollapsed(blockId)}
          onHoist={handleHoist}
        />
        <div
          className="block-editor-input"
          dangerouslySetInnerHTML={{ __html: contentHtml }}
          onMouseDown={handleLinkMouseDown}
        />
      </div>

      {hasChildren && !collapsed && (
        <div className="outline-item-children">
          {children.map((child) => (
            <ReferenceChildBlock
              key={child.block.id}
              blockId={child.block.id}
              content={child.block.content}
              placementCount={child.placementCount}
              onNavigateAbsolute={onNavigateAbsolute}
              ancestors={[...ancestors, { blockId, content }]}
            />
          ))}
        </div>
      )}
    </div>
  )
}
