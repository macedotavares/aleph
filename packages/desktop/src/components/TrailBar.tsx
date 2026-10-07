import type { TrailWalk } from '../hooks/useTrailWalk.js'
import { BulletShape } from './BulletShape.js'

// Walking a trail (TR1, docs/plans/trails.md): a bar under a stop's path,
// a decoration on the hoisted view (rule §10). Previous, the trail's name
// with the stop's place on it, and next; on a side trail's last stop, next
// is the way back to the trail that holds it. Cmd+Opt+↑ and ↓ do the same
// from the keyboard (`useTrailKeys`). The buttons are the `.btn` primitive,
// as the calendar's Previous day and Next day, which step the same way.

interface TrailBarProps {
  walk: TrailWalk
  /** Opens a stop through `stack`, the path it is shown under. */
  onOpenStop: (stopId: string, stack: string[]) => void
  /** Opens the trail's own page: the last entry of the path. */
  onOpenTrail: () => void
}

export function TrailBar({ walk, onOpenStop, onOpenTrail }: TrailBarProps) {
  const { step, back } = walk
  return (
    <nav className="trail-bar" aria-label={`Trail: ${walk.title}`}>
      <button
        type="button"
        className="btn"
        disabled={step.prev === null}
        title="Previous stop (⌘⌥↑)"
        onClick={() => { if (step.prev !== null) onOpenStop(step.prev, walk.stack) }}
      >
        Previous
      </button>
      <button type="button" className="trail-bar-name" title="Open the trail" onClick={onOpenTrail}>
        <span className="trail-bar-glyph" aria-hidden="true">
          <BulletShape glyph="trail" halo={false} />
        </span>
        <span className="trail-bar-title">{walk.title}</span>
      </button>
      <span className="trail-bar-place">
        {step.position} of {step.count}
      </span>
      {back !== null ? (
        <button
          type="button"
          className="btn"
          title={`Back to ${back.title} (⌘⌥↓)`}
          onClick={() => onOpenStop(back.stopId, back.stack)}
        >
          Back to {back.title}
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          disabled={step.next === null}
          title="Next stop (⌘⌥↓)"
          onClick={() => { if (step.next !== null) onOpenStop(step.next, walk.stack) }}
        >
          Next
        </button>
      )}
    </nav>
  )
}
