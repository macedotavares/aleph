// A spec that builds a date from the runner's clock before the app starts, or
// reads the day the app makes, holds on every date except a run that crosses
// midnight between the two (docs/test-audit.md, EA11, EB6 and EC7). The app has
// no clock the harness can set, so a spec waits out the minutes around
// midnight before it reads its day: the runner's clock and the app's then name
// one day for the whole spec.

/** How long a spec file may run, with room to spare: the longest takes a minute. */
export const MIDNIGHT_MARGIN_MS = 240_000

/** How long to wait from `now` so that the next `marginMs` hold no midnight: none, or until just past it. */
export function waitBeforeMidnight(now: Date, marginMs = MIDNIGHT_MARGIN_MS): number {
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  const left = midnight.getTime() - now.getTime()
  return left < marginMs ? left + 5_000 : 0
}

/** Resolves when the next four minutes hold no local midnight: at once on almost every run. */
export async function awayFromMidnight(): Promise<void> {
  const wait = waitBeforeMidnight(new Date())
  if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait))
}
