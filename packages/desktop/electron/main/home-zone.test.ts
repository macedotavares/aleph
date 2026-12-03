// The files' times in the workspace's home zone (docs/plans/home-time-zone.md):
// a workspace written in Lisbon, opened with the Mac on Cape Verde time,
// writes its files back as they were; an index read in another zone is read
// again; a folder that records no zone takes the Mac's.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { namedByLayout } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { loadWorkspace } from './org-sync/load.js'
import { markIndexDirty, readIndexZone, readOrgFileRecords } from './org-file-state.js'
import { openWorkspaceIndex, writeWorkspaceFiles, type OpenOptions } from './open-workspace.js'
import { updateBlock } from './services/blocks.js'
import { trashBlock } from './services/trash.js'
import { reloadByHeading } from './org-sync/reload.js'
import { renderFiles } from './org-sync/file-scope.js'
import { renderFolder } from './org-sync/sync.js'
import { writeFolderText } from './org-sync/test-support.js'
import { listOrgFiles, readOrgTexts } from './workspace-folder.js'
import { homeTimeZone, settingsPath, writeWorkspaceSettings } from './workspace-settings.js'

const LISBON = 'Europe/Lisbon'
const CAPE_VERDE = 'Atlantic/Cape_Verde'
const MEETING = '3c6f1a52-5f43-4e0a-9d4b-2b1f0c8f2a10'
const PAGE = '4d7a2b63-6a54-4f1b-8e5c-3c2a1d9f3b21'

/** 10:00 on 15 September in Lisbon (UTC+1), 08:00 in Cape Verde (UTC−1). */
const MEETING_AT = Date.UTC(2026, 8, 15, 9, 0)

// A row with each time the files hold, and a Library page made at 00:30 on
// 1 November in Lisbon, 23:30 on 31 October in Cape Verde.
const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-09-01 Tue 09:00]
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-09-01 Tue 09:00]
:END:
*** DONE Meeting with Ana
CLOSED: [2026-09-15 Tue 11:30]
:PROPERTIES:
:ID: ${MEETING}
:CREATED: [2026-09-15 Tue 10:00]
:UPDATED: [2026-09-15 Tue 11:30]
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: [2026-09-01 Tue 09:00]
:END:
*** A page made at half past midnight
:PROPERTIES:
:ID: ${PAGE}
:CREATED: [2026-11-01 Sun 00:30]
:END:
`

const was = process.env['TZ']
beforeEach(() => {
  process.env['TZ'] = CAPE_VERDE
  // The computer on Cape Verde time, an hour behind Lisbon's in November and two in September, as Date and Intl
  // read it. A TZ that did not take fails here: a case could pass on a computer whose zone gives Lisbon's offset at
  // the moment it holds, holding nothing (MD5, docs/test-audit.md).
  expect({ offset: new Date(Date.UTC(2026, 10, 4, 17, 30)).getTimezoneOffset(), zone: hostTimeZone() }).toEqual({ offset: 60, zone: CAPE_VERDE })
})
afterEach(() => {
  if (was === undefined) delete process.env['TZ']
  else process.env['TZ'] = was
})

function withFolder<T>(fn: (root: string, folder: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-home-zone-'))
  try {
    const folder = join(root, 'w')
    writeFolderText(folder, ORG, LISBON)
    return fn(root, folder)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function options(zone: string): OpenOptions {
  return {
    load: (db, content, trash) => loadWorkspace(db, content, { trash, zone }),
    reload: (db, before, after) => reloadByHeading(db, before, after),
    loadVersion: 'b',
    zone,
  }
}

function open(index: string, folder: string, zone: string) {
  const opened = openWorkspaceIndex(index, folder, options(zone))
  if (!opened.ok) throw opened.error
  return opened
}

/** The folder's org files, by path. */
function filesOf(folder: string): Map<string, string> {
  return readOrgTexts(folder, [...listOrgFiles(folder).keys()].filter(namedByLayout))
}

const times = (db: ReturnType<typeof open>['db'], id: string) =>
  db.prepare('SELECT created_at, updated_at, closed_at FROM blocks WHERE id = ?').get(id) as {
    created_at: number
    updated_at: number
    closed_at: number | null
  }

describe('a workspace written in Lisbon, opened on Cape Verde time', () => {
  it('reads each time as the moment Lisbon\'s clock wrote, and writes the files back unchanged', () => {
    withFolder((root, folder) => {
      const before = filesOf(folder)
      expect([...before.keys()]).toContain('library/2026-11.org')
      const opened = open(join(root, 'index'), folder, LISBON)
      expect(opened.path).toBe('rebuilt')
      expect(readIndexZone(opened.db)).toBe(LISBON)
      expect(times(opened.db, MEETING)).toEqual({
        created_at: MEETING_AT,
        updated_at: MEETING_AT + 90 * 60_000,
        closed_at: MEETING_AT + 90 * 60_000,
      })
      // The files holding the times stand as written. (The anchors the source
      // lacks are made, and the Library's own file, which says nothing, goes.)
      const found = filesOf(folder)
      for (const path of ['home.org', 'library/2026-11.org']) expect(found.get(path), path).toBe(before.get(path))
      // Rendered alone, as the idle check renders it, a month's file finds its
      // pages by Lisbon's months too.
      const full = renderFolder(opened.db).files
      const alone = renderFiles(opened.db, ['library/2026-11.org', 'library/2026-10.org'])
      expect(alone?.get('library/2026-11.org')).toBe(full.get('library/2026-11.org'))
      expect(alone?.get('library/2026-10.org') ?? null).toBe(full.get('library/2026-10.org') ?? null)

      // An edit writes its own row's time, and leaves every other as it was.
      updateBlock({ db: opened.db, requestOrgSync: () => markIndexDirty(opened.db) }, MEETING, 'Meeting with Ana and Rui', null, { at: Date.UTC(2026, 10, 4, 17, 0) })
      writeWorkspaceFiles(opened.db, folder, join(root, 'index'), 'b', Date.now(), readOrgFileRecords(opened.db), false)
      opened.db.close()
      const after = filesOf(folder)
      expect(after.get('home.org')).toContain(':UPDATED: [2026-11-04 Wed 17:00]')
      expect(after.get('home.org')).toContain(':CREATED: [2026-09-15 Tue 10:00]')
      expect(after.get('library/2026-11.org')).toBe(before.get('library/2026-11.org'))
    })
  })

  it('reads again an index that read the files in another zone, keeping an edit it held unsaved', () => {
    withFolder((root, folder) => {
      const index = join(root, 'index')
      // Read in Cape Verde time, as the build before this one read showoff on 2026-11-04.
      const first = open(index, folder, CAPE_VERDE)
      expect(times(first.db, MEETING).created_at).toBe(MEETING_AT + 2 * 3_600_000)
      // An edit the files don't have yet: Aleph stopped within a second of it.
      updateBlock({ db: first.db, requestOrgSync: () => markIndexDirty(first.db) }, MEETING, 'Meeting with Ana and Rui', null)
      markIndexDirty(first.db)
      first.db.close()
      const before = filesOf(folder)

      const again = open(index, folder, LISBON)
      expect(again.path).toBe('rebuilt')
      expect(readIndexZone(again.db)).toBe(LISBON)
      expect(times(again.db, MEETING).created_at).toBe(MEETING_AT)
      expect(again.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(MEETING)).toBe('Meeting with Ana and Rui')
      again.db.close()
      // The files hold the edit, and every time as it was written.
      const after = filesOf(folder)
      expect(after.get('home.org')).toContain('Meeting with Ana and Rui')
      expect(after.get('home.org')).toContain(':CREATED: [2026-09-15 Tue 10:00]')
      expect(after.get('library/2026-11.org')).toBe(before.get('library/2026-11.org'))

      const kept = open(index, folder, LISBON)
      expect(kept.path).toBe('kept')
      kept.db.close()
    })
  })
})

describe('the times a session writes and reads, on Cape Verde time', () => {
  it('writes a row trashed at 16:30 in Cape Verde as 17:30, Lisbon\'s clock', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 10, 4, 17, 30))
    try {
      withFolder((root, folder) => {
        const opened = open(join(root, 'index'), folder, LISBON)
        trashBlock({ db: opened.db, requestOrgSync: () => markIndexDirty(opened.db) }, MEETING)
        writeWorkspaceFiles(opened.db, folder, join(root, 'index'), 'b', Date.now(), readOrgFileRecords(opened.db), false)
        opened.db.close()
        expect(readFileSync(join(folder, '.aleph', 'trash.org'), 'utf8')).toContain(':TRASHED: [2026-11-04 Wed 17:30]')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads a file changed while Aleph was closed in Lisbon\'s time, by heading', () => {
    withFolder((root, folder) => {
      const index = join(root, 'index')
      open(index, folder, LISBON).db.close()
      const home = join(folder, 'home.org')
      writeFileSync(home, readFileSync(home, 'utf8').replace(':CREATED: [2026-09-15 Tue 10:00]', ':CREATED: [2026-09-15 Tue 11:00]'))
      const again = open(index, folder, LISBON)
      expect(again.path).toBe('reloaded')
      expect(times(again.db, MEETING).created_at).toBe(MEETING_AT + 3_600_000)
      again.db.close()
      expect(readFileSync(home, 'utf8')).toContain(':CREATED: [2026-09-15 Tue 11:00]')
    })
  })
})

describe('the home zone in the settings', () => {
  it('takes the Mac\'s for a folder that records none, and keeps one recorded', () => {
    withFolder((_root, folder) => {
      expect(existsSync(settingsPath(folder))).toBe(false)
      // The computer's zone as Intl reads it: Node takes a TZ set at run time
      // only until something has read the zone, so another test file in the
      // same worker could leave it Lisbon's. What's recorded is what was read.
      const host = hostTimeZone()
      expect(homeTimeZone(folder)).toBe(host)
      expect(JSON.parse(readFileSync(settingsPath(folder), 'utf8'))).toEqual({ timeZone: host })
      writeWorkspaceSettings(folder, { timeZone: LISBON })
      expect(homeTimeZone(folder)).toBe(LISBON)
    })
  })
})
