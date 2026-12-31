import { describe, expect, it } from 'vitest'
import { present, type LongWriteKind, type LongWriteProgress } from '@aleph/shared'
import {
  DEVICE_HELD_TEXT,
  LONG_WRITE_CANCELLED_TEXT,
  LONG_WRITE_CANCELLING,
  LongWriteWatch,
  longWriteBar,
  longWriteEnd,
  longWriteText,
} from './useLongWrite.js'

const at = (id: number, done: number, total: number, ended = false, kind: LongWriteKind = 'untag'): LongWriteProgress => ({
  id,
  kind,
  done,
  total,
  ended,
  cancellable: !ended && kind !== 'outside' && kind !== 'device',
  blocking: kind !== 'device',
})

describe('the status line of a large write', () => {
  it('says what Aleph is doing, with its count and thousands separators, ending in an ellipsis', () => {
    const line = (kind: LongWriteKind, done: number, total: number) => longWriteText({ kind, done, total })
    expect(line('add', 412, 1000)).toBe('Adding 412 of 1,000 nodes…')
    expect(line('delete', 412, 1014)).toBe('Deleting 412 of 1,014 nodes…')
    expect(line('restore', 412, 1014)).toBe('Bringing back 412 of 1,014 nodes…')
    expect(line('move', 412, 1000)).toBe('Moving 412 of 1,000 nodes…')
    expect(line('untag', 3200, 5110)).toBe('Removing the tag from 3,200 of 5,110 nodes…')
    expect(line('tag', 3200, 5110)).toBe('Putting the tag back on 3,200 of 5,110 nodes…')
    expect(line('change', 412, 1000)).toBe('Changing 412 of 1,000 nodes…')
    expect(line('share', 1200, 10_000)).toBe('Sharing 1,200 of 10,000 nodes…')
    expect(line('join', 1200, 10_000)).toBe('Adding 1,200 of 10,000 nodes from a shared node…')
    expect(line('keep', 1200, 10_000)).toBe('Making your copy: 1,200 of 10,000 nodes…')
    expect(line('outside', 412, 1465)).toBe('Reading 412 of 1,465 nodes changed outside Aleph…')
    expect(line('add', 0, 1)).toBe('Adding 0 of 1 node…')
  })

  it('says a reload from outside is reading while it has no count yet', () => {
    expect(longWriteText({ kind: 'outside', done: 0, total: 0 })).toBe('Reading what changed outside Aleph…')
  })

  // docs/plans/shared-node.md, step 6: the count is the node's and what is under it, known once they are read.
  it('says a share is reading the nodes while it has no count yet, and names the node when it fails before it has one', () => {
    expect(longWriteText({ kind: 'share', done: 0, total: 0 })).toBe('Reading the nodes to share…')
    expect(longWriteText({ kind: 'share', done: 0, total: 0, ended: true, outcome: 'failed' })).toBe(
      'Couldn’t share this node. Nothing changed. If it happens again, quit Aleph and open it again.',
    )
    expect(longWriteText({ kind: 'share', done: 0, total: 0, ended: true, outcome: 'cancelled' })).toBe('Cancelled. Nothing changed.')
    expect(longWriteText({ kind: 'share', done: 0, total: 0 }, 0, true)).toBe('Putting everything back…')
  })

  // EA15d part 3 (docs/plans/ea15d-waiting-screens.md, §4.2).
  it('says what it did once it ended, in the past tense, with its whole count and no ellipsis', () => {
    const done = (kind: LongWriteKind, total: number) => longWriteText({ kind, done: total, total, ended: true, outcome: 'done' })
    expect(done('add', 1000)).toBe('Added 1,000 nodes')
    expect(done('delete', 5110)).toBe('Deleted 5,110 nodes')
    expect(done('restore', 900)).toBe('Brought back 900 nodes')
    expect(done('move', 1400)).toBe('Moved 1,400 nodes')
    expect(done('untag', 5110)).toBe('Removed the tag from 5,110 nodes')
    expect(done('tag', 5110)).toBe('Put the tag back on 5,110 nodes')
    expect(done('change', 1000)).toBe('Changed 1,000 nodes')
    expect(done('share', 10_000)).toBe('Shared 10,000 nodes')
    expect(done('join', 10_000)).toBe('Added 10,000 nodes from a shared node')
    expect(done('keep', 10_000)).toBe('Made your copy of 10,000 nodes')
    expect(done('outside', 1465)).toBe('Took in 1,465 nodes changed outside Aleph')
    expect(done('add', 1)).toBe('Added 1 node')
    // A reload in turns that ended before it counted.
    expect(longWriteText({ kind: 'outside', done: 0, total: 0, ended: true, outcome: 'done' })).toBe('Took in what changed outside Aleph')
  })

  it('says what it couldn’t do when it failed, that nothing changed, and what to do', () => {
    const failed = (kind: LongWriteKind, done: number, total: number) => longWriteText({ kind, done, total, ended: true, outcome: 'failed' })
    expect(failed('untag', 199, 5110)).toBe('Couldn’t remove the tag from 5,110 nodes. Nothing changed. If it happens again, quit Aleph and open it again.')
    expect(failed('add', 0, 1000)).toBe('Couldn’t add 1,000 nodes. Nothing changed. If it happens again, quit Aleph and open it again.')
    expect(failed('restore', 3, 900)).toBe('Couldn’t bring back 900 nodes. Nothing changed. If it happens again, quit Aleph and open it again.')
    expect(failed('tag', 3, 5110)).toBe('Couldn’t put the tag back on 5,110 nodes. Nothing changed. If it happens again, quit Aleph and open it again.')
    expect(failed('share', 4200, 10_000)).toBe('Couldn’t share 10,000 nodes. Nothing changed. If it happens again, quit Aleph and open it again.')
    // A joined node's nodes are made again at the next start, with nothing for the person to do.
    expect(failed('join', 4200, 10_000)).toBe('Couldn’t add 10,000 nodes from a shared node. Nothing changed. Aleph tries again when it next opens.')
    // The copy of a node no longer shared with you is made again at the next look at the shared nodes (docs/plans/kept-copy.md).
    expect(failed('keep', 4200, 10_000)).toBe('Couldn’t make your copy of 10,000 nodes. Nothing changed. Aleph tries again shortly.')
    // The files changed outside already: the index stays as it was, and the line doesn't say nothing changed.
    expect(failed('outside', 3, 1465)).toBe('Couldn’t take in 1,465 nodes changed outside Aleph. If it happens again, quit Aleph and open it again.')
  })

  it('says the time left after the count from 5 s in, when more than 15 s is left', () => {
    const line = (done: number, total: number, ran: number, kind: LongWriteKind = 'untag') => longWriteText({ kind, done, total }, ran)
    // 5 s in, 10,000 of 45,901 done: about 18 s to go.
    expect(line(10_000, 45_901, 5_000)).toBe('Removing the tag from 10,000 of 45,901 nodes, about a minute left…')
    // 20 s in, 15,000 of 45,901: about 41 s to go.
    expect(line(15_000, 45_901, 20_000)).toBe('Removing the tag from 15,000 of 45,901 nodes, about a minute left…')
    // 10 s in, 1,000 of 45,901: about 7.5 minutes.
    expect(line(1_000, 45_901, 10_000)).toBe('Removing the tag from 1,000 of 45,901 nodes, about 7 minutes left…')
    expect(line(100, 2_000, 6_000, 'outside')).toBe('Reading 100 of 2,000 nodes changed outside Aleph, about 2 minutes left…')
    // Under 5 s in, whatever is left: no estimate yet.
    expect(line(100, 45_901, 4_999)).toBe('Removing the tag from 100 of 45,901 nodes…')
    // 15 s or less to go: none.
    expect(line(4_000, 5_110, 5_000)).toBe('Removing the tag from 4,000 of 5,110 nodes…')
    expect(line(2_500, 5_000, 15_000)).toBe('Removing the tag from 2,500 of 5,000 nodes…')
  })

  it('draws its bar from 5 s in, while it runs with a count', () => {
    expect(longWriteBar({ total: 5110, ended: false }, 4_999)).toBe(false)
    expect(longWriteBar({ total: 5110, ended: false }, 5_000)).toBe(true)
    expect(longWriteBar({ total: 5110, ended: true }, 9_000)).toBe(false)
    // A reload still reading has no count to draw.
    expect(longWriteBar({ total: 0, ended: false }, 9_000)).toBe(false)
    // Cancelled: its count no longer says how far it has got (EA15d part 4).
    expect(longWriteBar({ total: 5110, ended: false }, 9_000, true)).toBe(false)
  })

  // EA15d part 4 (docs/plans/ea15d-waiting-screens.md, §4.2): Cancel or Esc.
  it('says it is putting everything back once Cancel is pressed, at once, whatever its count or time; and once rolled back, that nothing changed', () => {
    expect(LONG_WRITE_CANCELLING).toBe('Putting everything back…')
    expect(LONG_WRITE_CANCELLED_TEXT).toBe('Cancelled. Nothing changed.')
    expect(longWriteText({ kind: 'untag', done: 3200, total: 5110 }, 0, true)).toBe('Putting everything back…')
    expect(longWriteText({ kind: 'add', done: 10_000, total: 45_901 }, 20_000, true)).toBe('Putting everything back…')
    // Its end: the same words for every kind, held as a toast.
    for (const kind of ['add', 'delete', 'restore', 'move', 'untag', 'tag', 'change'] as const) {
      expect(longWriteText({ kind, done: 120, total: 5110, ended: true, outcome: 'cancelled' }, 9_000, true)).toBe('Cancelled. Nothing changed.')
    }
    // A cancel that came too late, past its last slice: the write committed, and says what it did.
    expect(longWriteText({ kind: 'untag', done: 5110, total: 5110, ended: true, outcome: 'done' }, 9_000, true)).toBe('Removed the tag from 5,110 nodes')
  })
})

describe('which large write shows', () => {
  it('shows one that has run 0.3 s with 0.3 s or more to go, and keeps it until it ends', () => {
    const watch = new LongWriteWatch()
    // Heard first 100 ms after its start, as the main process reports: too early to show.
    expect(watch.hear(at(1, 100, 5110), 1_100)).toBeNull()
    expect(watch.hear(at(1, 200, 5110), 1_200)).toBeNull()
    // 0.3 s in, with seconds to go at this rate: it shows, with its count.
    expect(watch.hear(at(1, 300, 5110), 1_300)).toEqual(at(1, 300, 5110))
    // And stays, its count rising, however little is left.
    expect(watch.hear(at(1, 5100, 5110), 5_000)).toEqual(at(1, 5100, 5110))
    expect(watch.ran).toBe(4_000)
    // Its end is given once, with its whole count, for the line to say as it leaves.
    expect(watch.hear(at(1, 5110, 5110, true), 5_010)).toEqual(at(1, 5110, 5110, true))
    expect(watch.ran).toBe(4_010)
    expect(watch.hear(at(1, 5110, 5110, true), 5_020)).toBeNull()
  })

  it('draws nothing for one that ends sooner, or that has less than 0.3 s to go when it could show', () => {
    const watch = new LongWriteWatch()
    // Over in 0.25 s.
    expect(watch.hear(at(1, 400, 1000), 100)).toBeNull()
    expect(watch.hear(at(1, 800, 1000), 200)).toBeNull()
    expect(watch.hear(at(1, 1000, 1000, true), 250)).toBeNull()
    // 0.3 s in with 0.1 s to go: 750 of 1,000 done.
    expect(watch.hear(at(2, 250, 1000), 1_100)).toBeNull()
    expect(watch.hear(at(2, 500, 1000), 1_200)).toBeNull()
    expect(watch.hear(at(2, 750, 1000), 1_300)).toBeNull()
    expect(watch.hear(at(2, 1000, 1000, true), 1_400)).toBeNull()
  })

  // A reload from outside in turns (EA15b part 4b, step 7): heard with no
  // count while it reads and compares, then with one as its slices land.
  it('shows a reload with no count yet once it has run 0.3 s, keeps it as its count comes, and its end clears it', () => {
    const watch = new LongWriteWatch()
    const reading = (ended = false) => at(1, 0, 0, ended, 'outside')
    expect(watch.hear(reading(), 1_100)).toBeNull()
    expect(watch.hear(reading(), 1_200)).toBeNull()
    // 0.3 s in: it shows, whatever is left, since nothing says how much is.
    const shown = watch.hear(reading(), 1_300)
    expect(shown).toEqual(reading())
    expect(longWriteText(present(shown))).toBe('Reading what changed outside Aleph…')
    // The same write heard with its count keeps showing, however little is left.
    const counting = at(1, 60, 61, false, 'outside')
    expect(watch.hear(counting, 1_400)).toEqual(counting)
    expect(longWriteText(counting)).toBe('Reading 60 of 61 nodes changed outside Aleph…')
    // Its end with no count clears it, once.
    expect(watch.hear(reading(true), 1_600)).toEqual(reading(true))
    expect(watch.hear(reading(true), 1_700)).toBeNull()
    // One that ends before 0.3 s draws nothing.
    expect(watch.hear(at(2, 0, 0, false, 'outside'), 2_100)).toBeNull()
    expect(watch.hear(at(2, 0, 0, true, 'outside'), 2_200)).toBeNull()
  })

  it('counts each write from its own start: one that follows another shows only once it has run as long', () => {
    const watch = new LongWriteWatch()
    expect(watch.hear(at(1, 10, 1000), 100)).toBeNull()
    expect(watch.hear(at(1, 30, 1000), 300)).not.toBeNull()
    expect(watch.hear(at(1, 1000, 1000, true), 9_000)).toEqual(at(1, 1000, 1000, true))
    expect(watch.hear(at(2, 10, 1000), 9_100)).toBeNull()
    expect(watch.hear(at(2, 20, 1000), 9_200)).toBeNull()
    expect(watch.hear(at(2, 30, 1000), 9_300)).toEqual(at(2, 30, 1000))
    // A write that slowed after a fast start shows when its rate says so.
    expect(watch.hear(at(2, 1000, 1000, true), 9_400)).not.toBeNull()
    expect(watch.hear(at(3, 900, 1000), 10_000)).toBeNull()
    expect(watch.hear(at(3, 905, 1000), 10_300)).toBeNull()
    expect(watch.hear(at(3, 910, 1000), 14_000)).toEqual(at(3, 910, 1000))
  })
})

// docs/plans/built-text.md, D9: the text of many tagged rows built from their
// tags' formulas, a quiet line that blocks nothing, as another device's is.
describe('the quiet line of rows’ text built from their tags', () => {
  const build = (done: number, total: number, extra: Partial<LongWriteProgress> = {}): LongWriteProgress => ({
    ...at(4, done, total, false, 'build'),
    blocking: false,
    cancellable: false,
    ...extra,
  })

  it('says how many nodes it has written of how many, then what it wrote', () => {
    expect(longWriteText(build(1200, 4300))).toBe('Writing the text of 1,200 of 4,300 nodes from their tags…')
    expect(longWriteText(build(4300, 4300, { ended: true, outcome: 'done' }))).toBe('Wrote the text of 4,300 nodes from their tags')
    expect(longWriteText(build(1, 1, { ended: true, outcome: 'done' }))).toBe('Wrote the text of 1 node from their tags')
    expect(longWriteEnd(build(4300, 4300, { ended: true, outcome: 'done' }))).toBe('done')
  })

  it('says it couldn’t finish and will try again; stopped by a switch or a quit, it leaves as it was', () => {
    expect(longWriteText(build(1200, 4300, { ended: true, outcome: 'failed' }))).toBe(
      'Couldn’t finish writing the text of these nodes from their tags. Aleph tries again shortly.',
    )
    expect(longWriteEnd(build(1200, 4300, { ended: true, outcome: 'failed' }))).toBe('failed')
    expect(longWriteText(build(1200, 4300, { ended: true, outcome: 'cancelled' }))).toBe('Writing the text of 1,200 of 4,300 nodes from their tags…')
    expect(longWriteEnd(build(1200, 4300, { ended: true, outcome: 'cancelled' }))).toBe('done')
  })

  it('draws no bar and no time left, however long it runs', () => {
    expect(longWriteBar(build(1200, 4300), 9_000)).toBe(false)
    expect(longWriteText(build(1200, 45_901), 30_000)).toBe('Writing the text of 1,200 of 45,901 nodes from their tags…')
  })
})

// EA15d part 5 (docs/plans/ea15d-waiting-screens.md, §4.3): another device's
// large change, a quiet line that blocks nothing.
describe('the quiet line of another device’s large change', () => {
  const take = (done: number, total: number, extra: Partial<LongWriteProgress> = {}, id = 7): LongWriteProgress => ({
    ...at(id, done, total, false, 'device'),
    from: 'Studio Mac',
    ...extra,
  })
  const taken = (total: number, extra: Partial<LongWriteProgress> = {}): LongWriteProgress => ({
    ...take(total, total, { ended: true, outcome: 'done' }),
    ...extra,
  })

  it('says it is reading while it has no count, then the count, then what it took in, from the device by name', () => {
    expect(longWriteText(take(0, 0))).toBe('Reading changes from Studio Mac…')
    expect(longWriteText(take(1200, 4300))).toBe('Taking in 1,200 of 4,300 nodes from Studio Mac…')
    expect(longWriteText(take(0, 1))).toBe('Taking in 0 of 1 node from Studio Mac…')
    expect(longWriteText(taken(4300))).toBe('Took in 4,300 nodes from Studio Mac')
    expect(longWriteText(taken(1))).toBe('Took in 1 node from Studio Mac')
    expect(longWriteText(taken(0))).toBe('Took in changes from Studio Mac')
  })

  it('says what you write stays on this computer while it waits for the base, with no count and no end time (#1378)', () => {
    const held = take(0, 0, { held: true })
    delete held.from
    expect(longWriteText(held)).toBe('Keeping what you write on this computer until your other devices’ changes arrive…')
    expect(DEVICE_HELD_TEXT).toBe(longWriteText(held))
    // The take from the base follows under the same id: the line changes in place.
    expect(longWriteText(take(0, 0))).toBe('Reading changes from Studio Mac…')
    // No take after it: it leaves as it was.
    expect(longWriteText({ ...held, ended: true, outcome: 'cancelled' })).toBe(DEVICE_HELD_TEXT)
    expect(longWriteEnd({ kind: 'device', outcome: 'cancelled' })).toBe('done')
  })

  it('says “your other devices” when the change holds several devices or a name is not known yet', () => {
    const nameless = (p: LongWriteProgress): LongWriteProgress => {
      const copy = { ...p }
      delete copy.from
      return copy
    }
    expect(longWriteText(nameless(take(0, 0)))).toBe('Reading changes from your other devices…')
    expect(longWriteText(nameless(take(1200, 4300)))).toBe('Taking in 1,200 of 4,300 nodes from your other devices…')
    expect(longWriteText(nameless(taken(4300)))).toBe('Took in 4,300 nodes from your other devices')
  })

  it('says it couldn’t finish and will try again; stopped by a switch or a quit, it leaves as it was', () => {
    expect(longWriteText(take(1200, 4300, { ended: true, outcome: 'failed' }))).toBe(
      'Couldn’t finish taking in the changes from Studio Mac. Aleph tries again shortly.',
    )
    expect(longWriteText(take(1200, 4300, { ended: true, outcome: 'cancelled' }))).toBe('Taking in 1,200 of 4,300 nodes from Studio Mac…')
    expect(longWriteEnd(taken(4300))).toBe('held')
    expect(longWriteEnd(take(1, 2, { ended: true, outcome: 'failed' }))).toBe('failed')
    expect(longWriteEnd(take(1, 2, { ended: true, outcome: 'cancelled' }))).toBe('done')
    // Your own write's ends are as they were.
    expect(longWriteEnd(at(1, 5, 5, true))).toBe('done')
    expect(longWriteEnd({ kind: 'untag', outcome: 'cancelled' })).toBe('cancelled')
    expect(longWriteEnd({ kind: 'untag', outcome: 'failed' })).toBe('failed')
  })

  it('draws no bar and no time left, however long it runs', () => {
    expect(longWriteBar(take(1200, 4300), 9_000)).toBe(false)
    expect(longWriteText(take(1200, 45_901), 30_000)).toBe('Taking in 1,200 of 45,901 nodes from Studio Mac…')
  })

  it('draws nothing for a take that ends under 0.3 s, or has less than 0.3 s to go when it could show', () => {
    const watch = new LongWriteWatch()
    expect(watch.hear(take(0, 0), 100)).toBeNull()
    expect(watch.hear(take(10, 100), 200)).toBeNull()
    expect(watch.hear(taken(100), 250)).toBeNull()
    // 0.3 s in with 0.1 s to go.
    expect(watch.hear(take(750, 1000, {}, 8), 1_300)).toBeNull()
    expect(watch.hear(taken(1000, {}), 1_400)).toBeNull()
  })

  it('shows from 0.3 s while it reads with no count, keeps its line as the count comes, and gives its end once', () => {
    const watch = new LongWriteWatch()
    expect(watch.hear(take(0, 0), 1_100)).toBeNull()
    expect(watch.hear(take(0, 0), 1_200)).toBeNull()
    expect(watch.hear(take(0, 0), 1_300)).toEqual(take(0, 0))
    expect(watch.hear(take(200, 4300), 2_000)).toEqual(take(200, 4300))
    expect(watch.hear(taken(4300), 3_000)).toEqual(taken(4300))
    expect(watch.hear(taken(4300), 3_100)).toBeNull()
  })

  // The window's one pill: a write of yours takes the line from a take, which
  // never takes it from you.
  it('shows a blocking write before a take, and the take’s line returns when the write ends', () => {
    const watch = new LongWriteWatch()
    for (const t of [1_100, 1_200, 1_300]) watch.hear(take(100, 4300), t)
    expect(watch.hear(take(900, 4300), 1_400)).toEqual(take(900, 4300))
    // Your write starts, and shows once it has run 0.3 s: its line replaces the take's.
    expect(watch.hear(at(1, 10, 1000), 2_000)).toEqual(take(900, 4300))
    expect(watch.hear(at(1, 20, 1000), 2_100)).toEqual(take(900, 4300))
    expect(watch.hear(at(1, 40, 1000), 2_200)).toEqual(at(1, 40, 1000))
    expect(watch.ran).toBe(300)
    // The take reports meanwhile: the write keeps the line.
    expect(watch.hear(take(1000, 4300), 2_400)).toEqual(at(1, 40, 1000))
    // The write ends: its end is said, then the take's line returns with its next report.
    expect(watch.hear(at(1, 1000, 1000, true), 2_500)).toEqual(at(1, 1000, 1000, true))
    expect(watch.hear(take(1100, 4300), 2_600)).toEqual(take(1100, 4300))
  })

  it('keeps a write of yours on the line when a take starts and shows after it', () => {
    const watch = new LongWriteWatch()
    for (const t of [1_100, 1_200, 1_300]) watch.hear(at(1, 40, 1000), t)
    for (const t of [1_400, 1_500, 1_600]) watch.hear(take(100, 4300), t)
    // The take has run 0.3 s and shows in its own right, but the write holds the line.
    expect(watch.hear(take(200, 4300), 1_700)).toEqual(at(1, 40, 1000))
    expect(watch.ran).toBe(700)
  })

  it('does not give a take’s end while a write of yours shows: the window stays shut for the write', () => {
    const watch = new LongWriteWatch()
    for (const t of [1_100, 1_200, 1_300]) watch.hear(take(100, 4300), t)
    for (const t of [1_400, 1_500, 1_600, 1_700]) watch.hear(at(1, 40, 1000), t)
    expect(watch.hear(taken(4300), 1_800)).toEqual(at(1, 40, 1000))
    expect(watch.hear(at(1, 1000, 1000, true), 2_000)).toEqual(at(1, 1000, 1000, true))
    // And nothing of the take is left to return.
    expect(watch.hear(at(2, 1, 1000), 3_000)).toBeNull()
  })
})

// Backlog #1901: files picked from a folder a sync service keeps online only download as they are read.
describe('the quiet line of files being attached', () => {
  const attach = (done: number, total: number, extra: Partial<LongWriteProgress> = {}): LongWriteProgress => ({
    ...at(-1, done, total, false, 'attach'),
    blocking: false,
    cancellable: false,
    ...extra,
  })

  it('counts the files, or names the one, and leaves at once when they are in', () => {
    expect(longWriteText(attach(0, 1))).toBe('Attaching 1 file…')
    expect(longWriteText(attach(1, 3))).toBe('Attaching 1 of 3 files…')
    expect(longWriteText(attach(3, 3, { ended: true, outcome: 'done' }))).toBe('Attached 3 files')
    expect(longWriteEnd(attach(3, 3, { ended: true, outcome: 'done' }))).toBe('done')
  })

  it('says they couldn’t be, and what to try, holding as a failure does', () => {
    expect(longWriteText(attach(0, 1, { ended: true, outcome: 'failed' }))).toBe('Couldn’t attach 1 file. If it isn’t downloaded yet, go online and try again.')
    expect(longWriteText(attach(1, 3, { ended: true, outcome: 'failed' }))).toBe(
      'Couldn’t attach 3 files. If they aren’t downloaded yet, go online and try again.',
    )
    expect(longWriteEnd(attach(0, 1, { ended: true, outcome: 'failed' }))).toBe('failed')
  })

  it('shows once it has run 0.3 s, however little is left', () => {
    const watch = new LongWriteWatch()
    expect(watch.hear(attach(0, 1), 1_000)).toBeNull()
    expect(watch.hear(attach(0, 1), 1_300)).toEqual(attach(0, 1))
  })
})
