// Settings › Workspace's line for search by meaning (EA9,
// docs/plans/ea9-semantic-index-by-change.md, §5): up to date, getting
// ready or checking with how far it has got, stopped, or not in this build,
// a whole sentence per case (docs/plans/copy-rewrite.md). The worker's own
// reason for a stop goes to the log; the line says what to do.

import type { SemanticStatus } from '@aleph/shared'
import { IS_MAC } from './platform.js'

const count = (n: number) => n.toLocaleString('en')
const nodes = (n: number) => (n === 1 ? '1 node' : `${count(n)} nodes`)

/** About how long, in words: a minute, minutes, hours. */
function timeLeft(seconds: number): string {
  if (seconds < 90) return 'about a minute left'
  if (seconds < 90 * 60) return `about ${Math.round(seconds / 60)} minutes left`
  return `about ${Math.round(seconds / 3600)} hours left`
}

/**
 * The line under the row. `mac`: a first build goes faster while the Mac
 * is on power and you're away (the background band, `band()` in
 * `semantic-search.ts`), which no other system does.
 */
export function meaningLine(status: SemanticStatus, mac: boolean = IS_MAC): string {
  if (status.model === null) return 'This build of Aleph has no search by meaning.'
  if (status.error !== null) return 'Search by meaning stopped. Aleph tries again by itself. If it stays stopped, quit Aleph and open it again.'
  const pass = status.pass
  if (pass?.kind === 'build') {
    const left = pass.secondsLeft === null ? '' : `, ${timeLeft(pass.secondsLeft)}`
    const faster = mac ? ' It goes faster while your Mac is plugged in and you’re away.' : ''
    return `Getting ready: ${count(pass.done)} of ${nodes(pass.of)}${left}… Aleph does this in the background.${faster}`
  }
  if (pass?.kind === 'check') return `Checking that it’s up to date: ${count(pass.done)} of ${nodes(pass.of)}…`
  return status.indexed === 0 ? 'Up to date.' : `Up to date: ${nodes(status.indexed)}.`
}
