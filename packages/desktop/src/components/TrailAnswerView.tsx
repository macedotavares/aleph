import { forwardRef, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { TRAIL_CONFIG, type TrailAnswer, type TrailPath } from '@aleph/shared'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useRowList } from '../contexts/RowsModelContext.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { MOTION, SPRING, tween } from '../lib/motion.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { ListedBlockEntry, type EntryAction } from './ListedBlockEntry.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'

// The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md, The
// answer page), as the answer page and a trail's Answer again (TQ3) both
// draw it: the lines saying what the answer is, then the paths, cheapest
// first, each a group that folds, "3 stops", "3 stops · 1 by meaning".
// Every stop is its row through `OutlineItem` (rule §10) with its path above,
// as a References entry's, and the hop into it read before its text,
// "participantes → Duarte Vaz", the first "from" (your answer, 2026-10-19),
// as the trail kept from it reads. A meaning hop (TQ2) reads "close in
// meaning" on a dashed underline, with its score. A result's button sits at
// the right of its line (Keep, Kept); a hop's row offers "Dismiss this hop"
// while it is hovered (TQ3, your answers of 2026-10-20). After a dismissal
// the result gone leaves and the new one arrives (motion rule 4); the first
// answer arrives with no entrance.

type Hoist = (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
type NavigateAbsolute = (blockId: string, fullPath: string[]) => void

/** A path's stops, as one key: a result's, and what a kept trail's path is compared by. */
export function stopsKey(path: TrailPath): string {
  return path.stops.map((s) => s.block.id).join(' ')
}

/** A result's button, at the right of its line. */
export interface ResultAction {
  label: string
  title: string
  run: () => void
}

export function TrailAnswerView({
  standalone,
  rank,
  answer,
  failed,
  note,
  labelSuffix,
  actionFor,
  onDismiss,
  onHoist,
  onNavigateAbsolute,
}: {
  /**
   * The answer page, a view of its own, gives the stops an outline's
   * providers; a trail's page has them, and the rows join its order at `rank`.
   */
  standalone: boolean
  rank: number
  answer: TrailAnswer | null
  failed: boolean
  /** One more line under the others: on a trail's page, when the kept path is not among the answers. */
  note?: string | null
  /** What a result's line adds after its stops: " · kept". */
  labelSuffix?: (path: TrailPath) => string
  actionFor: (path: TrailPath) => ResultAction | null
  /** A hop's two stops, dismissed: the page asks again without the hops between them. */
  onDismiss: (a: string, b: string) => void
  onHoist: Hoist
  onNavigateAbsolute: NavigateAbsolute
}) {
  // An opening disclosure (Answer again) grows once the answer is read.
  useHoldReveal(answer === null && !failed)
  const results = (
    <ExpansionDepthBoundary>
      <AnimatePresence initial={false} mode="popLayout">
        {answer?.paths.map((path, i) => (
          <TrailResult
            key={stopsKey(path)}
            rank={rank}
            index={i}
            path={path}
            labelSuffix={labelSuffix?.(path) ?? ''}
            action={actionFor(path)}
            onDismiss={onDismiss}
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        ))}
      </AnimatePresence>
    </ExpansionDepthBoundary>
  )
  return (
    <>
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
      {answer !== null && note && <div className="connect-note">{note}</div>}
      {/* The stops' rows start folded. */}
      {standalone ? (
        <OutlinerShell collapseStorageKey={null} defaultCollapsed className="outliner connect-outline">
          {results}
        </OutlinerShell>
      ) : (
        <CollapseProvider storageKey={null} defaultCollapsed>
          {results}
        </CollapseProvider>
      )}
    </>
  )
}

interface TrailResultProps {
  rank: number
  index: number
  path: TrailPath
  labelSuffix: string
  action: ResultAction | null
  onDismiss: (a: string, b: string) => void
  onHoist: Hoist
  onNavigateAbsolute: NavigateAbsolute
}

/**
 * One path: its line, its button, and its stops under the disclosure, each
 * with the hop into it before its text. The ref is `popLayout`'s, which
 * measures a result that leaves.
 */
const TrailResult = forwardRef<HTMLDivElement, TrailResultProps>(function TrailResult(
  { rank, index, path, labelSuffix, action, onDismiss, onHoist, onNavigateAbsolute },
  ref,
) {
  const [open, setOpen] = useState(true)
  // The stops' rows while open, for the visible-rows model.
  useRowList([rank, index], open ? path.stops.map((s) => s.placement.id) : [])
  const byMeaning = path.hops.filter((h) => h.kind === 'meaning').length
  // The label marks the exception (your answer, 2026-10-20).
  const label = (byMeaning === 0 ? `${path.stops.length} stops` : `${path.stops.length} stops · ${byMeaning} by meaning`) + labelSuffix
  // Each hop's row dismisses the hop into it: the stop before and this one.
  const dismiss = useMemo(
    () =>
      path.stops.map((_, i): EntryAction | undefined =>
        i === 0
          ? undefined
          : {
              label: 'Dismiss',
              title: 'Dismiss this hop',
              run: () => onDismiss(path.stops[i - 1]!.block.id, path.stops[i]!.block.id),
            },
      ),
    [path.stops, onDismiss],
  )
  return (
    <motion.div
      ref={ref}
      className="references-subsection connect-result"
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: tween(MOTION.base) }}
      exit={{ opacity: 0, transition: tween(MOTION.quick) }}
      transition={{ layout: SPRING.row }}
    >
      <div className="connect-result-line">
        <DisclosureToggle expanded={open} onToggle={() => setOpen((o) => !o)} label={label} />
        {action !== null && (
          <button
            className="references-entry-link-button connect-result-action"
            onMouseDown={(e) => e.preventDefault()}
            onClick={action.run}
            title={action.title}
          >
            {action.label}
          </button>
        )}
      </div>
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
              action={dismiss[i]}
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
    </motion.div>
  )
})
