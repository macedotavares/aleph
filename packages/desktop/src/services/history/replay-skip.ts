import { isLongWriteCancelled } from '@aleph/shared'

/**
 * A replayed command that couldn't apply (a stale target: a block trashed
 * for good, a placement gone) is skipped, and the step travels on. A large
 * write cancelled (EA15d part 4, docs/plans/ea15d-waiting-screens.md, §4.2)
 * stops the replay: it rolled back, and its step stays where it was.
 */
export function skippedOnReplay(what: string, detail: unknown, err: unknown): void {
  if (isLongWriteCancelled(err)) throw err
  console.warn(`[history] skipped ${what} on replay`, detail, err)
}
