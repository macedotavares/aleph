// The two options a phone gives the workspace's document as it makes it (M6,
// docs/plans/m6-phone-peer.md, step 6): its kind and the identity its host
// keeps. A computer gives neither, and its document is what it was: the
// first case holds that, with every other test of the document, which give
// neither.

import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { deviceIdentity } from './device.js'
import { WorkspaceDocument, documentSeeded } from './document.js'
import type { DocumentOptions } from './document-options.js'
import { PACK_BUCKETS } from './folder.js'
import { differences, indexState } from './test-support.js'
import { withDevices, type Device } from '../../../test-support/devices.js'
import { actAs, withSeededSources } from '../../../test-support/seeded-sources.js'

// Each case loads the workspace twice, seeds a document and opens another over it: past the five seconds a test gets when the Mac is busy.
const LONG = 60_000

const PHONE = { id: '0f000000-0000-4000-8000-000000000001', name: 'A phone' }

/** An index and its document, opened by a test. */
interface Opened {
  db: Database
  doc: WorkspaceDocument
  dir: string
}

type Options = Partial<Pick<DocumentOptions, 'kind' | 'identity' | 'writes'>> & {
  /** Leaves the document closed, for the test to open. */
  closed?: true
}

type Open = (name: string, how: Options) => Opened

/** A phone's options: its kind, its host's identity, and no files to write. */
const phone = (): Options => ({ kind: 'phone', identity: PHONE, writes: () => false })

/**
 * The walk's workspace on a computer that seeded its document and wrote its
 * base, with every random source seeded. `open` makes another device over
 * the same folder; all of them close after `fn`.
 */
async function withComputer(fn: (mac: Device, open: Open) => void | Promise<void>, seed = 7): Promise<void> {
  await withSeededSources(seed, () =>
    withDevices(
      async (mac) => {
        const folder = mac.doc.folder.folder
        const opened: Opened[] = []
        const open: Open = (name, how) => {
          const dir = join(folder, '..', name)
          actAs(name)
          const db = openDatabase(dir)
          const doc = new WorkspaceDocument(db, {
            dir,
            folder,
            zone: hostTimeZone(),
            later: () => {},
            now: () => mac.clock.now,
            ...(how.writes === undefined ? {} : { writes: how.writes }),
            ...(how.kind === undefined ? {} : { kind: how.kind }),
            ...(how.identity === undefined ? {} : { identity: how.identity }),
          })
          const made = { db, doc, dir }
          opened.push(made)
          if (how.closed !== true) doc.open()
          return made
        }
        try {
          await fn(mac, open)
        } finally {
          for (const o of opened) {
            o.doc.close()
            o.db.close()
          }
        }
      },
      [true, false],
    ),
  )
}

const blockIds = (db: Database): string[] => db.prepare('SELECT id FROM blocks').pluck().all() as string[]

describe('a document given none of a phone’s options', () => {
  it(
    'says it is a computer, under the identity its index folder keeps, and seeds',
    async () => {
      await withComputer((mac) => {
        const kept = deviceIdentity(present(mac.dir))
        expect(mac.doc.identity).toEqual(kept)
        expect(mac.doc.folder.readDevice(kept.id)).toMatchObject({ kind: 'desktop', name: kept.name })
        expect(mac.doc.joined).toBeNull()
        expect(documentSeeded(present(mac.dir))).toBe(true)
        expect(mac.doc.folder.latestBase()).not.toBeNull()
      })
    },
    LONG,
  )
})

describe('a phone’s document', () => {
  it(
    'says it is a phone in its file, under the identity its host keeps, with none written beside its index',
    async () => {
      await withComputer((mac, open) => {
        const read = open('phone', phone())
        expect(read.doc.identity).toEqual(PHONE)
        expect(mac.doc.folder.readDevice(PHONE.id)).toMatchObject({ kind: 'phone', name: PHONE.name })
        expect(existsSync(join(read.dir, 'device.json'))).toBe(false)
        expect(read.doc.joined).toBe('whole')
        expect(differences(indexState(read.db), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )

  it('never seeds: with no base in the folder its open throws, and it makes no document folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-options-'))
    const folder = join(root, 'folder')
    // A workspace's folder no computer has seeded a document in.
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'home.org'), '')
    const dir = join(root, 'phone')
    const db = openDatabase(dir)
    const doc = new WorkspaceDocument(db, { dir, folder, zone: hostTimeZone(), later: () => {}, kind: 'phone', identity: PHONE, writes: () => false })
    try {
      const before = blockIds(db)
      expect(() => {
        doc.open()
      }).toThrow(/never seeds/)
      expect(existsSync(join(folder, '.aleph', 'document'))).toBe(false)
      expect(doc.folder.latestBase()).toBeNull()
      expect(documentSeeded(dir)).toBe(false)
      expect(blockIds(db)).toEqual(before)
      // A computer over the same folder, with an index as empty, seeds.
      const macDb = openDatabase(join(root, 'mac'))
      const mac = new WorkspaceDocument(macDb, { dir: join(root, 'mac'), folder, zone: hostTimeZone(), later: () => {} })
      try {
        mac.open()
        mac.settle()
        expect(documentSeeded(join(root, 'mac'))).toBe(true)
      } finally {
        mac.close()
        macDb.close()
      }
    } finally {
      doc.close()
      db.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it(
    'waits for a base still arriving, and joins it once it is whole',
    async () => {
      await withComputer((mac, open) => {
        const base = present(mac.doc.folder.latestBase())
        // The pack holding Home's bucket has not arrived yet.
        const pack = Math.floor(bucketOf(HOME_BLOCK_ID, base.buckets) / PACK_BUCKETS)
        const path = join(mac.doc.folder.folder, '.aleph', 'document', base.version, `pack-${String(pack).padStart(2, '0')}.loro`)
        renameSync(path, `${path}.away`)
        const early = open('phone', { ...phone(), closed: true })
        expect(() => {
          early.doc.open()
        }).toThrow(/never seeds/)
        expect(documentSeeded(early.dir)).toBe(false)
        const written = readdirSync(join(mac.doc.folder.folder, '.aleph', 'document'), { recursive: true }).map(String)
        expect(written.filter((name) => name.includes(PHONE.id))).toEqual([])
        early.doc.close()
        // The pack comes, and the phone opens again on what it has.
        renameSync(`${path}.away`, path)
        const doc = new WorkspaceDocument(early.db, {
          dir: early.dir,
          folder: mac.doc.folder.folder,
          zone: hostTimeZone(),
          later: () => {},
          now: () => mac.clock.now,
          ...phone(),
        })
        early.doc = doc
        doc.open()
        expect(doc.joined).toBe('whole')
        expect(differences(indexState(early.db), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )
})
