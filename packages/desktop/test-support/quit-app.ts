// The test harnesses' quit (e2e and the efficiency audit's probes).
//
// Playwright's `ElectronApplication.close()` sends `app.quit()` through the
// inspector, and Node runs an inspector message as an interrupt inside
// whatever JavaScript the main process is running. A save reading rows
// runs JavaScript inside its statement (better-sqlite3 builds each row in
// it), so a quit landing there ran `before-quit` mid-statement: the
// session's final save and the catch-up found the connection busy
// ("This database connection is busy executing a query"; the Library
// filter's probe at 56,000 blocks, 2026-11-25). Cmd+Q, the Dock and SIGTERM
// reach the quit between turns. `quitApp` asks for it the same way: the
// call through the inspector only schedules the quit.
//
// `quit-app.test.ts` holds both: the inspector's call landing inside a
// statement, and this quit landing on a turn of its own.

import type { ChildProcess } from 'node:child_process'
import type { ElectronApplication } from 'playwright'

/** What the harness evaluates in the app's main process: the quit, on a turn of its own. */
export const quitInApp = ({ app }: { app: { quit(): void } }): void => {
  setImmediate(() => {
    app.quit()
  })
}

/** The app's process; null once Playwright let go of it, where asking throws. */
function processOf(app: ElectronApplication): ChildProcess | null {
  try {
    return app.process()
  } catch {
    return null
  }
}

/** Quit the app between turns, as a person's quit does, and wait for its process to end. */
export async function quitApp(app: ElectronApplication): Promise<void> {
  const child = processOf(app)
  // An app quit already: Playwright let go of it.
  if (child === null) return
  const ended = new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve()
    else
      child.once('exit', () => {
        resolve()
      })
  })
  await app.evaluate(quitInApp).catch(() => {})
  await ended
  // Playwright's side of the connection, closed after the process.
  await app.close().catch(() => {})
}
