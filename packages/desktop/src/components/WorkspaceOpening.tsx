import type { WorkspaceStatus } from '@aleph/shared'
import { workspaceName } from '@aleph/shared'
import { OPENING_BAR_MS, OPENING_COUNT_MS, OPENING_LONG_MS, OPENING_SLOW_MS, useOpeningClock } from '../hooks/useOpeningClock.js'
import { OPENING_LONG, counted, lineKey, openingLine } from '../lib/opening-words.js'
import { ProgressBar } from './ProgressBar.js'

/**
 * What the window shows while a workspace's index is built or caught up in
 * the jobs process (EA15b part 8a), or the fields the last session owed are
 * settled (E104): one card whose line grows (EA15d,
 * docs/plans/ea15d-waiting-screens.md, §4.1; design-system D145).
 *
 * States and motion. Hidden, 0 to 0.3 s: the window's ground alone; the card
 * is there, transparent. Line, from 0.3 s: the card fades in over `base`,
 * with no rise, its title and the phase's words. Count, from 1 s, where the
 * phase has one: the line carries it. Bar, from 5 s, with a count: the bar
 * under the line fades in over `base` and steps at once with each report.
 * Slow, once the line has stood still 15 s: the seconds so far end it. Long,
 * once it has stood still 60 s: a second sentence fades in over `base`. The
 * line, its count and its seconds change in place, with no motion, in digits
 * of one width. Ready: the workspace replaces the card, with no exit; a
 * failure replaces it with `WorkspaceSetup`'s card at once. Reduced motion:
 * `base` falls to `quick`, and each fade stays.
 */
export function WorkspaceOpening({ status }: { status: WorkspaceStatus }) {
  const name = status.dir !== null ? workspaceName(status.dir) : 'your workspace'
  const progress = status.progress
  const clock = useOpeningClock(lineKey(progress))
  const line = openingLine(progress, {
    count: clock.ran >= OPENING_COUNT_MS,
    soFar: clock.still >= OPENING_SLOW_MS ? clock.ran : null,
  })
  return (
    <div className="workspace-setup">
      <div className="workspace-setup-card workspace-opening">
        <h1 className="workspace-setup-title">Opening {name}…</h1>
        <p className="workspace-setup-sub workspace-opening-line">{line}</p>
        {counted(progress) && clock.ran >= OPENING_BAR_MS && (
          <ProgressBar done={progress.done} total={progress.total} label={line} className="workspace-opening-progress" />
        )}
        {clock.still >= OPENING_LONG_MS && <p className="workspace-setup-sub workspace-opening-long">{OPENING_LONG}</p>}
      </div>
    </div>
  )
}
