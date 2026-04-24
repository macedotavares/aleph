import { useState, useCallback } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { useBlockReferences } from '../hooks/useBlockReferences.js'
import { contentToPlainText } from '../lib/render-links.js'
import { BlockRow } from './BlockRow.js'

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
          onHoist={onHoist}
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
          onHoist={onHoist}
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
            onHoist={onHoist}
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
          onHoist={onHoist}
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
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  onToggle?: (expanded: boolean) => void
}

function ReferenceSubsection({
  title,
  entries,
  total,
  defaultExpanded,
  onLoadMore,
  onHoist,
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
          onHoist={onHoist}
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
// ReferenceEntryItem — per-reference breadcrumb + BlockRow in readonly mode
// ---------------------------------------------------------------------------

interface ReferenceEntryItemProps {
  entry: ReferenceEntry
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

function ReferenceEntryItem({ entry, onHoist, onNavigateAbsolute }: ReferenceEntryItemProps) {
  const ancestorIds = entry.ancestors.map((a) => a.blockId)

  const handleBreadcrumbClick = useCallback(
    (index: number) => {
      const target = entry.ancestors[index]
      if (!target) return
      const path = entry.ancestors.slice(0, index).map((a) => a.blockId)
      onNavigateAbsolute(target.blockId, path)
    },
    [entry.ancestors, onNavigateAbsolute],
  )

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

      <BlockRow
        blockId={entry.block.id}
        ancestorIds={ancestorIds}
        placementCount={entry.placementCount}
        mode="readonly"
        showActions
        showTags
        showProperties
        showChildren
        onHoist={onHoist}
        onNavigateAbsolute={onNavigateAbsolute}
      />
    </div>
  )
}
