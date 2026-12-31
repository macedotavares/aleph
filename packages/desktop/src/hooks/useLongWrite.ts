import { useCallback, useEffect, useState } from 'react'
import type { StatusEnd } from '../lib/toast.js'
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
//
// Another device's large change (EA15d part 5, §4.3) is heard the same way,
// kind `device`, and is the one write that does not block: its line is quiet
// (`Reading changes from Studio Mac…`, then `Taking in 1,200 of 4,300 nodes
// from Studio Mac…`, then `Took in 4,300 nodes from Studio Mac`). It has no
// Cancel, no bar and no time left. A computer that keeps what you write away
// from the files until the workspace's base arrives (#1378) shows the same
// quiet line, `held`, with no end time, until the take from the base follows
// it under the same id. The watch holds every write heard, one
// entry per id, and shows the blocking one before a quiet one.
//
// A node of many nodes shared with other people (docs/plans/shared-node.md,
// step 6) is a write of your own, kind `share`: it says it is reading while
// it has no count (`Reading the nodes to share…`), then counts as the others
// do (`Sharing 1,200 of 10,000 nodes…`, `Shared 10,000 nodes`).
//
// The nodes of a shared node you joined, made in your workspace once its
// owner let you in (step 6 too), kind `join`: the line says where they come
// from (`Adding 1,200 of 10,000 nodes from a shared node…`, `Added 10,000
// nodes from a shared node`). It has no Cancel, and one that couldn't finish
// says Aleph tries again when it next opens, which it does.
//
// The copy you keep of a shared node that is no longer shared with you
// (docs/plans/kept-copy.md, step 2), kind `keep`: the line says what it makes
// (`Making your copy: 1,200 of 10,000 nodes…`, `Made your copy of 10,000
// nodes`), and one that couldn't finish says Aleph tries again shortly, which
// it does at its next look at the shared nodes.

/** A write shows once it has run this long, with as long to go, ms. */
const LONG_WRITE_SHOWS_MS = 300

/** From this far into a write, its pill draws a bar and may say the time left, ms. */
const LONG_WRITE_BAR_MS = 5000

/** The time left is said once more than this is to go, ms: a shorter wait needs no estimate. */
const LONG_WRITE_LEFT_MS = 15_000

type OwnKind = Exclude<LongWriteKind, 'outside' | 'device' | 'build' | 'join' | 'attach' | 'keep'>

/** What it is doing, while it runs. */
const DOING: Record<OwnKind, string> = {
  add: 'Adding',
  delete: 'Deleting',
  restore: 'Bringing back',
  move: 'Moving',
  untag: 'Removing the tag from',
  tag: 'Putting the tag back on',
  change: 'Changing',
  share: 'Sharing',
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
  share: 'Shared',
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
  share: 'share',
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
export function longWriteText(write: Pick<LongWriteProgress, 'kind' | 'done' | 'total'> & Partial<Pick<LongWriteProgress, 'ended' | 'outcome' | 'from' | 'held'>>, ran = 0, cancelling = false): string {
  const { kind, done, total } = write
  // Another device's change: a quiet line, with no Cancel, no time left and no cancelling.
  if (kind === 'device') return deviceText(write)
  // Rows' text built from their tags' formulas: quiet too, Aleph's upkeep of your edit.
  if (kind === 'build') return buildText(write)
  // Files you picked: quiet, since the window works on while they download.
  if (kind === 'attach') return attachText(write)
  if (write.ended === true) return write.outcome === 'cancelled' ? LONG_WRITE_CANCELLED_TEXT : endedText(kind, total, write.outcome === 'failed')
  if (cancelling) return LONG_WRITE_CANCELLING
  // A reload still reading and comparing: it has no count yet.
  if (kind === 'outside' && total === 0) return 'Reading what changed outside Aleph…'
  // A share still reading the node and what is under it: its count comes once they are read.
  if (kind === 'share' && total === 0) return 'Reading the nodes to share…'
  const count = countWords(done, total, 'nodes')
  const left = ran >= LONG_WRITE_BAR_MS ? longWriteLeft(ran, done, total) : 0
  const leftWords = left > LONG_WRITE_LEFT_MS ? `, ${timeLeft(left / 1000)}` : ''
  // A write nobody asked for at that moment says where its nodes come from, or what it makes of them.
  const said = COUNTED[kind]
  return said === undefined ? `${DOING[kind as OwnKind]} ${count}${leftWords}…` : `${said(count)}${leftWords}…`
}

/** Where a joined node's nodes come from. */
const JOINED = 'from a shared node'

/** How a write nobody asked for at that moment says its count: where its nodes come from, or what it makes of them. */
const COUNTED: Partial<Record<LongWriteKind, (count: string) => string>> = {
  // A reload of files changed outside Aleph: the nodes are being read in, and nothing here asked for it.
  outside: (count) => `Reading ${count} changed outside Aleph`,
  // A joined node's nodes, made here: the line says where they come from.
  join: (count) => `Adding ${count} ${JOINED}`,
  // The copy of a node no longer shared with you, made as your own.
  keep: (count) => `Making your copy: ${count}`,
}

/** While this computer keeps what you write away from the files, waiting for the workspace's base (#1378). */
export const DEVICE_HELD_TEXT = 'Keeping what you write on this computer until your other devices’ changes arrive…'

/** Where another device's change is from: its name, or all the others when it holds several or has no name yet. */
const fromWords = (from: string | undefined): string => `from ${from ?? 'your other devices'}`

/**
 * A take of another device's change: while this computer keeps what you write
 * away from the files for the workspace's base (`held`), that; reading while it has no count, then the
 * count; its end in the past tense, or that it couldn't finish and will try
 * again; stopped by a switch or a quit, it says what it was doing as it leaves.
 */
function deviceText({ done, total, from, ended, outcome, held }: Pick<LongWriteProgress, 'done' | 'total'> & Partial<Pick<LongWriteProgress, 'ended' | 'outcome' | 'from' | 'held'>>): string {
  if (held === true) return DEVICE_HELD_TEXT
  const source = fromWords(from)
  if (ended === true && outcome === 'done') return total === 0 ? `Took in changes ${source}` : `Took in ${amount(total, 'nodes')} ${source}`
  if (ended === true && outcome === 'failed') return `Couldn’t finish taking in the changes ${source}. Aleph tries again shortly.`
  return total === 0 ? `Reading changes ${source}…` : `Taking in ${countWords(done, total, 'nodes')} ${source}…`
}

/**
 * The text of many nodes built from their tags' formulas (docs/plans/built-text.md,
 * D9), one tag's rows or several tags': the count while it runs; its end in the
 * past tense, or that it couldn't finish and will try again. Stopped by a switch
 * or a quit, it says what it was doing as it leaves.
 */
function buildText({ done, total, ended, outcome }: Pick<LongWriteProgress, 'done' | 'total'> & Partial<Pick<LongWriteProgress, 'ended' | 'outcome'>>): string {
  if (ended === true && outcome === 'done') return `Wrote the text of ${amount(total, 'nodes')} from their tags`
  if (ended === true && outcome === 'failed') return 'Couldn’t finish writing the text of these nodes from their tags. Aleph tries again shortly.'
  return `Writing the text of ${countWords(done, total, 'nodes')} from their tags…`
}

/** Files you picked, copied beside the workspace's own: how many are in, or that they couldn't be, each one's text or cover left as it was. */
function attachText({ done, total, ended, outcome }: Pick<LongWriteProgress, 'done' | 'total'> & Partial<Pick<LongWriteProgress, 'ended' | 'outcome'>>): string {
  const files = amount(total, 'files')
  if (ended === true && outcome === 'done') return `Attached ${files}`
  if (ended === true) return `Couldn’t attach ${files}. If ${total === 1 ? 'it isn’t' : 'they aren’t'} downloaded yet, go online and try again.`
  return total === 1 ? 'Attaching 1 file…' : `Attaching ${countWords(done, total, 'files')}…`
}

/** How a write's line leaves, once it ended: the toast's end. A take that stopped leaves as it was; one that took in its change holds as a toast does. */
export function longWriteEnd(write: Pick<LongWriteProgress, 'kind' | 'outcome'>): StatusEnd {
  if (write.kind === 'device') return write.outcome === 'failed' ? 'failed' : write.outcome === 'done' ? 'held' : 'done'
  if (write.kind === 'build' || write.kind === 'attach') return write.outcome === 'failed' ? 'failed' : 'done'
  return write.outcome ?? 'done'
}

/** What a write did, in the past tense, or what it couldn't do. */
function endedText(kind: Exclude<LongWriteKind, 'device' | 'build' | 'attach'>, total: number, failed: boolean): string {
  // A reload from outside: the files changed already, so a failure leaves them so, and the index as it was.
  if (kind === 'outside') {
    const what = total === 0 ? 'what changed outside Aleph' : `${amount(total, 'nodes')} changed outside Aleph`
    return failed ? `Couldn’t take in ${what}. ${AGAIN}` : `Took in ${what}`
  }
  // A joined node's nodes: Aleph makes them again at its next start, which the line says.
  if (kind === 'join') {
    const what = `${amount(total, 'nodes')} ${JOINED}`
    return failed ? `Couldn’t add ${what}. Nothing changed. Aleph tries again when it next opens.` : `Added ${what}`
  }
  // The copy of a node no longer shared with you: Aleph makes it again shortly, which the line says.
  if (kind === 'keep') {
    const what = `your copy of ${amount(total, 'nodes')}`
    return failed ? `Couldn’t make ${what}. Nothing changed. Aleph tries again shortly.` : `Made ${what}`
  }
  // A share that failed before its nodes were read has no count to say.
  const what = kind === 'share' && total === 0 ? 'this node' : amount(total, 'nodes')
  return failed ? `Couldn’t ${TO_DO[kind]} ${what}. Nothing changed. ${AGAIN}` : `${DID[kind]} ${what}`
}

/** Whether the pill draws its bar: a blocking write running with a count, `ran` (ms) 5 s or more, and not cancelling. A quiet take draws none. */
export function longWriteBar(write: Pick<LongWriteProgress, 'total' | 'ended'> & Partial<Pick<LongWriteProgress, 'blocking'>>, ran: number, cancelling = false): boolean {
  return write.blocking !== false && !write.ended && !cancelling && write.total > 0 && ran >= LONG_WRITE_BAR_MS
}

/** How long a write has to go at the rate it has kept, ms. */
function longWriteLeft(elapsed: number, done: number, total: number): number {
  return (elapsed * (total - done)) / Math.max(done, 1)
}

/**
 * Which write shows, heard a progress at a time. A write's start is taken
 * from the first progress heard of it, which the main process sends
 * `LONG_WRITE_PROGRESS_MS` after it began. One heard with no count
 * (`total: 0`, a reload from outside still reading, a take still importing)
 * shows once it has run `LONG_WRITE_SHOWS_MS`, whatever is left: nothing
 * says how much is.
 *
 * Every write heard is held, one entry per id (EA15d part 5). One line shows
 * at a time: the blocking write's when there is one, else the quiet one's
 * (another device's take). A write of yours that starts while a take shows
 * takes the line from it, and the take's returns with its next report if it
 * still runs. The end of a quiet take while a blocking write shows is not
 * given: the window stays shut for the write.
 */
export class LongWriteWatch {
  private readonly writes = new Map<number, { began: number; shown: boolean; last: LongWriteProgress }>()
  /** How long the write returned by the last `hear` had run when it was heard, ms. */
  ran = 0

  /**
   * The write to show after `progress`, heard at `now` (ms); null for none.
   * The end of one that showed is given once, `ended`, with its last count.
   */
  hear(progress: LongWriteProgress, now: number): LongWriteProgress | null {
    if (progress.ended) return this.hearEnd(progress, now)
    let write = this.writes.get(progress.id)
    if (write === undefined) this.writes.set(progress.id, (write = { began: now - LONG_WRITE_PROGRESS_MS, shown: false, last: progress }))
    write.last = progress
    const elapsed = now - write.began
    if (!write.shown) {
      write.shown = elapsed >= LONG_WRITE_SHOWS_MS && (progress.total === 0 || longWriteLeft(elapsed, progress.done, progress.total) >= LONG_WRITE_SHOWS_MS)
    }
    return this.showing(now)
  }

  private hearEnd(progress: LongWriteProgress, now: number): LongWriteProgress | null {
    const write = this.writes.get(progress.id)
    this.writes.delete(progress.id)
    if (!write?.shown) return this.showing(now)
    // A quiet end under a blocking write waits behind it: the window stays shut.
    const under = !progress.blocking ? this.showing(now) : null
    if (under !== null) return under
    this.ran = now - write.began
    return progress
  }

  /** The line to show now among the writes running: the blocking one first. */
  private showing(now: number): LongWriteProgress | null {
    let best: { began: number; last: LongWriteProgress } | null = null
    for (const write of this.writes.values()) {
      if (!write.shown) continue
      if (best === null || (write.last.blocking && !best.last.blocking)) best = write
    }
    if (best === null) return null
    this.ran = now - best.began
    return best.last
  }
}

/** A write the window shows: its last progress, and how long it had run then, ms. */
interface ShownWrite {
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
