// The changes of this computer's own that wait for the relay, for the "not
// yet sent" mark (docs/plans/shared-node.md, step 8). Each window's update
// and each merge of another path's edits (D42) is one change, which waits
// until the relay acknowledged every operation it holds (`node-send.ts`
// settles them as each record is acknowledged). The count the windows read
// is none until the oldest change has waited `UNSENT_SHOWS_MS`, whether the
// line is down or the relay is slow, so a change the relay takes in time
// tells no window anything; after that, the windows are told each time the
// count moves.

import type { Wait } from './relay-client.js'

/** How long a change waits for the relay before the windows show it as not yet sent, in milliseconds (step 8's table). */
export const UNSENT_SHOWS_MS = 2000

/** For each Loro peer, the counter past the last operation: what the document holds, or what the relay acknowledged. */
type Counters = Readonly<Record<string, number>> | ReadonlyMap<string, number>

const counterOf = (counters: Counters, peer: string): number =>
  (counters instanceof Map ? (counters as ReadonlyMap<string, number>).get(peer) : (counters as Readonly<Record<string, number>>)[peer]) ?? 0

/** A change that waits: for each peer it holds operations of, the counter past its last one, when it was taken, and whether it has waited its time. */
interface Change {
  ends: ReadonlyMap<string, number>
  at: number
  due: boolean
}

/** What the count reads of the node that holds it. */
export interface UnsentHost {
  clock: () => number
  wait: Wait
  /** The count the windows read moved. */
  moved: () => void
}

/** A node's changes that wait for the relay, oldest first. */
export class UnsentChanges {
  private changes: Change[] = []
  private told = 0
  private timer: { change: Change; cancel: () => void } | null = null
  private stopped = false

  constructor(private readonly host: UnsentHost) {}

  /**
   * A change taken into the document, holding operations of `peers`: it waits
   * until the relay acknowledged all of them. `counters` is the document's
   * now, `acked` what the relay acknowledged of each peer.
   */
  note(peers: readonly string[], counters: Counters, acked: Counters): void {
    const ends = new Map(peers.map((peer): [string, number] => [peer, counterOf(counters, peer)]))
    if (this.stopped || [...ends].every(([peer, end]) => counterOf(acked, peer) >= end)) return
    this.changes.push({ ends, at: this.host.clock(), due: false })
    this.tell()
  }

  /** Takes off the changes whose operations the relay has all acknowledged (`acked`). */
  settle(acked: Counters): void {
    if (this.changes.length === 0) return
    this.changes = this.changes.filter((change) => [...change.ends].some(([peer, end]) => counterOf(acked, peer) < end))
    this.tell()
  }

  /** The changes the windows show as not yet sent: every one that waits, once the oldest has waited its time; none before. */
  count(): number {
    return this.changes[0]?.due === true ? this.changes.length : 0
  }

  /** No more changes are counted, and the timer is dropped: the node stopped. */
  stop(): void {
    this.stopped = true
    this.timer?.cancel()
    this.timer = null
    this.changes = []
  }

  /** Tells the windows when the count moved, and sets the timer for the moment the oldest change will have waited its time. */
  private tell(): void {
    const oldest = this.changes[0]
    if (this.timer !== null && this.timer.change !== oldest) {
      this.timer.cancel()
      this.timer = null
    }
    if (oldest !== undefined && !oldest.due && this.timer === null) {
      const timer = {
        change: oldest,
        cancel: this.host.wait(Math.max(0, oldest.at + UNSENT_SHOWS_MS - this.host.clock()), () => {
          if (this.timer !== timer) return
          this.timer = null
          oldest.due = true
          this.tell()
        }),
      }
      this.timer = timer
    }
    const count = this.count()
    if (count === this.told) return
    this.told = count
    this.host.moved()
  }
}
