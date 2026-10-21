// Attention, for the activity log: the window's focus and blur, the system's
// idle time read while the window has focus, and the screen locking and the
// machine sleeping. The log turns the samples into idle stretches
// (`ActivityLog.idleSample`); this only hands them on.

import { powerMonitor, type BrowserWindow } from 'electron'
import type { ActivityLog } from './services/activity-log.js'
import { auditScope } from './audit.js'

/** How often idle time is read while the window has focus. */
const SAMPLE_MS = 5_000

let systemWatched = false

export function watchAttention(win: BrowserWindow, log: () => ActivityLog | null): void {
  let timer: NodeJS.Timeout | null = null
  const stop = () => {
    if (timer !== null) clearInterval(timer)
    timer = null
  }

  win.on('focus', () => {
    log()?.windowFocus(true)
    stop()
    timer = setInterval(() => auditScope('activity-sample', () => log()?.idleSample(powerMonitor.getSystemIdleTime())), SAMPLE_MS)
  })
  win.on('blur', () => {
    stop()
    log()?.windowFocus(false)
  })
  win.on('closed', stop)

  // Once for the app: they are the machine's, whichever window is open.
  if (systemWatched) return
  systemWatched = true
  powerMonitor.on('lock-screen', () => log()?.system('lock'))
  powerMonitor.on('unlock-screen', () => log()?.system('unlock'))
  powerMonitor.on('suspend', () => log()?.system('suspend'))
  powerMonitor.on('resume', () => log()?.system('resume'))
}
