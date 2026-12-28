// What Electron tells the main process of this computer's line out, for the
// relay lines (`sharing/line-watch.ts`): the sharing folder imports no
// Electron of its own.

import { app, net, powerMonitor } from 'electron'
import type { SystemSignals } from './sharing/line-watch.js'

export const systemSignals: SystemSignals = {
  onWake: (then) => {
    // `powerMonitor` can't be used until the app is ready, and the sharing service is made before.
    void app.whenReady().then(() => {
      powerMonitor.on('resume', then)
    })
  },
  online: () => net.isOnline(),
}
