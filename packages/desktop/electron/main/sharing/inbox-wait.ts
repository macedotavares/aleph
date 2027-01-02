// This person's wait at their own instance (docs/formats/instance-api.md,
// Waiting for a change): one request kept open, which the instance answers
// the moment their inbox changes, so a node shared with them shows within a
// second or two, with Network closed and nothing else shared. The wait carries
// no invitation: its answer is a reason to read the inbox (`inbox-reader.ts`),
// which stays the one place an invitation is checked and opened.
//
// One wait at a time, while this person goes by a handle at their instance.
// Each answer names the inbox's mark, and the next wait names it back, so an
// invitation that lands between two waits makes the next one answer at once. A
// wait that fails is tried again after 15 seconds, then at twice that each
// time, up to five minutes. An instance that doesn't know the route answers
// `not-found`, and the reader's own pace stands alone until the next start or
// wake asks the route again. A wake gives up the wait in hand, whose line most
// likely died in the sleep, and opens another.
//
// Making a wait again reads a few small files about every 25 seconds. That runs
// as `inbox-wait`, which an efficiency probe doesn't wait on (`AUDIT_TICKS`). A
// read of the inbox that a wait leads to is work of its own, outside it.

import { MOST_INBOX_WAIT_SECONDS, type PublicKeyHex } from '@aleph/shared'
import { auditScope } from '../audit.js'
import type { Actor } from '../identity/actor.js'
import { clientFor } from '../published/client.js'
import type { Wait } from './relay-client.js'

/** How long the client gives a wait: the longest an instance may hold one, and time for the network. */
const WAIT_TIMEOUT_MS = MOST_INBOX_WAIT_SECONDS * 1000 + 15_000
/** How long after a wait that failed the next one is tried, at first, and at most. */
const AWAY_FIRST_MS = 15_000
const AWAY_MOST_MS = 5 * 60_000
/** The least time between two reads a wait leads to, so an instance that answers `changed` again and again is read once a second at most. */
const LEAST_BETWEEN_READS_MS = 1000

export interface WaitHost {
  actor: Pick<Actor, 'person' | 'inboxRead'>
  /** This person's instance, and whether they go by a handle there: someone with none has no inbox to wait on. */
  home: () => string
  held: () => boolean
  fetch: typeof fetch
  clock: () => number
  wait: Wait
  /** Reads the inbox, which the wait's answer says changed. */
  read: () => Promise<void>
  note: (what: string, code: string) => void
}

/** What one wait leads to: another at once, a try later, or none until something opens the waits again. */
type Next = 'again' | 'later' | 'end'

export class InboxWait {
  private running = false
  private stopped = false
  /** The wait on its way, given up at a wake and a stop. */
  private asking: AbortController | null = null
  private cancelLater: (() => void) | null = null
  /** Ends the pause before a read that follows another too soon, at a stop. */
  private cancelPause: (() => void) | null = null
  /** When a wait last led to a read, on the process's own clock. */
  private readAt = Number.NEGATIVE_INFINITY
  private awayMs = AWAY_FIRST_MS
  /** The mark the last answer named, with the instance it came from: a mark means nothing on another. */
  private mark: { domain: string; mark: number } | null = null
  /** The instance that answered it doesn't know the route, which is asked again at the next start or wake. */
  private absent: string | null = null

  constructor(private readonly host: WaitHost) {}

  /** Opens the waits, unless they run, wait to be tried again, or have nothing to wait on. */
  open(): void {
    if (this.stopped || this.running || this.cancelLater !== null) return
    if (!this.host.held() || this.absent === this.host.home()) return
    this.running = true
    void this.run().finally(() => {
      this.running = false
    })
  }

  /** The computer woke: the wait in hand is given up, an instance that lacked the route is asked it again, and a wait that failed is tried at once. */
  wake(): void {
    if (this.stopped) return
    this.absent = null
    this.awayMs = AWAY_FIRST_MS
    this.cancelLater?.()
    this.cancelLater = null
    this.asking?.abort()
    this.open()
  }

  stop(): void {
    this.stopped = true
    this.asking?.abort()
    this.cancelLater?.()
    this.cancelLater = null
    this.cancelPause?.()
  }

  private async run(): Promise<void> {
    let next: Next = 'again'
    while (next === 'again' && !this.stopped) {
      const domain = auditScope('inbox-wait', () => (this.host.held() ? this.host.home() : null))
      next = domain === null ? 'end' : await this.once(domain)
    }
    if (next === 'later') this.later()
  }

  /** The next wait after a time, which grows with each that fails. */
  private later(): void {
    if (this.stopped) return
    const after = this.awayMs
    this.awayMs = Math.min(this.awayMs * 2, AWAY_MOST_MS)
    this.cancelLater = this.host.wait(after, () => {
      this.cancelLater = null
      this.open()
    })
  }

  /** The inbox read for a wait that answered `changed`, a second after the last such read at the soonest. */
  private async readNow(): Promise<void> {
    const early = LEAST_BETWEEN_READS_MS - (performance.now() - this.readAt)
    if (early > 0) {
      await new Promise<void>((done) => {
        const cancel = this.host.wait(early, done)
        this.cancelPause = () => {
          cancel()
          done()
        }
      })
      this.cancelPause = null
    }
    if (this.stopped) return
    this.readAt = performance.now()
    await this.host.read()
  }

  /** One wait at `domain`, and what follows it. */
  private async once(domain: string): Promise<Next> {
    if (this.absent === domain) return 'end'
    const { host } = this
    const asking = new AbortController()
    this.asking = asking
    try {
      const body = await auditScope('inbox-wait', () => host.actor.inboxRead({ domain, at: host.clock() }))
      const after = this.mark?.domain === domain ? { query: { after: String(this.mark.mark) } } : {}
      const person: PublicKeyHex = host.actor.person
      const client = clientFor(domain, host.fetch, { timeoutMs: WAIT_TIMEOUT_MS })
      const answer = await client.waitInbox({ params: { person }, ...after, body, signal: asking.signal })
      // Given up by a wake, which wants a wait of its own, or by a stop, which wants none.
      if (asking.signal.aborted) return this.stopped ? 'end' : 'again'
      if (answer.ok) {
        this.awayMs = AWAY_FIRST_MS
        this.mark = { domain, mark: answer.value.mark }
        if (answer.value.result === 'changed') await this.readNow()
        return 'again'
      }
      if (answer.code === 'not-found' || answer.code === 'method-not-allowed') {
        // An instance from before the route: the reader's own pace stands alone.
        this.absent = domain
        return 'end'
      }
      // Someone who left the instance has no inbox there: the reader opens the waits again once a read finds one.
      if (answer.code === 'not-registered') return 'end'
      if (answer.code !== 'unreachable') host.note('inbox-wait', answer.code)
      return 'later'
    } catch (error) {
      // why: a key store that can't sign now, most likely, and the next try may find it open again.
      host.note('inbox-wait', error instanceof Error ? error.name : 'failed')
      return 'later'
    } finally {
      if (this.asking === asking) this.asking = null
    }
  }
}
