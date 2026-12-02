import { useMemo } from 'react'
import { blockUrl } from '@aleph/shared'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useRelatedBlocks } from '../hooks/useRelatedBlocks.js'
import { useSemanticStatus } from '../hooks/useSemanticSearch.js'
import { gettingReadyLine } from '../lib/meaning-status.js'
import { showToast } from '../lib/toast.js'
import { RANK } from '../lib/visible-rows.js'
import type { EntryAction } from './ListedBlockEntry.js'
import { ReferenceSubsection, RememberUnder } from './ReferencesSection.js'

/**
 * Related (RB1, docs/plans/related-blocks.md): under a page's References,
 * the blocks closest to it in meaning that nothing ties to it yet, nearest
 * first, each its row through `OutlineItem` with its path, as References'
 * entries are (rule §10). Copy Link copies a link to the block, which a
 * paste makes a link where it lands; Related itself writes nothing (Miguel's
 * answers of 2026-10-16). Hidden with nothing to suggest; a muted line while
 * the index is still building. Open or folded for the session, whatever the
 * page.
 */
export function RelatedSection({
  blockId,
  onHoist,
  onNavigateAbsolute,
}: {
  blockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}) {
  const { entries, indexing } = useRelatedBlocks(blockId)
  const link = useMemo<EntryAction>(
    () => ({
      label: 'Copy Link',
      title: 'Copy a link to this node, to paste where it belongs',
      run: (id) => {
        void navigator.clipboard.writeText(blockUrl(id)).then(() => showToast('Link copied'))
      },
    }),
    [],
  )
  if (entries.length === 0) {
    return indexing ? <RelatedGettingReady /> : null
  }
  return (
    <RememberUnder.Provider value="related">
      <CollapseProvider key={blockId} storageKey={null} rememberAs={`related:${blockId}`} defaultCollapsed>
        <ExpansionDepthBoundary>
          <div className="references-section related-section">
            <ReferenceSubsection
              rank={RANK.related}
              index={0}
              title="Related"
              entries={entries}
              total={entries.length}
              defaultExpanded
              onHoist={onHoist}
              onNavigateAbsolute={onNavigateAbsolute}
              action={link}
            />
          </div>
        </ExpansionDepthBoundary>
      </CollapseProvider>
    </RememberUnder.Provider>
  )
}

/**
 * Related's line while search by meaning can't find everything yet, with
 * how far it has got (EA15d, §4.4). Its own component, so a page whose
 * Related has entries, or nothing to wait for, reads no status.
 */
function RelatedGettingReady() {
  const status = useSemanticStatus()
  return <div className="references-section related-section related-indexing">{gettingReadyLine(status)}</div>
}
