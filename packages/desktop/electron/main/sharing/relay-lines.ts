// This computer's lines to the relays its shared nodes go through, one for each address (`relay-client.ts`), with the
// limits each relay named and whoever waits for its welcome. The service says what follows from a line that comes up,
// drops or finds that the relay is another version's.

import type { RelayApart, RelayHello, RelayLimits } from '@aleph/shared'
import { relayClient, timer, welcomedWithin, type Dial, type RelayClient, type RelayEvent, type Wait } from './relay-client.js'

/** How long a share, or a window's question, gives the relay to welcome this computer. */
export const REACH_MS = 4000

/** What the service does for its lines. */
export interface LinesHost {
  dial?: Dial
  wait?: Wait
  hello: (challenge: string, relay: string) => Promise<RelayHello | null>
  on: (relay: string, event: RelayEvent) => void
  /** The relay welcomed this computer. */
  up: (relay: string) => void
  down: () => void
  /** The relay and this Aleph were found to share no version of their messages. */
  apart: () => void
  stranded: () => void
  /** Whether a window asks whether `relay` answers. */
  asked: (relay: string) => boolean
}

/** One line, what the relay said its limits are, and who waits for its welcome. */
interface HeldLine {
  client: RelayClient
  limits: RelayLimits | null
  welcomed: Set<() => void>
}

export class RelayLines {
  private readonly held = new Map<string, HeldLine>()

  constructor(private readonly host: LinesHost) {}

  /** The line to `relay`, made at the first call and started by whoever needs it. */
  to(relay: string): RelayClient {
    return this.line(relay).client
  }

  private line(relay: string): HeldLine {
    const had = this.held.get(relay)
    if (had !== undefined) return had
    const { host } = this
    const tellWaiting = (): void => {
      for (const then of [...line.welcomed]) then()
    }
    const line: HeldLine = {
      limits: null,
      welcomed: new Set(),
      client: relayClient({
        url: relay,
        ...(host.dial === undefined ? {} : { dial: host.dial }),
        ...(host.wait === undefined ? {} : { wait: host.wait }),
        hello: (challenge) => host.hello(challenge, relay),
        on: (event) => {
          host.on(relay, event)
        },
        up: (limits) => {
          line.limits = limits
          tellWaiting()
          host.up(relay)
        },
        down: host.down,
        apart: () => {
          tellWaiting()
          host.apart()
        },
        stranded: host.stranded,
        waiting: () => line.welcomed.size > 0 || host.asked(relay),
      }),
    }
    this.held.set(relay, line)
    return line
  }

  all(): RelayClient[] {
    return [...this.held.values()].map(({ client }) => client)
  }

  limits(relay: string): RelayLimits | null {
    return this.held.get(relay)?.limits ?? null
  }

  online(relay: string): boolean {
    return this.held.get(relay)?.client.online ?? false
  }

  /** The side that has to be updated before the line to `relay` can go on, null while nothing says so. */
  apart(relay: string): RelayApart | null {
    return this.held.get(relay)?.client.apart ?? null
  }

  /** Whether `relay` welcomes this computer within `REACH_MS`: at once when its line is up. */
  reached(relay: string): Promise<boolean> {
    const { client, welcomed } = this.line(relay)
    return welcomedWithin(client, welcomed, this.host.wait ?? timer, REACH_MS)
  }

  /** Why `relay` didn't welcome this computer: the side that is behind, or nothing more than that it can't be reached. */
  whyAway(relay: string): RelayApart | 'unreachable' {
    return this.apart(relay) ?? 'unreachable'
  }

  /** Closes the line to `relay` for good. */
  stop(relay: string): void {
    this.held.get(relay)?.client.stop()
    this.held.delete(relay)
  }

  stopAll(): void {
    for (const client of this.all()) client.stop()
    this.held.clear()
  }
}
