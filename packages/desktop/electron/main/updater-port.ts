// The real updater behind `UpdaterPort` (./updates.ts): electron-updater,
// reading the releases repository `electron-builder.yml`'s `publish` names.
// Only a packaged build opens it; a build the e2e runs drive (`ALEPH_UPDATES=0`)
// and a dev build leave it off.

import { app } from 'electron'
import electronUpdater from 'electron-updater'
import { isReleaseName } from './channel.js'
import type { UpdaterHandlers, UpdaterPort } from './updates.js'

/** Whether this build can update itself: only the release channel, which the releases repository's builds are. */
export function canUpdate(): boolean {
  return app.isPackaged && isReleaseName(app.getName()) && process.env['ALEPH_UPDATES'] !== '0'
}

export function electronUpdaterPort(): UpdaterPort {
  const { autoUpdater } = electronUpdater
  // The person decides when to restart; a build already downloaded installs at the next quit as well.
  autoUpdater.autoInstallOnAppQuit = true
  // Never offer an older build: migrations are forward-only (rule 6), so a workspace
  // a newer build opened may not open in an older one.
  autoUpdater.allowDowngrade = false
  autoUpdater.allowPrerelease = false
  return {
    subscribe(h: UpdaterHandlers) {
      autoUpdater.on('update-available', (info) => {
        h.found(info.version)
      })
      autoUpdater.on('update-not-available', () => {
        h.none()
      })
      autoUpdater.on('download-progress', (p) => {
        h.progress(p.percent)
      })
      autoUpdater.on('update-downloaded', (info) => {
        h.downloaded(info.version)
      })
      autoUpdater.on('error', (err) => {
        h.failed(err)
      })
    },
    setAutoDownload(on) {
      autoUpdater.autoDownload = on
    },
    check: () => autoUpdater.checkForUpdates(),
    download: () => autoUpdater.downloadUpdate(),
    install: () => {
      autoUpdater.quitAndInstall(false, true)
    },
  }
}
