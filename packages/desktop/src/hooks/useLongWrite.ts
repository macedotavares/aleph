import { useEffect, useState } from 'react'
import { LONG_WRITE_PROGRESS_MS, type LongWriteKind, type LongWriteProgress } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

// A large write of your own, as the window shows it (EA15b part 3,
// docs/plans/ea15-the-budgets.md, step 8; your answer of 2026-11-22: block,
// and show the count). The main process writes it in slices and tells every
// window how far it has got (`aleph:long-write`). A write shows once it has
// run 0.3 s with 0.3 s or more to go at the rate it has kept, and stays
// until it ends: one that ends sooner draws nothing. Its end is heard with
// its whole count, which the line says as it leaves.
//
// A change of many nodes made outside Aleph lands the same way, as its
// reload reads it in (part 4, step 7), and its line says where it came from.
// A reload that goes in turns is heard from its first turn, before it knows
// how many nodes changed (part 4b, step 7): its progress carries no count
// (`total: 0`), the line says it is reading, and the count takes its place
// under the same id once the slices start.

/** A write shows once it has run this long, with as long to go, ms. */
export const LONG_WRITE_SHOWS_MS = 300

const DOING: Record<Exclude<LongWriteKind, 'outside'>, string> = {
  add: 'Adding',
  delete: 'Deleting',
  restore: 'Bringing back',
  move: 'Moving',
  untag: 'Removing the tag from',
  tag: 'Putting the tag back on',
  change: 'Changing',
}

/** The status line's words (docs/voice-and-words.md: a status, with its count, ending in …). */
export function longWriteText(write: Pick<LongWriteProgress, 'kind' | 'done' | 'total'>): string {
  // A reload still reading and comparing: it has no count yet.
  if (write.kind === 'outside' && write.total === 0) return 'Reading what changed outside Aleph…'
  const done = Math.min(write.done, write.total).toLocaleString('en')
  const of = `${done} of ${write.total.toLocaleString('en')} ${write.total === 1 ? 'node' : 'nodes'}`
  // A reload of files changed outside Aleph: the nodes are being read in, and nothing here asked for it.
  if (write.kind === 'outside') return `Reading ${of} changed outside Aleph…`
  return `${DOING[write.kind]} ${of}…`
}

/** How long a write has to go at the rate it has kept, ms. */
export function longWriteLeft(elapsed: number, done: number, total: number): number {
  return (elapsed * (total - done)) / Math.max(done, 1)
}

/**
 * Which write shows, heard a progress at a time. A write's start is taken
 * from the first progress heard of it, which the main process sends
 * `LONG_WRITE_PROGRESS_MS` after it began. One heard with no count
 * (`total: 0`, a reload from outside still reading) shows once it has run
 * `LONG_WRITE_SHOWS_MS`, whatever is left: nothing says how much is.
 */
export class LongWriteWatch {
  private write: { id: number; began: number; shown: boolean } | null = null

  /**
   * The write to show after `progress`, heard at `now` (ms); null for none.
   * The end of one that showed is given once, `ended`, with its last count.
   */
  hear(progress: LongWriteProgress, now: number): LongWriteProgress | null {
    if (progress.ended) {
      const showed = this.write?.id === progress.id && this.write.shown
      if (this.write?.id === progress.id) this.write = null
      return showed ? progress : null
    }
    if (this.write?.id !== progress.id) this.write = { id: progress.id, began: now - LONG_WRITE_PROGRESS_MS, shown: false }
    const write = this.write
    if (!write.shown) {
      const elapsed = now - write.began
      write.shown = elapsed >= LONG_WRITE_SHOWS_MS && (progress.total === 0 || longWriteLeft(elapsed, progress.done, progress.total) >= LONG_WRITE_SHOWS_MS)
    }
    return write.shown ? progress : null
  }
}

/**
 * The large write to show now, with how far it has got; null while none
 * shows. One that showed stays, `ended`, with its last count, until the
 * next is heard.
 */
export function useLongWrite(): LongWriteProgress | null {
  const [write, setWrite] = useState<LongWriteProgress | null>(null)
  useEffect(() => {
    const watch = new LongWriteWatch()
    return localDataService.onLongWrite(progress => setWrite(watch.hear(progress, performance.now())))
  }, [])
  return write
}
