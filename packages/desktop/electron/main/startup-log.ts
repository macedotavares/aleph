// What went wrong at the last launch or open that failed, written down: a
// packaged app's output goes nowhere. One file in app data, the last failure
// replacing the one before; the failure card's `Show the log` shows it in
// the file manager (EA15d, docs/plans/ea15d-waiting-screens.md, §4.1).

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const STARTUP_ERROR_LOG = 'startup-error.log'

/** `detail` into the log in `appDataDir`, in place of the last; a write that fails is let go. */
export function writeStartupError(appDataDir: string, detail: string): void {
  try {
    writeFileSync(join(appDataDir, STARTUP_ERROR_LOG), `${detail}\n`)
  } catch {
    // why: the failure is in the console already, and nothing further can be tried.
  }
}
