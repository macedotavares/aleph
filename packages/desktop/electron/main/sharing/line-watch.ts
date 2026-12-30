// What the system says of this computer's line out, told to the relay lines:
// a wake from sleep dials them at once, and so does the network's return.
// Electron has an event for the first (`system-signals.ts`) and none for the
// second, so the system is asked whether it has a network every 5 s, only
// while a line is down with a request waiting. A wake is also told to whoever
// waits for an instance, with no line of their own to wake (`inbox.ts`).

import type { RelayClient, Wait } from './relay-client.js'

/** How often the system is asked whether it has a network. */
export const NETWORK_ASK_MS = 5000

export interface SystemSignals {
  /** Calls `then` each time the computer wakes from sleep. */
  onWake: (then: () => void) => void
  /** Whether the system has a network now. */
  online: () => boolean
}

/** A relay line, as the watch reads and tells one. */
export type WatchedLine = Pick<RelayClient, 'online' | 'stranded' | 'wake'>

export class LineWatch {
  private cancel: (() => void) | null = null
  /** Whether the system had a network at the last ask. */
  private had = true
  private stopped = false

  constructor(
    private readonly system: SystemSignals,
    private readonly lines: () => readonly WatchedLine[],
    private readonly wait: Wait,
    woke?: () => void,
  ) {
    system.onWake(() => {
      if (this.stopped) return
      for (const line of this.lines()) line.wake()
      woke?.()
    })
  }

  /** A line is down with a request waiting: the system is asked until none is. */
  stranded(): void {
    if (this.stopped || this.cancel !== null) return
    this.had = this.system.online()
    this.askLater()
  }

  private askLater(): void {
    this.cancel = this.wait(NETWORK_ASK_MS, () => {
      this.cancel = null
      if (!this.lines().some((line) => line.stranded)) return
      const has = this.system.online()
      // A network that came back may carry any line that is down, the ones with nothing to send too.
      if (has && !this.had) for (const line of this.lines()) if (!line.online) line.wake()
      this.had = has
      this.askLater()
    })
  }

  stop(): void {
    this.stopped = true
    this.cancel?.()
    this.cancel = null
  }
}
