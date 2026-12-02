import { useCallback, useEffect, useState } from 'react'
import { LONG_WRITE_PROGRESS_MS, type LongWriteKind, type LongWriteProgress } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { amount, countWords, timeLeft } from '../lib/status-words.js'

// A large write of your own, as the window shows it (EA15b part 3,
// docs/plans/ea15-the-budgets.md, step 8; your answer of 2026-11-22: block,
// and show the count). The main process writes it in slices and tells every
// window how far it has got (`aleph:long-write`). A write shows once it has
// run 0.3 s with 0.3 s or more to go at the rate it has kept, and stays
// until it ends: one that ends sooner draws nothing. Its end is heard with
// its whole count and how it ended, which the line says as it leaves.
//
// A change of many nodes made outside Aleph lands the same way, as its
// reload reads it in (part 4, step 7), and its line says where it came from.
// A reload that goes in turns is heard from its first turn, before it knows
// how many nodes changed (part 4b, step 7): its progress carries no count
// (`total: 0`), the line says it is reading, and the count takes its place
// under the same id once the slices start.
//
// The line's final form (EA15d part 3, docs/plans/ea15d-waiting-screens.md,
// §4.2): from 5 s in, a bar along the pill's lower edge and, with more than
// 15 s to go, the time left after the count; an end in the past tense
// ("Removed the tag from 5,110 nodes"), or a failure that says what didn't
// happen and holds 8 s.
//
// Its Cancel (EA15d part 4, §4.2): a write of your own can be cancelled from
// its first slice to its last (`cancellable`). Cancelled, the line says
// `Putting everything back…` at once while the slice running ends and the
// write rolls back, then `Cancelled. Nothing changed.`

/** A write shows once it has run this long, with as long to go, ms. */
export const LONG_WRITE_SHOWS_MS = 300

/** From this far into a write, its pill draws a bar and may say the time left, ms. */
export const LONG_WRITE_BAR_MS = 5000

/** The time left is said once more than this is to go, ms: a shorter wait needs no estimate. */
export const LONG_WRITE_LEFT_MS = 15_000

type OwnKind = Exclude<LongWriteKind, 'outside'>

/** What it is doing, while it runs. */
const DOING: Record<OwnKind, string> = {
  add: 'Adding',
  delete: 'Deleting',
  restore: 'Bringing back',
  move: 'Moving',
  untag: 'Removing the tag from',
  tag: 'Putting the tag back on',
  change: 'Changing',
}

/** What it did, once it ended (the voice guide's toast: the past tense, no ellipsis). */
const DID: Record<OwnKind, string> = {
  add: 'Added',
  delete: 'Deleted',
  restore: 'Brought back',
  move: 'Moved',
  untag: 'Removed the tag from',
  tag: 'Put the tag back on',
  change: 'Changed',
}

/** What it couldn't do, when a step threw and it rolled back. */
const TO_DO: Record<OwnKind, string> = {
  add: 'add',
  delete: 'delete',
  restore: 'bring back',
  move: 'move',
  untag: 'remove the tag from',
  tag: 'put the tag back on',
  change: 'change',
}

const AGAIN = 'If it happens again, quit Aleph and open it again.'

/** The line once Cancel is pressed, while the write rolls back. */
export const LONG_WRITE_CANCELLING = 'Putting everything back…'

/** The line once a cancelled write rolled back. */
export const LONG_WRITE_CANCELLED_TEXT = 'Cancelled. Nothing changed.'

/**
 * The status line's words (docs/voice-and-words.md): while it runs, a status
 * with its count ending in …, and with `ran` (ms) past 5 s and more than 15 s
 * to go, the time left after the count; with `cancelling`, that it is putting
 * everything back; once it ended, what it did in the past tense, that it was
 * cancelled, or what it couldn't do.
 */
export function longWriteText(write: Pick<LongWriteProgress, 'kind' | 'done' | 'total'> & Partial<Pick<LongWriteProgress, 'ended' | 'outcome'>>, ran = 0, cancelling = false): string {
  const { kind, done, total } = write
  if (write.ended === true) return write.outcome === 'cancelled' ? LONG_WRITE_CANCELLED_TEXT : endedText(kind, total, write.outcome === 'failed')
  if (cancelling) return LONG_WRITE_CANCELLING
  // A reload still reading and comparing: it has no count yet.
  if (kind === 'outside' && total === 0) return 'Reading what changed outside Aleph…'
  const count = countWords(done, total, 'nodes')
  const left = ran >= LONG_WRITE_BAR_MS ? longWriteLeft(ran, done, total) : 0
  const leftWords = left > LONG_WRITE_LEFT_MS ? `, ${timeLeft(left / 1000)}` : ''
  // A reload of files changed outside Aleph: the nodes are being read in, and nothing here asked for it.
  if (kind === 'outside') return `Reading ${count} changed outside Aleph${leftWords}…`
  return `${DOING[kind]} ${count}${leftWords}…`
}

/** What a write did, in the past tense, or what it couldn't do. */
function endedText(kind: LongWriteKind, total: number, failed: boolean): string {
  // A reload from outside: the files changed already, so a failure leaves them so, and the index as it was.
  if (kind === 'outside') {
    const what = total === 0 ? 'what changed outside Aleph' : `${amount(total, 'nodes')} changed outside Aleph`
    return failed ? `Couldn’t take in ${what}. ${AGAIN}` : `Took in ${what}`
  }
  return failed ? `Couldn’t ${TO_DO[kind]} ${amount(total, 'nodes')}. Nothing changed. ${AGAIN}` : `${DID[kind]} ${amount(total, 'nodes')}`
}

/** Whether the pill draws its bar: a running write with a count, `ran` (ms) 5 s or more, and not cancelling. */
export function longWriteBar(write: Pick<LongWriteProgress, 'total' | 'ended'>, ran: number, cancelling = false): boolean {
  return !write.ended && !cancelling && write.total > 0 && ran >= LONG_WRITE_BAR_MS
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
  /** How long the write last heard had run when it was heard, ms. */
  ran = 0

  /**
   * The write to show after `progress`, heard at `now` (ms); null for none.
   * The end of one that showed is given once, `ended`, with its last count.
   */
  hear(progress: LongWriteProgress, now: number): LongWriteProgress | null {
    if (progress.ended) {
      const showed = this.write?.id === progress.id && this.write.shown
      if (this.write?.id === progress.id) {
        this.ran = now - this.write.began
        this.write = null
      }
      return showed ? progress : null
    }
    if (this.write?.id !== progress.id) this.write = { id: progress.id, began: now - LONG_WRITE_PROGRESS_MS, shown: false }
    const write = this.write
    const elapsed = now - write.began
    this.ran = elapsed
    if (!write.shown) {
      write.shown = elapsed >= LONG_WRITE_SHOWS_MS && (progress.total === 0 || longWriteLeft(elapsed, progress.done, progress.total) >= LONG_WRITE_SHOWS_MS)
    }
    return write.shown ? progress : null
  }
}

/** A write the window shows: its last progress, and how long it had run then, ms. */
export interface ShownWrite {
  progress: LongWriteProgress
  ran: number
}

/** The write showing, with its Cancel (EA15d part 4). */
export interface HeardWrite extends ShownWrite {
  /** Cancel was pressed, and the main process took it: the write rolls back. */
  cancelling: boolean
  /** Cancels it, when it can still be cancelled; nothing otherwise. */
  cancel: () => void
}

/**
 * The large write to show now, with how far it has got and its Cancel; null
 * while none shows. One that showed stays, `ended`, with its last count,
 * until the next is heard.
 */
export function useLongWrite(): HeardWrite | null {
  const [write, setWrite] = useState<ShownWrite | null>(null)
  /** The write whose cancel the main process took, by id. */
  const [cancelled, setCancelled] = useState<number | null>(null)
  useEffect(() => {
    const watch = new LongWriteWatch()
    return localDataService.onLongWrite(progress => {
      const shown = watch.hear(progress, performance.now())
      setWrite(shown === null ? null : { progress: shown, ran: watch.ran })
    })
  }, [])
  const id = write?.progress.id ?? null
  const canCancel = write !== null && !write.progress.ended && write.progress.cancellable && cancelled !== id
  const cancel = useCallback(() => {
    if (!canCancel || id === null) return
    // At once, as the button is pressed: a refusal (its last slice ran meanwhile) puts the count back.
    setCancelled(id)
    void localDataService.cancelLongWrite(id).then(
      (taken) => {
        if (!taken) setCancelled((was) => (was === id ? null : was))
      },
      (err: unknown) => {
        console.error('[long-write] the cancel could not reach the main process:', err)
        setCancelled((was) => (was === id ? null : was))
      },
    )
  }, [canCancel, id])
  return write === null ? null : { ...write, cancelling: cancelled === id, cancel }
}
