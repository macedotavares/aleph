import type { WorkspaceStatus } from '@aleph/shared'
import { workspaceName } from '@aleph/shared'

/**
 * The workspace opens in the jobs process (EA15b part 8a,
 * docs/plans/ea15-the-budgets.md): what the window shows until it lands. A
 * plain state on the setup screen's shell — the progress line's text changes
 * in place, and nothing else moves; EA15d designs it.
 */
export function WorkspaceOpening({ status }: { status: WorkspaceStatus }) {
  const name = status.dir !== null ? workspaceName(status.dir) : 'your workspace'
  const progress = status.progress
  // No step sends a count yet: EA15d gives one its unit when it does.
  const count =
    progress?.done !== undefined && progress.total !== undefined
      ? `: ${progress.done.toLocaleString('en')} of ${progress.total.toLocaleString('en')}`
      : ''
  return (
    <div className="workspace-setup">
      <div className="workspace-setup-card">
        <h1 className="workspace-setup-title">Opening {name}…</h1>
        <p className="workspace-setup-sub">
          {phaseCopy(progress?.phase)}
          {count}…
        </p>
      </div>
    </div>
  )
}

/**
 * The job's phase, in the window's words (docs/voice-and-words.md): a status
 * in progress, whose ellipsis the line adds after its count.
 */
function phaseCopy(phase: string | undefined): string {
  switch (phase) {
    case 'history':
      return 'Reading its earlier versions'
    case 'load':
      return 'Reading your notes'
    case 'join':
      return 'Reading your other devices’ changes'
    case 'write':
      return 'Writing your other devices’ changes into the files'
    default:
      return 'Getting the workspace ready'
  }
}
