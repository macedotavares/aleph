// What Aleph last wrote to each file (`LastWritten`), and which of those
// copies are the writer's render (EA15b, docs/plans/ea15-the-budgets.md,
// part 1): the text a save by heading starts a file from. And the files
// found changed (`changedFiles`), each read as bytes and hashed once
// (EA15b part 4, E49). And a landing's order, with a shared node's manifest
// beside its files (docs/plans/network-1-people.md, 1b.1, points 12 and 13).

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { namedByLayout, writtenMarkLine } from '@aleph/org'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blobId, type OrgFileRecord } from './org-file-state.js'
import {
  LastWritten,
  askAway,
  changedFiles,
  fetchKeptOnline,
  finishOrgWrite,
  holdsHome,
  listOrgFiles,
  landOrgFiles,
  listWholeFolder,
  placeholderAt,
  placeholderPaths,
  readFolderFile,
  readFolderFileAsync,
  readOrgTexts,
  recordOf,
  stageTextsSync,
  stamped,
  whereFileIs,
  withOnlineOnly,
  type FileMark,
} from './workspace-folder.js'
import { readEverything, refuseList, refuseReads, refuseStat } from '../../test-support/unreadable-files.js'
import { download, evict, placeholderOf } from '../../test-support/icloud-placeholders.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless } from '../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from './platform.js'
import { present } from '@aleph/shared'

// A place or a file that won't read for any user (`unreadable-files.ts`), for the unread cases (#1345), and a file
// whose bytes are online only (`dataless-files.ts`, #1399).
// And each rename into the folder `landed.folder` names, and each removal from it, written down in order: a landing's
// order. A stop falls before the step `landed.stopAt` counts, as a computer that stops there leaves the folder.
const landed = vi.hoisted(() => ({ folder: null as string | null, steps: [] as string[], stopAt: -1 }))
vi.mock('node:fs', async (original) => {
  const fs = (await import('../../test-support/dataless-files.js')).withDataless(
    (await import('../../test-support/unreadable-files.js')).withUnreadable(await original<typeof import('node:fs')>()),
  )
  const step = (path: unknown, mark: string): void => {
    if (landed.folder === null || typeof path !== 'string' || !path.startsWith(`${landed.folder}/`)) return
    if (landed.steps.length === landed.stopAt) throw new Error('the computer stopped here')
    landed.steps.push(`${mark}${path.slice(landed.folder.length + 1)}`)
  }
  return {
    ...fs,
    renameSync: (from: Parameters<typeof fs.renameSync>[0], to: Parameters<typeof fs.renameSync>[1]) => {
      step(to, '+')
      fs.renameSync(from, to)
    },
    rmSync: (path: Parameters<typeof fs.rmSync>[0], options?: Parameters<typeof fs.rmSync>[1]) => {
      step(path, '-')
      fs.rmSync(path, options)
    },
  }
})
vi.mock('node:fs/promises', async (original) =>
  (await import('../../test-support/dataless-files.js')).withDatalessPromises(await original<typeof import('node:fs/promises')>()),
)
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-last-written-'))
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
})

afterEach(() => {
  landed.folder = null
  landed.stopAt = -1
  readEverything()
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  rmSync(dir, { recursive: true, force: true })
})

/** What a save does with its copies (EA15b, part 1c): each staged beside the index, then placed. */
function placeRendered(copies: LastWritten, changes: Map<string, string | null>): void {
  const texts = new Map([...changes].flatMap(([path, text]) => (text === null ? [] : [[path, Buffer.from(text)] as const])))
  const staged = stageTextsSync(join(dir, 'org-write'), 'save', texts)
  copies.placeRendered(new Map([...changes].map(([path, text]) => [path, text === null ? null : present(staged.copies.get(path))])))
}

describe("a copy marked as the writer's render", () => {
  it('is one a save wrote, until any other write of it', () => {
    const copies = new LastWritten(join(dir, 'written'))
    placeRendered(copies, new Map([['home.org', 'A'], ['library/2026-10.org', 'B']]))
    expect(copies.rendered('home.org')).toBe('A')
    expect(copies.rendered('library/2026-10.org')).toBe('B')

    // A file as found outside Aleph, or another computer's.
    copies.write(new Map([['home.org', 'found']]))
    expect(copies.rendered('home.org')).toBeNull()
    expect(copies.read('home.org')).toBe('found')
    expect(copies.rendered('library/2026-10.org')).toBe('B')

    // Unmarked before a save writes the folder, marked again after.
    copies.unmark(['library/2026-10.org'])
    expect(copies.rendered('library/2026-10.org')).toBeNull()
    placeRendered(copies, new Map([['library/2026-10.org', 'C']]))
    expect(copies.rendered('library/2026-10.org')).toBe('C')

    // A file removed leaves no copy and no mark.
    placeRendered(copies, new Map([['library/2026-10.org', null]]))
    expect(copies.rendered('library/2026-10.org')).toBeNull()
    expect(copies.has('library/2026-10.org')).toBe(false)
  })

  // EA15b part 4: the jobs process staged the file as found (`found-job.ts`).
  it('takes a file as found from the copy staged of it, unmarked, reading no text', () => {
    const copies = new LastWritten(join(dir, 'written'))
    placeRendered(copies, new Map([['library/2026-10.org', 'B']]))
    const staged = join(dir, 'org-write', 'f1-0.copy.org')
    writeFileSync(staged, 'as found')
    copies.placeFound(new Map([['library/2026-10.org', staged]]))
    expect(copies.read('library/2026-10.org')).toBe('as found')
    expect(copies.rendered('library/2026-10.org')).toBeNull()
    expect(existsSync(staged)).toBe(false)
    // One in a folder the copies lack yet.
    const other = join(dir, 'org-write', 'f1-1.copy.org')
    writeFileSync(other, 'a new month')
    copies.placeFound(new Map([['calendar/2026-11.org', other]]))
    expect(copies.read('calendar/2026-11.org')).toBe('a new month')
    expect(new LastWritten(join(dir, 'written')).isRendered('calendar/2026-11.org')).toBe(false)
  })

  it('stays marked for the next session, and no copy taken from the folder is', () => {
    const root = join(dir, 'written')
    placeRendered(new LastWritten(root), new Map([['home.org', 'A'], ['tags.org', 'T']]))
    const next = new LastWritten(root)
    expect(next.rendered('home.org')).toBe('A')

    writeFileSync(join(dir, 'tags.org'), 'as found')
    next.copyFrom(dir, 'tags.org')
    expect(next.rendered('tags.org')).toBeNull()
    expect(next.read('tags.org')).toBe('as found')

    // Replaced whole, as an open writes them: none is marked.
    next.replaceAll(new Map([['home.org', 'D']]))
    expect(next.rendered('home.org')).toBeNull()
    expect(new LastWritten(root).rendered('home.org')).toBeNull()
  })
})

describe('a copy read as the folder last held it (#167)', () => {
  it('reads a copy whose text has the blob given, and none for another text or no copy', () => {
    const copies = new LastWritten(join(dir, 'written'))
    copies.write(new Map([['home.org', 'as the folder held it']]))
    expect(copies.readMatching('home.org', blobId('as the folder held it'))).toBe('as the folder held it')
    expect(copies.readMatching('home.org', blobId('another text'))).toBeNull()
    expect(copies.readMatching('tags.org', blobId('as the folder held it'))).toBeNull()
  })
})

describe('the files found changed, read as bytes and hashed once (E49)', () => {
  /** The folder's `home.org` written and recorded, as a save leaves it. */
  function recorded(text: string): Map<string, OrgFileRecord> {
    writeFileSync(join(dir, 'home.org'), text, 'utf8')
    return new Map([['home.org', recordOf(dir, 'home.org', text)]])
  }
  const every = () => true

  it('gives a changed file its text, its bytes and the blob of both', () => {
    const records = recorded('* Home\n')
    const text = '* Home\n* Café, typed in Emacs\n'
    writeFileSync(join(dir, 'home.org'), text, 'utf8')
    writeFileSync(join(dir, 'tags.org'), '* Tags\n', 'utf8')
    const blobs = new Map<string, string>()
    const found = new Map<string, Uint8Array>()
    const same: string[] = []
    const changed = changedFiles(dir, records, every, undefined, path => same.push(path), blobs, found)
    // One changed, one new.
    expect([...changed].sort()).toEqual([['home.org', text], ['tags.org', '* Tags\n']])
    expect(same).toEqual([])
    expect(blobs.get('home.org')).toBe(blobId(text))
    expect(blobs.get('tags.org')).toBe(blobId('* Tags\n'))
    expect(Buffer.from(present(found.get('home.org'))).equals(readFileSync(join(dir, 'home.org')))).toBe(true)
    // The record made from it is the one a hash of the text makes.
    expect(stamped(dir, 'home.org', present(blobs.get('home.org')))).toEqual(recordOf(dir, 'home.org', text))
  })

  it('reports a file only touched through `same`, and leaves it out of the result', () => {
    const records = recorded('* Home\n* A row\n')
    const later = new Date(statSync(join(dir, 'home.org')).mtimeMs + 5000)
    utimesSync(join(dir, 'home.org'), later, later)
    const blobs = new Map<string, string>()
    const found = new Map<string, Uint8Array>()
    const same: Array<[string, OrgFileRecord]> = []
    const changed = changedFiles(dir, records, every, undefined, (path, record) => same.push([path, record]), blobs, found)
    expect(changed.size).toBe(0)
    expect(blobs.size).toBe(0)
    expect(found.size).toBe(0)
    const stat = statSync(join(dir, 'home.org'))
    expect(same).toEqual([['home.org', { blob: blobId('* Home\n* A row\n'), size: stat.size, mtimeMs: stat.mtimeMs }]])
    // Recorded so, it is read no more.
    expect(changedFiles(dir, new Map(same), every).size).toBe(0)
  })

  it('gives bytes that are no UTF-8 the blob of the text they read as', () => {
    const records = recorded('* Home\n')
    // A lone Latin-1 byte, a sequence cut short, and one cut at its last
    // byte, which reads as one mark of its own length.
    for (const bytes of [
      Buffer.from([0x2a, 0x20, 0x43, 0x61, 0x66, 0xe9, 0x0a]),
      Buffer.from([0x2a, 0x20, 0xe2, 0x82, 0x0a]),
      Buffer.from([0x2a, 0x20, 0xf0, 0x9f, 0x98, 0x0a]),
    ]) {
      writeFileSync(join(dir, 'home.org'), bytes)
      const text = readFileSync(join(dir, 'home.org'), 'utf8')
      expect(Buffer.from(text, 'utf8').equals(bytes)).toBe(false)
      const blobs = new Map<string, string>()
      const found = new Map<string, Uint8Array>()
      const changed = changedFiles(dir, records, every, undefined, undefined, blobs, found)
      expect(changed.get('home.org')).toBe(text)
      expect(blobs.get('home.org')).toBe(blobId(text))
      // Its bytes are not the text's: a copy of it is written from the text.
      expect(found.has('home.org')).toBe(false)
      // Recorded by its text's blob, the file touched again is no change.
      const same: string[] = []
      expect(changedFiles(dir, new Map([['home.org', stamped(dir, 'home.org', present(blobs.get('home.org')))]]), every, { files: new Map([['home.org', { size: bytes.length, mtimeMs: 0 }]]), unread: new Map() }, path => same.push(path)).size).toBe(0)
      expect(same).toEqual(['home.org'])
    }
  })

  it('keeps a copy from the bytes found, as the text writes it', () => {
    const copies = new LastWritten(join(dir, 'written'))
    const text = '* Home\n* Café\n'
    copies.write(new Map([['home.org', text], ['tags.org', '* Tags\n']]), new Map([['home.org', Buffer.from(text, 'utf8')]]))
    expect(copies.read('home.org')).toBe(text)
    expect(copies.read('tags.org')).toBe('* Tags\n')
    expect(copies.rendered('home.org')).toBeNull()
  })
})

describe("a file's written mark, taken off as it is read (#1845)", () => {
  const every = () => true
  const BODY = '* Home\n* Café, a row made up for the test\n'
  const home = () => join(dir, 'home.org')

  it('reads as the text without it: its text, its bytes, its blob, a load of it and a copy of it', () => {
    writeFileSync(home(), BODY + writtenMarkLine(blobId(BODY)), 'utf8')
    const blobs = new Map<string, string>()
    const found = new Map<string, Uint8Array>()
    const changed = changedFiles(dir, new Map(), every, undefined, undefined, blobs, found)
    expect(changed.get('home.org')).toBe(BODY)
    expect(blobs.get('home.org')).toBe(blobId(BODY))
    expect(Buffer.from(present(found.get('home.org'))).toString('utf8')).toBe(BODY)
    expect(readOrgTexts(dir, ['home.org']).get('home.org')).toBe(BODY)
    const copies = new LastWritten(join(dir, 'written'))
    copies.copyFrom(dir, 'home.org')
    expect(copies.read('home.org')).toBe(BODY)
  })

  it('is no change where the file only gained a mark that names its text', () => {
    writeFileSync(home(), BODY, 'utf8')
    const records = new Map([['home.org', recordOf(dir, 'home.org', BODY)]])
    writeFileSync(home(), BODY + writtenMarkLine(blobId(BODY)), 'utf8')
    const same: Array<[string, OrgFileRecord]> = []
    const marks = new Map<string, FileMark>()
    expect(changedFiles(dir, records, every, undefined, (path, r) => same.push([path, r]), undefined, undefined, undefined, marks).size).toBe(0)
    expect(same.map(([path, r]) => [path, r.blob])).toEqual([['home.org', blobId(BODY)]])
    expect(marks.size).toBe(0)
  })

  it('says a changed file is a write of Aleph’s where its mark names its text', () => {
    writeFileSync(home(), '* Home\n', 'utf8')
    const records = new Map([['home.org', recordOf(dir, 'home.org', '* Home\n')]])
    writeFileSync(home(), BODY + writtenMarkLine(blobId(BODY)), 'utf8')
    const marks = new Map<string, FileMark>()
    expect(changedFiles(dir, records, every, undefined, undefined, undefined, undefined, undefined, marks).get('home.org')).toBe(BODY)
    expect(marks.get('home.org')).toEqual({ base: blobId(BODY), valid: true })
  })

  it('says a marked file edited after was edited outside Aleph, from the version its mark names', () => {
    writeFileSync(home(), '* Home\n', 'utf8')
    const records = new Map([['home.org', recordOf(dir, 'home.org', '* Home\n')]])
    const edited = `${BODY}${writtenMarkLine(blobId(BODY))}* Added in Emacs\n`
    writeFileSync(home(), edited, 'utf8')
    const marks = new Map<string, FileMark>()
    const blobs = new Map<string, string>()
    expect(changedFiles(dir, records, every, undefined, undefined, blobs, undefined, undefined, marks).get('home.org')).toBe(`${BODY}* Added in Emacs\n`)
    expect(blobs.get('home.org')).toBe(blobId(`${BODY}* Added in Emacs\n`))
    expect(marks.get('home.org')).toEqual({ base: blobId(BODY), valid: false })
  })
})

describe("a session's save, which marks the files it lands (#1845)", () => {
  /** Each text staged in app data, as a save stages it, and landed. */
  function land(texts: Record<string, string>, mark: boolean) {
    const staging = join(dir, 'org-write')
    const staged = stageTextsSync(staging, mark ? 'marked' : 'plain', new Map(Object.entries(texts).map(([path, text]) => [path, Buffer.from(text)])))
    const blobs = new Map(Object.entries(texts).map(([path, text]) => [path, blobId(text)]))
    mkdirSync(join(dir, 'folder', 'calendar'), { recursive: true })
    return landOrgFiles(join(dir, 'folder'), staging, new Map([...staged.files]), blobs, { mark })
  }
  const fileText = (path: string) => readFileSync(join(dir, 'folder', path), 'utf8')
  const every = () => true

  it('ends each file whose last line ends, or that is empty, with the mark naming its text, and records the text', () => {
    const texts = { 'home.org': '* Home\n* Café\n', 'tags.org': '', 'calendar/2026-10.org': '* A line still being wri' }
    const { wrote } = land(texts, true)
    expect(fileText('home.org')).toBe(texts['home.org'] + writtenMarkLine(blobId(texts['home.org'])))
    expect(fileText('tags.org')).toBe(writtenMarkLine(blobId('')))
    expect(fileText('calendar/2026-10.org')).toBe(texts['calendar/2026-10.org'])
    // The record names the text without the mark, and the file's own size: a listing reads it no more.
    const size = statSync(join(dir, 'folder', 'home.org')).size
    expect(wrote.get('home.org')).toMatchObject({ blob: blobId(texts['home.org']), size })
    expect(size).toBe(Buffer.byteLength(texts['home.org']) + 61)
    expect(changedFiles(join(dir, 'folder'), wrote, every).size).toBe(0)
  })

  it('writes no mark without `mark`, as the open, the close and the scripts write', () => {
    land({ 'home.org': '* Home\n' }, false)
    expect(fileText('home.org')).toBe('* Home\n')
  })
})

describe('a place or a file the listing can’t read (#1345)', () => {
  const MONTH = 'library/2026-10.org'
  const every = () => true
  /** home.org and a Library month, written and recorded, as a save leaves them. */
  function folder(): Map<string, OrgFileRecord> {
    mkdirSync(join(dir, 'library'))
    writeFileSync(join(dir, 'home.org'), '* Home\n')
    writeFileSync(join(dir, MONTH), '* A page of October\n')
    return new Map([
      ['home.org', recordOf(dir, 'home.org', '* Home\n')],
      [MONTH, recordOf(dir, MONTH, '* A page of October\n')],
    ])
  }

  it('names a place that won’t list unread, and a missing one not at all', () => {
    folder()
    refuseList(join(dir, 'library'))
    const listing = listOrgFiles(dir)
    expect(listing.unread).toEqual(new Map([['library', 'EACCES']]))
    expect([...listing.files.keys()]).toEqual(['home.org'])
  })

  it('leaves a recorded file under a place that won’t list out of the result, and names the place', () => {
    const records = folder()
    refuseList(join(dir, 'library'))
    const unread = new Map<string, string>()
    expect(changedFiles(dir, records, every, undefined, undefined, undefined, undefined, unread)).toEqual(new Map())
    expect(unread).toEqual(new Map([['library', 'EACCES']]))
  })

  it('leaves a recorded file whose read fails out of the result, with its code; a removed one is still gone', () => {
    const records = folder()
    writeFileSync(join(dir, MONTH), '* A page, edited in Emacs\n')
    utimesSync(join(dir, MONTH), new Date(Date.now() + 5000), new Date(Date.now() + 5000))
    refuseReads(join(dir, MONTH), 'EIO')
    rmSync(join(dir, 'home.org'))
    const unread = new Map<string, string>()
    expect(changedFiles(dir, records, every, undefined, undefined, undefined, undefined, unread)).toEqual(new Map([['home.org', null]]))
    expect(unread).toEqual(new Map([[MONTH, 'EIO']]))
  })

  it('names a listed file whose size and time won’t read unread, and keeps it out of the result', () => {
    const records = folder()
    refuseStat(join(dir, MONTH))
    const listing = listOrgFiles(dir)
    expect(listing.unread).toEqual(new Map([[MONTH, 'EIO']]))
    const unread = new Map<string, string>()
    expect(changedFiles(dir, records, every, listing, undefined, undefined, undefined, unread)).toEqual(new Map())
    expect(unread).toEqual(new Map([[MONTH, 'EIO']]))
  })

  it('refuses a listing of the whole folder while a place won’t list', () => {
    folder()
    refuseList(join(dir, 'library'))
    let thrown: unknown = null
    try {
      listWholeFolder(dir)
    } catch (err) {
      thrown = err
    }
    expect(thrown).toMatchObject({ code: 'EACCES' })
  })
})

describe('a file iCloud keeps online only (#1363)', () => {
  const MONTH = 'library/2026-10.org'
  /** home.org and a Library month, written and recorded, as a save leaves them. */
  function folder(): Map<string, OrgFileRecord> {
    mkdirSync(join(dir, 'library'))
    writeFileSync(join(dir, 'home.org'), '* Home\n')
    writeFileSync(join(dir, MONTH), '* A page of October\n')
    return new Map([
      ['home.org', recordOf(dir, 'home.org', '* Home\n')],
      [MONTH, recordOf(dir, MONTH, '* A page of October\n')],
    ])
  }

  it('names the file a placeholder stands for unread, and lists it not at all', () => {
    folder()
    evict(join(dir, MONTH))
    const listing = listOrgFiles(dir)
    expect(listing.unread).toEqual(new Map([[MONTH, 'CLOUD_ONLY']]))
    expect(listing.files.has('home.org')).toBe(true)
    expect(listing.files.has(MONTH)).toBe(false)
  })

  it('lists the file itself while both stand, and ignores its placeholder', () => {
    folder()
    writeFileSync(join(dir, 'library', '.2026-10.org.icloud'), 'bplist00')
    const listing = listOrgFiles(dir)
    expect(listing.files.has(MONTH)).toBe(true)
    expect(listing.unread).toEqual(new Map())
  })

  it('takes no placeholder of a name the layout doesn’t list', () => {
    folder()
    writeFileSync(join(dir, 'library', '.notes.txt.icloud'), 'bplist00')
    writeFileSync(join(dir, '.home.org.icloud.tmp'), 'bplist00')
    mkdirSync(join(dir, 'other'))
    writeFileSync(join(dir, 'other', '.2026-10.org.icloud'), 'bplist00')
    expect(listOrgFiles(dir).unread).toEqual(new Map())
  })

  it('keeps a recorded file under a placeholder out of the result, and names it unread', () => {
    const records = folder()
    evict(join(dir, MONTH))
    const unread = new Map<string, string>()
    const changed = changedFiles(dir, records, namedByLayout, listOrgFiles(dir), undefined, undefined, undefined, unread)
    expect(changed.has(MONTH)).toBe(false)
    expect(unread).toEqual(new Map([[MONTH, 'CLOUD_ONLY']]))
  })

  it('refuses a listing of the whole folder while a placeholder stands', () => {
    folder()
    evict(join(dir, MONTH))
    let thrown: unknown = null
    try {
      listWholeFolder(dir)
    } catch (err) {
      thrown = err
    }
    expect(thrown).toMatchObject({ code: 'CLOUD_ONLY' })
  })
})

describe('a file Nextcloud or ownCloud keeps online only (#1942)', () => {
  const MONTH = 'library/2026-10.org'
  const services = [
    ['Nextcloud', 'NEXTCLOUD_ONLY'],
    ['ownCloud', 'OWNCLOUD_ONLY'],
  ] as const
  /** home.org and a Library month, written. */
  function folder(): void {
    mkdirSync(join(dir, 'library'))
    writeFileSync(join(dir, 'home.org'), '* Home\n')
    writeFileSync(join(dir, MONTH), '* A page of October\n')
  }

  it.each(services)('a month under a %s placeholder is listed unread with its service’s code', (service, code) => {
    folder()
    evict(join(dir, MONTH), service)
    const listing = listOrgFiles(dir)
    expect(listing.unread).toEqual(new Map([[MONTH, code]]))
    expect(listing.files.has(MONTH)).toBe(false)
    expect(listing.files.has('home.org')).toBe(true)
  })

  it('a placeholder stands for its file only while the file is absent', () => {
    folder()
    for (const service of ['iCloud', 'Nextcloud', 'ownCloud'] as const) writeFileSync(placeholderOf(join(dir, MONTH), service), ' ')
    const listing = listOrgFiles(dir)
    expect(listing.files.has(MONTH)).toBe(true)
    expect(listing.unread).toEqual(new Map())
  })

  it('a folder whose home.org is under a Nextcloud placeholder still holds home', () => {
    folder()
    evict(join(dir, 'home.org'), 'Nextcloud')
    expect(holdsHome(dir)).toBe(true)
    rmSync(placeholderOf(join(dir, 'home.org'), 'Nextcloud'))
    expect(holdsHome(dir)).toBe(false)
  })

  it('`placeholderAt` finds each service’s placeholder of a file and of a file in `library/`, and nothing for a file that is there', () => {
    folder()
    expect(placeholderAt(join(dir, 'home.org'))).toBeNull()
    expect(placeholderAt(join(dir, MONTH))).toBeNull()
    for (const [service, code] of [['iCloud', 'CLOUD_ONLY'], ...services] as const) {
      for (const file of [join(dir, 'home.org'), join(dir, MONTH)]) {
        evict(file, service)
        expect(placeholderAt(file)).toBe(code)
        expect(placeholderPaths(file)).toContain(placeholderOf(file, service))
        download(file)
        expect(placeholderAt(file)).toBeNull()
      }
    }
  })

  it('only iCloud is asked: `fetchKeptOnline` and `askAway` leave a Nextcloud file alone and log that it can’t be asked', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const [cloud, next, own] = ['/w/a.org', '/w/b.org', '/w/c.org']
    fetchKeptOnline(
      new Map([
        [cloud, 'CLOUD_ONLY'],
        [next, 'NEXTCLOUD_ONLY'],
        [own, 'OWNCLOUD_ONLY'],
      ]),
    )
    expect(askCloudForFile).toHaveBeenCalledExactlyOnceWith(cloud)
    expect(downloadByReading).not.toHaveBeenCalled()
    vi.mocked(askCloudForFile).mockReset()
    askAway(join(dir, 'next.org'), 'NEXTCLOUD_ONLY')
    await Promise.resolve()
    expect(askCloudForFile).not.toHaveBeenCalled()
    expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
      `[workspace] ${join(dir, 'next.org')} is kept online only (NEXTCLOUD_ONLY): Aleph can’t ask Nextcloud for it, and writes nothing over it until it is back`,
    ])
    warn.mockRestore()
  })
})

describe('a file whose bytes a sync service keeps online only (#1399)', () => {
  const MONTH = 'library/2026-10.org'
  const month = () => join(dir, MONTH)
  const EDITED = '* A page of October, edited on another Mac\n'
  /** home.org and a Library month, written and recorded, as a save leaves them. */
  function folder(): Map<string, OrgFileRecord> {
    mkdirSync(join(dir, 'library'))
    writeFileSync(join(dir, 'home.org'), '* Home\n')
    writeFileSync(month(), '* A page of October\n')
    return new Map([
      ['home.org', recordOf(dir, 'home.org', '* Home\n')],
      [MONTH, recordOf(dir, MONTH, '* A page of October\n')],
    ])
  }

  it('marks a stamp whose size takes no blocks, and no other', () => {
    folder()
    makeDataless(month())
    const files = listOrgFiles(dir).files
    expect(files.get(MONTH)?.noBlocks).toBe(true)
    expect(files.get('home.org')?.noBlocks).toBeUndefined()
  })

  it('names a changed file online only unread, out of a copy of the listing', () => {
    folder()
    const records = listOrgFiles(dir).files
    makeDataless(month(), EDITED)
    const listing = listOrgFiles(dir)
    const held = withOnlineOnly(dir, listing, () => records, namedByLayout)
    expect(held.files.has(MONTH)).toBe(false)
    expect(held.unread.get(MONTH)).toBe('ONLINE_ONLY')
    expect(listing.files.has(MONTH)).toBe(true)
  })

  it('leaves a file online only as recorded in the listing: nothing reads it', () => {
    folder()
    makeDataless(month())
    const records = listOrgFiles(dir).files
    const held = withOnlineOnly(dir, listOrgFiles(dir), () => records, namedByLayout)
    expect(held.files.has(MONTH)).toBe(true)
    expect(held.unread).toEqual(new Map())
  })

  it('keeps a file whose flags say it is sparse or compressed, and asks the system once a stamp', () => {
    vi.mocked(isOnlineOnly).mockReturnValue(false)
    const records = folder()
    makeDataless(month(), EDITED)
    for (let i = 0; i < 2; i++) expect(withOnlineOnly(dir, listOrgFiles(dir), () => records, namedByLayout).files.has(MONTH)).toBe(true)
    expect(isOnlineOnly).toHaveBeenCalledOnce()
  })

  it('reads none of a changed file online only, and names it unread', () => {
    const records = folder()
    makeDataless(month(), EDITED)
    const held = withOnlineOnly(dir, listOrgFiles(dir), () => records, namedByLayout)
    const out = new Map<string, string>()
    const changed = changedFiles(dir, records, namedByLayout, held, undefined, undefined, undefined, out)
    expect(changed.has(MONTH)).toBe(false)
    expect(out.get(MONTH)).toBe('ONLINE_ONLY')
    expect(downloadReads(month())).toBe(0)
  })

  it('asks iCloud for its placeholders and has the files online only read, each kind in one call', () => {
    const [a, b, c, d] = ['/w/a.org', '/w/b.org', '/w/c.org', '/w/d.org']
    fetchKeptOnline(
      new Map([
        [a, 'CLOUD_ONLY'],
        [b, 'ONLINE_ONLY'],
        [c, 'ONLINE_ONLY'],
        [d, 'EIO'],
      ]),
    )
    expect(askCloudForFile).toHaveBeenCalledExactlyOnceWith(a)
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(b, c)
  })
})

describe('the reader of the workspace’s other files (#1421)', () => {
  const file = () => join(dir, 'a.json')
  /** `a.json` written, and its size and time. */
  function written(text = 'a made-up line') {
    writeFileSync(file(), text)
    const { size, mtimeMs } = statSync(file())
    return { size, mtimeMs }
  }

  it('says where a file stands: here, away, missing, or one whose size and time won’t read', () => {
    expect(whereFileIs(file())).toEqual({ kind: 'missing' })
    const stamp = written()
    expect(whereFileIs(file())).toEqual({ kind: 'here', stamp })
    refuseStat(file())
    expect(whereFileIs(file())).toMatchObject({ kind: 'unreadable', error: { code: 'EIO' } })
    readEverything()
    expect(whereFileIs(dir)).toMatchObject({ kind: 'unreadable', error: { code: 'EISDIR' } })
    makeDataless(file())
    expect(whereFileIs(file())).toMatchObject({ kind: 'away', code: 'ONLINE_ONLY', stamp: { size: stamp.size } })
  })

  it.each([
    ['iCloud', 'CLOUD_ONLY'],
    ['Nextcloud', 'NEXTCLOUD_ONLY'],
    ['ownCloud', 'OWNCLOUD_ONLY'],
  ] as const)('says a file under %s’s placeholder is away, never missing', (service, code) => {
    written()
    evict(file(), service)
    expect(whereFileIs(file())).toEqual({ kind: 'away', code, stamp: null })
    download(file())
    expect(whereFileIs(file()).kind).toBe('here')
  })

  it('compares the record first: a file as recorded asks the system nothing, whether its bytes are here or not', () => {
    const stamp = written()
    expect(whereFileIs(file(), stamp)).toEqual({ kind: 'here', stamp, asRecorded: true })
    makeDataless(file())
    const { size, mtimeMs } = statSync(file())
    expect(whereFileIs(file(), { size, mtimeMs })).toMatchObject({ kind: 'here', asRecorded: true })
    expect(isOnlineOnly).not.toHaveBeenCalled()
    // One that moved since the record is worth the question.
    expect(whereFileIs(file(), stamp).kind).toBe('away')
    expect(isOnlineOnly).toHaveBeenCalledOnce()
  })

  it('reads the bytes of a file that is here, held for and through the thread pool', async () => {
    const stamp = written()
    expect(readFolderFile(file())).toEqual({ kind: 'read', bytes: Buffer.from('a made-up line'), stamp })
    expect(await readFolderFileAsync(file())).toEqual({ kind: 'read', bytes: Buffer.from('a made-up line'), stamp })
    refuseReads(file(), 'EIO')
    expect(readFolderFile(file())).toMatchObject({ kind: 'unreadable', error: { code: 'EIO' } })
  })

  it('reads none of a file kept online only, and asks for it once', async () => {
    written()
    makeDataless(file())
    expect(readFolderFile(file()).kind).toBe('away')
    expect((await readFolderFileAsync(file())).kind).toBe('away')
    expect(downloadReads(file())).toBe(0)
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(file())
  })
})

describe('a landing with a shared node’s manifest beside its files (docs/plans/network-1-people.md, 1b.1)', () => {
  /** A node someone shared, invented, and its file and manifest in the folder. */
  const NODE = '019b5a10-0000-7000-8000-0000000000aa'
  const NODE_FILE = `shared/${NODE}.org`
  const MANIFEST = `.aleph/shared/${NODE}.json`
  const MANIFEST_TEXT = '{ "v": 1 }\n'
  const folder = () => join(dir, 'folder')
  const staging = () => join(dir, 'org-write')
  const fileText = (path: string) => readFileSync(join(folder(), path), 'utf8')

  /** `texts` staged in app data as a save stages them, and landed with `beside`, each step written down. */
  function land(texts: Record<string, string | null>, beside: Record<string, string | null>) {
    const written = Object.entries(texts).flatMap(([path, text]) => (text === null ? [] : [[path, text] as const]))
    const staged = stageTextsSync(staging(), 'save', new Map(written.map(([path, text]) => [path, Buffer.from(text)])))
    const blobs = new Map(written.map(([path, text]) => [path, blobId(text)]))
    const changes = new Map(Object.entries(texts).map(([path, text]) => [path, text === null ? null : present(staged.files.get(path))]))
    mkdirSync(folder(), { recursive: true })
    landed.folder = folder()
    landed.steps = []
    return landOrgFiles(folder(), staging(), changes, blobs, { beside: new Map(Object.entries(beside)) })
  }

  /** The folder as a placing left it: the node's file, its manifest, and the link line in home.org. */
  function placedFolder(): void {
    const files: Array<[string, string]> = [
      [NODE_FILE, '* Trip plan\n'],
      [MANIFEST, MANIFEST_TEXT],
      ['home.org', `* Home\n** [[id:${NODE}]]\n`],
      ['calendar/2026-10.org', '* October\n'],
    ]
    for (const [path, text] of files) {
      mkdirSync(join(folder(), path, '..'), { recursive: true })
      writeFileSync(join(folder(), path), text)
    }
  }

  it('places the node’s file first, then its manifest, then the file with the link line, and records only the org files', () => {
    const { wrote, gone } = land({ 'home.org': `* Home\n** [[id:${NODE}]]\n`, [NODE_FILE]: '* Trip plan\n' }, { [MANIFEST]: MANIFEST_TEXT })
    expect(landed.steps).toEqual([`+${NODE_FILE}`, `+${MANIFEST}`, '+home.org'])
    expect(fileText(MANIFEST)).toBe(MANIFEST_TEXT)
    expect([...wrote.keys()].sort()).toEqual(['home.org', NODE_FILE])
    expect(gone).toEqual([])
    // Nothing is left staged in app data: no text, and no list.
    expect(existsSync(join(staging(), 'renames.json'))).toBe(false)
  })

  it('takes the link line out first, then removes the other files, the node’s file and last its manifest', () => {
    placedFolder()
    const { wrote, gone } = land({ [NODE_FILE]: null, 'home.org': '* Home\n', 'calendar/2026-10.org': null }, { [MANIFEST]: null })
    expect(landed.steps).toEqual(['+home.org', '-calendar/2026-10.org', `-${NODE_FILE}`, `-${MANIFEST}`])
    expect([...wrote.keys()]).toEqual(['home.org'])
    expect([...gone].sort()).toEqual(['calendar/2026-10.org', NODE_FILE])
    for (const path of [NODE_FILE, MANIFEST]) expect(existsSync(join(folder(), path))).toBe(false)
  })

  it('leaves the manifest in the list an open finishes, when the computer stops before the first rename', () => {
    landed.stopAt = 0
    expect(() => land({ 'home.org': `* Home\n** [[id:${NODE}]]\n`, [NODE_FILE]: '* Trip plan\n' }, { [MANIFEST]: MANIFEST_TEXT })).toThrow(
      'the computer stopped here',
    )
    for (const path of [NODE_FILE, MANIFEST]) expect(existsSync(join(folder(), path))).toBe(false)
    landed.stopAt = -1
    landed.steps = []
    expect(finishOrgWrite(folder(), staging())).toBe(true)
    expect(landed.steps).toEqual([`+${NODE_FILE}`, `+${MANIFEST}`, '+home.org'])
    expect(fileText(MANIFEST)).toBe(MANIFEST_TEXT)
    expect(fileText(NODE_FILE)).toBe('* Trip plan\n')
    expect(existsSync(staging())).toBe(false)
  })
})
