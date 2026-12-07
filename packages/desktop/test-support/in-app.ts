// What the efficiency probes do inside the app (audit/take.spec.ts,
// audit/seed-and-rejoin.spec.ts): record the main process's holds, and call
// a channel through the window's bridge as the window does. The globals they
// reach are read with `Reflect`, as the e2e specs read theirs.

import type { ElectronApplication, Page } from 'playwright'

/** A hold of the main process: when it ended (ms since the epoch), and how long it held. */
export interface Hold {
  at: number
  ms: number
}

/** From now on, each gap past 20 ms in a 5 ms timer of the main process, kept with the time it ended (`takeHolds`). */
export async function recordHolds(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    let holds: Hold[] = []
    let last = performance.now()
    setInterval(() => {
      const now = performance.now()
      const gap = now - last - 5
      last = now
      if (gap > 20) holds.push({ at: Date.now(), ms: Math.round(gap) })
    }, 5)
    Reflect.set(globalThis, '__probeHolds', {
      take(): Hold[] {
        const out = holds
        holds = []
        return out
      },
    })
  })
}

/** The holds recorded since the last take; the record starts again empty. */
export function takeHolds(app: ElectronApplication): Promise<Hold[]> {
  return app.evaluate(() => (Reflect.get(globalThis, '__probeHolds') as { take(): Hold[] }).take())
}

/** A call through the window's bridge, `aleph.invoke`, as the window makes it. */
export function invokeIn<T>(page: Page, channel: string, args?: Record<string, unknown>): Promise<T> {
  return page.evaluate(
    ([c, a]) => (Reflect.get(globalThis, 'aleph') as { invoke(channel: string, args?: Record<string, unknown>): Promise<unknown> }).invoke(c, a),
    [channel, args] as const,
  ) as Promise<T>
}
