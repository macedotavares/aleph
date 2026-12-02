// Search by meaning's status, in words (EA9,
// docs/plans/ea9-semantic-index-by-change.md, §5). Settings › Workspace's
// line: up to date, getting ready or checking with how far it has got,
// stopped, or not in this build, a whole sentence per case
// (docs/plans/copy-rewrite.md). The worker's own reason for a stop goes to
// the log; the line says what to do. And the line the search box, a page's
// Related and a search node's setup show while it can't find everything yet.
// The counts and the time left are the words module's
// (`status-words.ts`, EA15d's decision 1).

import type { SemanticStatus } from '@aleph/shared'
import { IS_MAC } from './platform.js'
import { amount, countWords, timeLeft } from './status-words.js'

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
    return `Getting ready: ${countWords(pass.done, pass.of, 'nodes')}${left}… Aleph does this in the background.${faster}`
  }
  if (pass?.kind === 'check') return `Checking that it’s up to date: ${countWords(pass.done, pass.of, 'nodes')}…`
  return status.indexed === 0 ? 'Up to date.' : `Up to date: ${amount(status.indexed, 'nodes')}.`
}

/**
 * While search by meaning can't find every node yet (EA15d, §4.4): how far
 * it has got, in the words Settings uses, a status ending in …. Before its
 * first pass has counted the nodes, and once every node is in while a pass
 * still runs, the words alone.
 */
export function gettingReadyLine(status: Pick<SemanticStatus, 'indexed' | 'total'> | null): string {
  if (status === null || status.total === 0 || status.indexed >= status.total) return 'Search by meaning is getting ready…'
  return `Search by meaning is getting ready: ${countWords(status.indexed, status.total, 'nodes')}…`
}
