import { useState, useCallback } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { useBlockReferences } from '../hooks/useBlockReferences.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'

// ---------------------------------------------------------------------------
// ReferencesSection — master container
// ---------------------------------------------------------------------------

interface ReferencesSectionProps {
  blockId: string
  // Parent of the current placement of `blockId` in the hoist context.
  // Used to exclude that placement from the "Cloned in" list — the
  // hoisted view already shows it.
  currentParentId: string | null
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

export function ReferencesSection({ blockId, currentParentId, onHoist, onNavigateAbsolute }: ReferencesSectionProps) {
  const {
    references,
    unlinkedMentions,
    loading,
    propertyPages,
    loadMoreMentions,
    loadMoreClones,
    loadMoreProperty,
    loadMoreUnlinked,
  } = useBlockReferences(blockId, currentParentId)
  const { navigateToTag } = useNavigationContext()

  if (loading || !references) return null

  const hasMentions = references.mentionedInTotal > 0
  const hasClones = references.clonedInTotal > 0
  const hasProperties = references.appearsAsProperty.some((g) => g.total > 0)
  const hasUsedByTags = references.usedByTags.length > 0
  // Drive visibility off the loaded entries — see useBlockReferences for
  // why we no longer trust `total` in isolation.
  const showUnlinked = (unlinkedMentions?.entries.length ?? 0) > 0

  if (!hasMentions && !hasClones && !hasProperties && !hasUsedByTags && !showUnlinked) return null

  // Give the references panel its own collapse state — blocks listed here
  // default collapsed, user toggles don't leak into the main outliner's state.
  return (
    <CollapseProvider storageKey={null} defaultCollapsedForBlocks>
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

        {hasUsedByTags && (
          <div className="references-subsection">
            <div className="references-subsection-header references-subsection-static">
              <span className="references-subsection-title">Used by tags</span>
              <span className="references-subsection-count">({references.usedByTags.length})</span>
            </div>
            <div className="references-tag-pills">
              {references.usedByTags.map((tag) => (
                <button
                  key={tag}
                  className="block-tag-name"
                  onClick={() => navigateToTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}

        {showUnlinked && unlinkedMentions && (
          <ReferenceSubsection
            title="Unlinked mentions"
            entries={unlinkedMentions.entries}
            total={unlinkedMentions.total}
            defaultExpanded={false}
            onLoadMore={loadMoreUnlinked}
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        )}
      </div>
    </CollapseProvider>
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

      {expanded && entries.map((entry, index) => (
        <ListedBlockEntry
          key={`${entry.block.id}-${entry.placement.id}`}
          entry={entry}
          siblings={entries}
          selfIndex={index}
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
