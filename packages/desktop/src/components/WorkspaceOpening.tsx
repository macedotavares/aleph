import { useState } from 'react'
import type { WorkspaceStatus } from '@aleph/shared'
import { workspaceName } from '@aleph/shared'
import { OPENING_BAR_MS, OPENING_COUNT_MS, OPENING_LONG_MS, OPENING_SLOW_MS, useOpeningClock } from '../hooks/useOpeningClock.js'
import { skipBaseWait } from '../lib/base-wait.js'
import { BASE_WAIT_HELP, BASE_WAIT_SKIP, OPENING_LONG, counted, lineKey, openingLine } from '../lib/opening-words.js'
import { Button } from './buttons/Button.js'
import { ProgressBar } from './ProgressBar.js'

/**
 * What the window shows while a workspace's index is built or caught up in
 * the jobs process (EA15b part 8a), or the fields the last session owed are
 * settled (E104): one screen whose line grows (EA15d,
 * docs/plans/ea15d-waiting-screens.md, §4.1; design-system D145), standing
 * alone in the middle of the window with no card (#1380).
 *
 * States and motion. Hidden, 0 to 0.3 s: the window's ground alone; the
 * column is there, transparent. Line, from 0.3 s: the column fades in over
 * `base`, with no rise, its title and the phase's words. Count, from 1 s, where the
 * phase has one: the line carries it. Bar, from 5 s, with a count: the bar
 * under the line fades in over `base` and steps at once with each report.
 * Slow, once the line has stood still 15 s: the seconds so far end it. Long,
 * once it has stood still 60 s: a second sentence fades in over `base`. The
 * line, its count and its seconds change in place, with no motion, in digits
 * of one width. Ready: the screen fades out over the workspace, over `slow`;
 * a failure comes in under it at once as it fades (`StartupScreens`).
 * Reduced motion: `base` and `slow` fall to `quick`, and each fade stays.
 *
 * The wait for the workspace's base (phase `base`, #1378): the skip block is
 * there from the phase's first status, its space closed. Skip, from 5 s: its
 * space opens on the row spring (`travel`), the title moving with it, and its
 * sentence and button fade in over `base`. Pressed: the button is disabled at
 * once. The long sentence stays out of this phase: the button is the way on.
 * Ended (the base whole, the skip answered, or the limit run out): the next
 * phase's line in place, or the workspace, over which the screen fades out.
 * Reduced motion: the space is whole in its first frame, and the fade runs at
 * `quick`.
 */
export function WorkspaceOpening({ status }: { status: WorkspaceStatus }) {
  const name = status.dir !== null ? workspaceName(status.dir) : 'your workspace'
  const progress = status.progress
  const waiting = progress?.phase === 'base'
  const clock = useOpeningClock(lineKey(progress))
  const line = openingLine(progress, {
    count: clock.ran >= OPENING_COUNT_MS,
    soFar: clock.still >= OPENING_SLOW_MS ? clock.ran : null,
  })
  return (
    <div className="workspace-setup">
      <div className="workspace-setup-content workspace-opening">
        <h1 className="workspace-setup-title">Opening {name}…</h1>
        <p className="workspace-setup-sub workspace-opening-line">{line}</p>
        {counted(progress) && clock.ran >= OPENING_BAR_MS && (
          <ProgressBar done={progress.done} total={progress.total} label={line} className="workspace-opening-progress" />
        )}
        {waiting && <BaseWaitSkip shown={clock.ran >= OPENING_BAR_MS} />}
        {!waiting && clock.still >= OPENING_LONG_MS && <p className="workspace-setup-sub workspace-opening-long">{OPENING_LONG}</p>}
      </div>
    </div>
  )
}

/** The offer to open now while the screen waits for the workspace's base (#1378): its space opens once `shown`. */
function BaseWaitSkip({ shown }: { shown: boolean }) {
  const [pressed, setPressed] = useState(false)
  const skip = () => {
    setPressed(true)
    skipBaseWait().catch((err: unknown) => {
      console.error('[open] the skip of the wait for the base did not reach the main process:', err)
      setPressed(false)
    })
  }
  return (
    <div className={`workspace-opening-skip${shown ? ' is-shown' : ''}`}>
      <div className="workspace-opening-skip-inner">
        <p className="workspace-setup-sub workspace-opening-skip-help">{BASE_WAIT_HELP}</p>
        <Button variant="default" size="regular" onClick={skip} disabled={pressed} tabIndex={shown ? 0 : -1}>
          {BASE_WAIT_SKIP}
        </Button>
      </div>
    </div>
  )
}
