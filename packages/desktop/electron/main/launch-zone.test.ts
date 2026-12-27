// The zone a launch opens in (docs/plans/home-time-zone.md; macedotavares/aleph-backlog#1423,
// docs/plans/files-kept-online-only.md): the settings file's, from the kept index while the file is as recorded, so
// one kept online only is neither read nor waited for; from the file itself where the index can't vouch for it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { launchZone } from './launch-zone.js'
import { recordIndexZone } from './org-file-state.js'
import { loadWorkspace } from './org-sync/load.js'
import { writeFolderText } from './org-sync/test-support.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless } from '../../test-support/dataless-files.js'
import { downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
/** Two zones that are not this computer's, so each answer says where it came from. */
const [FIRST, SECOND] = ['Asia/Tokyo', 'America/Lima', 'Europe/Oslo'].filter((zone) => zone !== hostTimeZone()) as [string, string]

let root: string
let dir: string
let folder: string
let settings: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-launch-zone-'))
  dir = join(root, 'index')
  folder = join(root, 'workspace')
  settings = join(folder, '.aleph', 'settings.json')
  mkdirSync(join(folder, '.aleph'), { recursive: true })
  writeFolderText(folder, `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}`)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  forgetDataless()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** The settings file recording `zone`, at a time of whole seconds. */
function put(zone: string, second = 0): void {
  writeFileSync(settings, `{\n  "timeZone": "${zone}"\n}\n`)
  utimesSync(settings, new Date(Date.UTC(2026, 9, 7, 9, 0, second)), new Date(Date.UTC(2026, 9, 7, 9, 0, second)))
}
/** The folder opened, `last` run on its index, and closed. The index says it was read in `SECOND`. */
function opened(last: (db: Database) => void = () => {}): void {
  const result = openWorkspaceIndex(dir, folder, {
    load: (db, content, trash) => {
      loadWorkspace(db, content, { trash })
    },
    loadVersion: 'load:1',
    zone: hostTimeZone(),
  })
  if (!result.ok) throw result.error
  recordIndexZone(result.db, SECOND)
  last(result.db)
  result.db.close()
}

describe('the zone a launch opens in', () => {
  it('is the settings file’s with the file online only as recorded: neither read nor asked for', async () => {
    put(FIRST)
    opened()
    evictBytes(settings)
    expect(launchZone(folder, dir)).toBe(FIRST)
    await Promise.resolve()
    expect(downloadReads(settings)).toBe(0)
    expect(downloadByReading).not.toHaveBeenCalled()
  })

  it('is the file’s where it changed since it was recorded', () => {
    put(FIRST)
    opened()
    const third = present(['Asia/Tokyo', 'America/Lima', 'Europe/Oslo', 'Africa/Cairo'].find((zone) => zone !== FIRST && zone !== SECOND))
    put(third, 1)
    expect(launchZone(folder, dir)).toBe(third)
  })

  it('is the file’s where the index’s settings moved ahead of it', () => {
    put(FIRST)
    opened((db) => {
      db.prepare('UPDATE workspace_settings SET value = ? WHERE key = ?').run(JSON.stringify(SECOND), '["timeZone"]')
    })
    expect(launchZone(folder, dir)).toBe(FIRST)
  })

  it('is the kept index’s with the file changed and online only, and with none recorded; else the computer’s', () => {
    put(FIRST)
    opened()
    makeDataless(settings, `{\n  "timeZone": "Africa/Cairo"\n}\n`)
    expect(launchZone(folder, dir)).toBe(SECOND)
    expect(downloadReads(settings)).toBe(0)
    forgetDataless()
    writeFileSync(settings, '{}\n')
    expect(launchZone(folder, dir)).toBe(SECOND)
    expect(launchZone(folder, join(root, 'none'))).toBe(hostTimeZone())
  })
})
