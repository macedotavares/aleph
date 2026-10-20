import { useCallback, useState } from 'react'
import { TRAIL_CONFIG, type TrailPath } from '@aleph/shared'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useRowList } from '../contexts/RowsModelContext.js'
import { seenPathFrom, useNavigationContext } from '../contexts/NavigationContext.js'
import { useBlock } from '../hooks/useBlock.js'
import { useTrailAnswer } from '../hooks/useTrailAnswer.js'
import { blockTitleText } from '../lib/render-links.js'
import { RANK } from '../lib/visible-rows.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'

// The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md, The
// answer page): the paths between two blocks, cheapest first, each a group
// that folds, "3 stops", "3 stops · 1 by meaning". Every stop is its row through
// `OutlineItem` (rule §10) with its path above, as a References entry's,
// and the hop into it read before its text, "participantes → Duarte Vaz",
// the first "from" (your answer, 2026-10-19), so the path reads as the
// trail kept from it will. A meaning hop (TQ2) reads "close in meaning" on
// a dashed underline, with its score; when nothing you wrote joins X and Y,
// the page says so above the one path by meaning. The answer is read once,
// when the page opens.

type Hoist = (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
type NavigateAbsolute = (blockId: string, fullPath: string[]) => void

export function ConnectPage({ from, to }: { from: string; to: string }) {
  const { answer, failed } = useTrailAnswer(from, to)
  const { navigateToBlock, jumpToBlock } = useNavigationContext()
  const fromTitle = useTitle(from)
  const toTitle = useTitle(to)

  // A stop opens where its path says it is, as a References entry does.
  const navigateAbsolute = useCallback<NavigateAbsolute>((blockId, fullPath) => {
    if (fullPath.length === 0) void jumpToBlock(blockId, 'link')
    else navigateToBlock(blockId, fullPath, seenPathFrom(fullPath), 'reference')
  }, [navigateToBlock, jumpToBlock])
  const hoist = useCallback<Hoist>((blockId, ancestorIds, fullPath) => {
    navigateAbsolute(blockId, fullPath ?? ancestorIds)
  }, [navigateAbsolute])

  return (
    <div className="connect-view">
      <div className="section-title connect-title">
        {fromTitle}
        <span className="connect-title-arrow" aria-label="to"> → </span>
        {toTitle}
      </div>
      {answer === null && !failed && (
        <div className="connect-note" aria-live="polite">Finding the paths…</div>
      )}
      {failed && <div className="connect-note">The paths couldn’t be read.</div>}
      {answer?.none === 'no-path' && (
        <div className="connect-note">Nothing joins them within {TRAIL_CONFIG.maxHops} hops.</div>
      )}
      {answer?.none === 'same' && <div className="connect-note">They are the same node.</div>}
      {answer?.noExplicit && <div className="connect-note">No explicit path joins them. The closest by meaning:</div>}
      {answer?.indexing && <div className="connect-note">Still indexing: some meaning hops may be missing.</div>}
      {/* The stops need an outline's providers; their rows start folded. */}
      <OutlinerShell collapseStorageKey={null} defaultCollapsed className="outliner connect-outline">
        <ExpansionDepthBoundary>
          {answer?.paths.map((path, i) => (
            <TrailResult key={path.stops.map((s) => s.block.id).join(' ')} index={i} path={path} onHoist={hoist} onNavigateAbsolute={navigateAbsolute} />
          ))}
        </ExpansionDepthBoundary>
      </OutlinerShell>
    </div>
  )
}

/** One path: its stops under a disclosure, each with the hop into it before its text. */
function TrailResult({
  index,
  path,
  onHoist,
  onNavigateAbsolute,
}: {
  index: number
  path: TrailPath
  onHoist: Hoist
  onNavigateAbsolute: NavigateAbsolute
}) {
  const [open, setOpen] = useState(true)
  // The stops' rows while open, for the visible-rows model.
  useRowList([RANK.children, index], open ? path.stops.map((s) => s.placement.id) : [])
  const byMeaning = path.hops.filter((h) => h.kind === 'meaning').length
  // The label marks the exception (your answer, 2026-10-20).
  const label = byMeaning === 0 ? `${path.stops.length} stops` : `${path.stops.length} stops · ${byMeaning} by meaning`
  return (
    <div className="references-subsection connect-result">
      <DisclosureToggle expanded={open} onToggle={() => setOpen((o) => !o)} label={label} />
      <CollapsibleBody open={open} className="references-subsection-body">
        {path.stops.map((stop, i) => {
          const hop = i === 0 ? null : path.hops[i - 1]!
          return (
            <ListedBlockEntry
              key={`${stop.block.id}-${i}`}
              entry={stop}
              siblings={path.stops}
              selfIndex={i}
              onHoist={onHoist}
              onNavigateAbsolute={onNavigateAbsolute}
              lead={
                <span className="row-lead" data-hop={hop?.kind ?? 'from'}>
                  <span className="row-lead-reason">{hop?.reason ?? 'from'}</span>
                  {hop?.score !== undefined && <span className="row-lead-score"> {hop.score.toFixed(2)}</span>}
                  <span className="row-lead-arrow" aria-hidden> →</span>
                </span>
              }
            />
          )
        })}
      </CollapsibleBody>
    </div>
  )
}

/** A block's title, as its page's reads. */
function useTitle(blockId: string): string {
  const { block } = useBlock(blockId)
  return block ? blockTitleText(block).trim() || 'Untitled' : ''
}
