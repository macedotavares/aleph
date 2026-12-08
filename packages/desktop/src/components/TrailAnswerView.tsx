import { forwardRef, useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { TRAIL_CONFIG, type BlockWithPlacement, type TrailAnswer, type TrailPath } from '@aleph/shared'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { unwrittenRow } from '../lib/decoration.js'
import { MOTION, SPRING, tween } from '../lib/motion.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { OutlineItem } from './OutlineItem.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { Button } from './buttons/Button.js'
import { EmptyState } from './EmptyState.js'

// The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md), as the
// helper pane's Connect… and a trail's Answer again both draw it: the lines
// saying what the answer is, then the paths, cheapest first, each a group
// that folds, "3 stops", "3 stops · 1 by meaning". A path's rows are the
// rows Keep writes (TQ5, your answer of 2026-10-20): "participantes →
// Duarte Vaz", the stop a link, the first "from", a meaning hop with its
// score. Each draws through `OutlineItem` (rule §10) from a block not written
// yet (`unwrittenRow`), in a read-only outline of its own, so Keep changes
// nothing on screen but its button. A result's buttons sit at the right of
// its line, Keep and Dismiss, or Kept alone (TQ3). After a dismissal the
// result leaves and the next way arrives (motion rule 4); the first answer
// arrives with no entrance. Paths the same way as a result (your answer of
// 2026-11-14: its new stops stand where the result's do, with the same
// tags, neighbours and kinds of link) fold under its rows: "and 3 more like
// it", closed at first, opening them as results of their own, with their
// buttons, as any disclosure opens (`CollapsibleBody`).

/** A path's stops, as one key: a result's, and what a kept trail's path is compared by. */
export function stopsKey(path: TrailPath): string {
  return path.stops.join(' ')
}

/** One of a result's buttons, at the right of its line. */
export interface ResultAction {
  label: string
  title: string
  run: () => void
}

export function TrailAnswerView({
  answer,
  failed,
  note,
  labelSuffix,
  actionsFor,
}: {
  answer: TrailAnswer | null
  failed: boolean
  /** One more line under the others: on a trail's page, when the kept path is not among the answers. */
  note?: string | null
  /** What a result's line adds after its stops: " · kept". */
  labelSuffix?: (path: TrailPath) => string
  /** A result's buttons, in order: Keep and Dismiss, Kept, or none. */
  actionsFor: (path: TrailPath) => ResultAction[]
}) {
  // An opening disclosure (Answer again) grows once the answer is read.
  useHoldReveal(answer === null && !failed)
  // A row's link opens its node in the view the answer sits in: the main
  // view from the helper pane, the trail's own from Answer again. The rows'
  // bullets hoist nothing (`unwrittenRow`), so links alone reach this.
  const { jumpToBlock } = useNavigationContext()
  const openLink = useCallback((blockId: string) => void jumpToBlock(blockId, 'link'), [jumpToBlock])
  return (
    <>
      {answer === null && !failed && (
        <EmptyState size="list" className="connect-note" aria-live="polite">Finding the paths…</EmptyState>
      )}
      {failed && <EmptyState size="list" className="connect-note">The paths couldn’t be read.</EmptyState>}
      {answer?.none === 'no-path' && (
        <EmptyState size="list" className="connect-note">Nothing joins them within {TRAIL_CONFIG.maxHops} hops.</EmptyState>
      )}
      {answer?.none === 'no-other' && (
        <EmptyState size="list" className="connect-note">No other path joins them within {TRAIL_CONFIG.maxHops} hops.</EmptyState>
      )}
      {answer?.none === 'same' && <EmptyState size="list" className="connect-note">They are the same node.</EmptyState>}
      {answer?.noExplicit && <EmptyState size="list" className="connect-note">No explicit path joins them. The closest by meaning:</EmptyState>}
      {answer?.indexing && <EmptyState size="list" className="connect-note">Still indexing: some meaning hops may be missing.</EmptyState>}
      {answer !== null && note && <EmptyState size="list" className="connect-note">{note}</EmptyState>}
      {/* The rows are no places in the file: an outline of their own, read-only. */}
      <OutlinerShell collapseStorageKey={null} readOnly className="outliner connect-outline">
        <ExpansionDepthBoundary>
          <AnimatePresence initial={false} mode="popLayout">
            {answer?.paths.map((path) => (
              <TrailResult
                key={stopsKey(path)}
                path={path}
                labelSuffixFor={labelSuffix}
                actionsFor={actionsFor}
                onOpenLink={openLink}
              />
            ))}
          </AnimatePresence>
        </ExpansionDepthBoundary>
      </OutlinerShell>
    </>
  )
}

/** The parent a path's unwritten rows read as theirs: none in the index. */
const UNWRITTEN_PARENT = 'unwritten:trail'
const ROW_DECORATION = unwrittenRow()

/** A path's rows as row items: each block not written yet, its text the row Keep writes. */
function unwrittenItems(path: TrailPath): BlockWithPlacement[] {
  const key = stopsKey(path)
  return path.rows.map((content, i) => {
    const id = `unwritten:${key}:${i}`
    return {
      block: { id, content, type: null, kind: null, createdAt: 0, updatedAt: 0 },
      placement: { id: `${id}:place`, blockId: id, parentId: UNWRITTEN_PARENT, position: String(i).padStart(4, '0'), createdAt: 0 },
      placementCount: 1,
      referenceCount: 0,
      tags: [],
      isClone: false,
    }
  })
}

interface TrailResultProps {
  path: TrailPath
  labelSuffixFor: ((path: TrailPath) => string) | undefined
  actionsFor: (path: TrailPath) => ResultAction[]
  onOpenLink: (blockId: string) => void
}

/**
 * One path: its line, its buttons, and its rows under the disclosure. The
 * ref is `popLayout`'s, which measures a result that leaves.
 */
const TrailResult = forwardRef<HTMLDivElement, TrailResultProps>(function TrailResult(
  { path, labelSuffixFor, actionsFor, onOpenLink },
  ref,
) {
  const [open, setOpen] = useState(true)
  const [alikeOpen, setAlikeOpen] = useState(false)
  const actions = actionsFor(path)
  const labelSuffix = labelSuffixFor?.(path) ?? ''
  const alike = path.alike ?? []
  const items = useMemo(() => unwrittenItems(path), [path])
  const byMeaning = path.hops.filter((h) => h.kind === 'meaning').length
  // The label marks the exception (your answer, 2026-10-20).
  const label = (byMeaning === 0 ? `${path.stops.length} stops` : `${path.stops.length} stops · ${byMeaning} by meaning`) + labelSuffix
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
        <DisclosureToggle expanded={open} onToggle={() => { setOpen((o) => !o) }} label={label} />
        {actions.length > 0 && (
          <span className="connect-result-actions">
            {actions.map((action) => (
              <Button
                key={action.label}
                className="references-entry-link-button connect-result-action"
                onMouseDown={(e) => { e.preventDefault() }}
                onClick={action.run}
                title={action.title}
              >
                {action.label}
              </Button>
            ))}
          </span>
        )}
      </div>
      <CollapsibleBody open={open} className="references-subsection-body">
        {items.map((item, i) => (
          <OutlineItem
            key={item.block.id}
            item={item}
            parentBlockId={UNWRITTEN_PARENT}
            grandparentBlockId={null}
            siblings={items}
            selfIndex={i}
            ancestorIds={[]}
            onHoist={onOpenLink}
            disableMorph
            decorationOverrides={ROW_DECORATION}
          />
        ))}
        {alike.length > 0 && (
          <div className="connect-alike">
            <DisclosureToggle
              expanded={alikeOpen}
              onToggle={() => { setAlikeOpen((o) => !o) }}
              label={`and ${alike.length} more like it`}
            />
            <CollapsibleBody open={alikeOpen} className="references-subsection-body">
              {alike.map((other) => (
                <TrailResult
                  key={stopsKey(other)}
                  path={other}
                  labelSuffixFor={labelSuffixFor}
                  actionsFor={actionsFor}
                  onOpenLink={onOpenLink}
                />
              ))}
            </CollapsibleBody>
          </div>
        )}
      </CollapsibleBody>
    </motion.div>
  )
})
