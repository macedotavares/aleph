import { useState, useCallback } from 'react'
import { motion } from 'motion/react'
import type { ClonedInEntry, ReferenceEntry } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useBlocksByTag } from '../hooks/useBlocksByTag.js'
import { useBlockReferences } from '../hooks/useBlockReferences.js'
import { useDataVersion, useRowTravel } from '../contexts/DataVersion.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'
import { ClonedBlockEntry } from './ClonedBlockEntry.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'
import { formatPropertyName } from '../lib/property-display.js'
import { SPRING } from '../lib/motion.js'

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
  // A tag block lists what carries it. This used to be `TagView`'s "Tagged
  // blocks" panel — the one thing the bespoke tag page had that the outliner
  // did not, and therefore the only reason the two pages could not be one.
  // It is a references subsection like any other: `useBlocksByTag` already
  // returns `ReferenceEntry[]`, the same shape every other subsection takes.
  const isTagBlock = currentParentId === TAGS_BLOCK_ID
  const { block: tagBlock } = useBlock(isTagBlock ? blockId : '')
  const tagName = isTagBlock ? (tagBlock?.content ?? '') : ''
  const { blocks: taggedBlocks } = useBlocksByTag(tagName)
  const travel = useRowTravel()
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
  const { bump } = useDataVersion()

  // Convert one unlinked text mention into a real `[[id:...]]` link in
  // the source block. Fetch the hoisted block's content on click rather
  // than relying on a useBlock effect — avoids a stale-empty-label race
  // when the user clicks before the hoisted block has loaded.
  const handleLinkMention = useCallback(
    async (sourceBlockId: string) => {
      try {
        const target = await localDataService.getBlock(blockId)
        const targetLabel = contentToPlainText(target.content || '')
        if (!targetLabel) return
        await localDataService.linkUnlinkedMention(sourceBlockId, blockId, targetLabel)
        // Refresh the source block's editor (its content changed) and
        // reload the references panel so the entry moves out of
        // "Unlinked mentions" into "Mentioned in".
        bump([`block:${sourceBlockId}`, `references:${blockId}`])
      } catch (err) {
        console.error('linkUnlinkedMention failed:', err)
      }
    },
    [blockId, bump],
  )

  const hasTagged = isTagBlock && tagName !== ''

  if (loading || !references) return null

  const hasMentions = references.mentionedInTotal > 0
  const hasClones = references.clonedInTotal > 0
  const hasProperties = references.appearsAsProperty.some((g) => g.total > 0)
  const hasUsedByTags = references.usedByTags.length > 0
  const hasExtendedBy = references.extendedBy.length > 0
  // Drive visibility off the loaded entries — see useBlockReferences for
  // why we no longer trust `total` in isolation.
  const showUnlinked = (unlinkedMentions?.entries.length ?? 0) > 0

  if (
    !hasMentions && !hasClones && !hasProperties && !hasUsedByTags && !hasExtendedBy &&
    !showUnlinked && !hasTagged
  ) {
    return null
  }

  // Give the references panel its own collapse state — blocks listed here
  // default collapsed, user toggles don't leak into the main outliner's state.
  return (
    <CollapseProvider storageKey={null} defaultCollapsed>
      <ExpansionDepthBoundary>
      {/* One piece with the rows above it: in the commit of an edit that
          moves it, the heading and its rows travel together. Left out, the
          rows travelled on their own springs while the heading jumped. */}
      <motion.div className="references-section" layout="position" layoutDependency={travel} transition={SPRING.row}>
        <div className="references-heading">References</div>

        {hasTagged && (
          <ReferenceSubsection
            title="Tagged with this"
            entries={taggedBlocks}
            total={taggedBlocks.length}
            defaultExpanded
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        )}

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
          <ClonedInSubsection
            entries={references.clonedIn}
            total={references.clonedInTotal}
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
              title={`Appears as ${formatPropertyName(group.propertyName)}`}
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
          <ReferenceSubsection
            title="Used by tags"
            entries={references.usedByTags}
            total={references.usedByTags.length}
            defaultExpanded
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        )}

        {hasExtendedBy && (
          // The tags that extend this one (T7).
          <ReferenceSubsection
            title="Extended by"
            entries={references.extendedBy}
            total={references.extendedBy.length}
            defaultExpanded
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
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
            onLinkMention={handleLinkMention}
          />
        )}
      </motion.div>
      </ExpansionDepthBoundary>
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
  /** Absent when the subsection has no paging — the tagged list loads whole. */
  onLoadMore?: (() => void) | undefined
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  onToggle?: (expanded: boolean) => void
  // Only set for the "Unlinked mentions" subsection — when present, each
  // entry shows a "Link this" button that converts the text mention into
  // a real link.
  onLinkMention?: (sourceBlockId: string) => void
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
  onLinkMention,
}: ReferenceSubsectionProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)

  const handleToggle = useCallback(() => {
    const next = !expanded
    setExpanded(next)
    onToggle?.(next)
  }, [expanded, onToggle])

  const showLoadMore = expanded && total > 0 && entries.length < total

  return (
    <div className="references-subsection">
      <DisclosureToggle
        expanded={expanded}
        onToggle={handleToggle}
        label={title}
        count={total >= 0 ? total : undefined}
      />

      <CollapsibleBody open={expanded} className="references-subsection-body">
          {entries.map((entry, index) => (
            <ListedBlockEntry
              key={`${entry.block.id}-${entry.placement.id}`}
              entry={entry}
              siblings={entries}
              selfIndex={index}
              onHoist={onHoist}
              onNavigateAbsolute={onNavigateAbsolute}
              onLinkMention={onLinkMention}
            />
          ))}
          {showLoadMore && (
            <button className="references-load-more" onClick={onLoadMore}>
              Show more…
            </button>
          )}
      </CollapsibleBody>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ClonedInSubsection — same shape as ReferenceSubsection but renders
// ClonedInEntry items (parent block as OutlineItem, breadcrumbs to
// grandparent).
// ---------------------------------------------------------------------------

interface ClonedInSubsectionProps {
  entries: ClonedInEntry[]
  total: number
  onLoadMore: () => void
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

function ClonedInSubsection({
  entries,
  total,
  onLoadMore,
  onHoist,
  onNavigateAbsolute,
}: ClonedInSubsectionProps) {
  const [expanded, setExpanded] = useState(true)
  const handleToggle = useCallback(() => setExpanded((e) => !e), [])
  const showLoadMore = expanded && total > 0 && entries.length < total

  return (
    <div className="references-subsection">
      <DisclosureToggle
        expanded={expanded}
        onToggle={handleToggle}
        label="Cloned in"
        count={total >= 0 ? total : undefined}
      />

      <CollapsibleBody open={expanded} className="references-subsection-body">
          {entries.map((entry, index) => (
            <ClonedBlockEntry
              key={`${entry.parentBlock.id}-${entry.parentPlacement.id}`}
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
      </CollapsibleBody>
    </div>
  )
}

