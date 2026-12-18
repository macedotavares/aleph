// The two channels Aleph runs in (docs/plans/test-releases.md, Two channels).
//
//   release  the signed build a person installs from Aleph.dmg: shown as
//            "Aleph", bundle id com.aleph.desktop, data in Application
//            Support/Aleph, updates itself, owns aleph:// links.
//   dev      every other build (`pnpm dev`, `pnpm package`, the e2e runs): shown
//            as "Aleph Dev", bundle id com.aleph.desktop.dev, data in
//            Application Support/Aleph Dev, no updater, no aleph:// links.
//
// The build files carry the channel: electron-builder.release.yml writes
// `alephChannel: release` into the bundle's package.json (`extraMetadata`), and
// anything else carries none. Both channels' files are still called Aleph.app
// and Contents/MacOS/Aleph, so every build recipe keeps its paths. The two
// never share a data folder, so a release copy can't migrate the data the dev
// build holds, and both can run at once.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const RELEASE_NAME = 'Aleph'
export const DEV_NAME = 'Aleph Dev'

/** The bundle's package.json, or null where there is none (an unpackaged run). */
export function readBundleMeta(appPath: string): unknown {
  try {
    return JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8'))
  } catch {
    // why: an unreadable file is a dev build; the channel is release only when the bundle says so.
    return null
  }
}

/** The name Aleph runs under: the release's only for a packaged build marked as the release. */
export function appName(packaged: boolean, meta: unknown): string {
  const marked = typeof meta === 'object' && meta !== null && (meta as { alephChannel?: unknown }).alephChannel === 'release'
  return packaged && marked ? RELEASE_NAME : DEV_NAME
}

/** Whether a name set by `appName` is the release channel's. */
export const isReleaseName = (name: string): boolean => name === RELEASE_NAME
