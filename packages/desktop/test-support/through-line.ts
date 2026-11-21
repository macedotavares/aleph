// A walk's writes as a large write of your own (EA15b part 3,
// docs/plans/ea15-the-budgets.md, `electron/main/services/write-line.ts`):
// the steps of one write through a write line, a slice a step, inside the
// one transaction the line holds open across ticks. `changed` runs after
// each slice, as the session asks for its save and sends its change set, so
// what a test keeps beside the index (the kept searches, lists, filters,
// counts and graph) takes each slice's change set before the write commits.
// The comparison a walk makes after a write then holds a large write to it.
import type { Database } from 'better-sqlite3'
import { WriteLine } from '../electron/main/services/write-line.js'

/** Which of a walk's steps go through the line: one in every ten. */
export const throughLineAt = (step: number): boolean => step % 10 === 0

/**
 * Runs `writes` as one large write, a step and a slice each. A write that
 * throws rolls the whole of it back and rejects: a walk whose refused
 * operations change nothing catches them in the write itself.
 * `ALEPH_WALK_PLAIN=1` runs the same writes with no line, each followed by
 * `changed`: it tells a failure of the line from one of the walk's sequence.
 */
export async function throughLine(db: Database, writes: ReadonlyArray<() => void>, changed: () => void): Promise<void> {
  if (process.env['ALEPH_WALK_PLAIN'] === '1') {
    for (const write of writes) {
      write()
      changed()
    }
    return
  }
  const line = new WriteLine({ ready: () => true, begin: () => {}, end: () => {}, changed, progress: () => {} }, { sliceMs: 0 })
  function* steps(): Generator<number, void, void> {
    let done = 0
    for (const write of writes) {
      write()
      yield ++done
    }
  }
  await line.long(db, { kind: 'change', total: writes.length, steps: steps() }, fn => fn())
}
