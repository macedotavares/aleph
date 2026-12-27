// Work that grows with a node, a piece at a time (the N4 plan's §4.5): a piece
// runs for at most `PUBLISH_UNIT_MS` and then gives the turn back, so a node
// of any size holds the main process for one piece at a stretch. A pass gives
// the turn back after its last piece too, so whatever follows it starts a
// piece of its own (step 18 found a read's last piece, the sizing of every
// row and the first piece of signing run as one stretch of 55 ms).
//
// A write of `published.db` that grows with a node is a transaction a piece.
// Its statements stop at half the piece, since the commit that writes them
// out takes time of its own and can't be split: one commit of 20,000 rows
// held the main process for 15 ms.
//
// Every loop of publishing waits for its next unit with `nextUnit`, which
// lets one unit run a turn of the event loop. Node runs every `setImmediate`
// that is due in one go before it reads what came in, so two loops that each
// gave the turn back with one, a dialog's read and the keeper's, ran a unit
// each back to back, and the window's requests waited 40 ms.

import type { Database } from 'better-sqlite3'
import { PUBLISH_UNIT_MS } from '@aleph/shared'

/** The loops waiting for their next unit, the first next. A release is due while it holds any. */
const waiting: Array<() => void> = []

function release(): void {
  const next = waiting.shift()
  // Asked for now, the next release comes at the next turn, after the event loop has read what came in.
  if (waiting.length > 0) setImmediate(release)
  next?.()
}

/** The next unit's turn: one loop's unit a turn of the event loop, in the order they asked. */
export function nextUnit(): Promise<void> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    if (waiting.length === 1) setImmediate(release)
  })
}

/** Runs `step` on each of `items`, in order, a piece at a time, and gives the turn back after the last. */
export async function eachInUnits<T>(items: Iterable<T>, step: (item: T) => void): Promise<void> {
  let until = performance.now() + PUBLISH_UNIT_MS
  for (const item of items) {
    step(item)
    if (performance.now() >= until) {
      await nextUnit()
      until = performance.now() + PUBLISH_UNIT_MS
    }
  }
  await nextUnit()
}

/**
 * Runs `step` on each of `items`, in order, in transactions of `db`: each
 * piece's statements are committed before the turn goes back, so another
 * reader of the cache sees every piece written so far and none half written.
 */
export async function writeInUnits<T extends object | string>(db: Database, items: readonly T[], step: (item: T) => void): Promise<void> {
  let at = 0
  while (at < items.length) {
    db.transaction(() => {
      const until = performance.now() + PUBLISH_UNIT_MS / 2
      for (let item = items[at]; item !== undefined; item = items[at]) {
        step(item)
        at += 1
        if (performance.now() >= until) return
      }
    })()
    await nextUnit()
  }
}
