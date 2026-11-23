import { describe, expect, it } from 'vitest'
import type { LongWriteKind, LongWriteProgress } from '@aleph/shared'
import { LongWriteWatch, longWriteText } from './useLongWrite.js'

const at = (id: number, done: number, total: number, ended = false, kind: LongWriteKind = 'untag'): LongWriteProgress => ({ id, kind, done, total, ended })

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
    expect(line('outside', 412, 1465)).toBe('Reading 412 of 1,465 nodes changed outside Aleph…')
    expect(line('add', 0, 1)).toBe('Adding 0 of 1 node…')
  })

  it('says a reload from outside is reading while it has no count yet', () => {
    expect(longWriteText({ kind: 'outside', done: 0, total: 0 })).toBe('Reading what changed outside Aleph…')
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
    // Its end is given once, with its whole count, for the line to say as it leaves.
    expect(watch.hear(at(1, 5110, 5110, true), 5_010)).toEqual(at(1, 5110, 5110, true))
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
    expect(longWriteText(shown!)).toBe('Reading what changed outside Aleph…')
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
