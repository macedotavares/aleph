// The files changed outside Aleph: which they are, what a writer named, and their texts read
// here or taken from the jobs process's read.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { isUtf8 } from 'node:buffer'
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { namedByLayout } from '@aleph/org'
import { partStands } from '../org-sync/reload.js'
import { isFoundCopy, type FoundFile } from '../found-job.js'
import { blobId, blobOfBytes, readOrgFileRecords, recordFound, type OrgFileRecord } from '../org-file-state.js'
import { changedFiles, listOrgFiles, stamped, stampsOf, type OrgFileStamp } from '../workspace-folder.js'
import { recordFile } from '../workspace-files.js'
import { TRASH_FILE, readTrashFile, trashFileStands, trashRecord } from '../workspace-trash.js'
import { type SessionOpen, type Found, Stale } from './context.js'

export function installOutside(s: SessionOpen): void {
  /**
   * The files changed outside Aleph since it last wrote them, read: a text
   * for each one changed or new, null for each gone. A file only touched
   * is recorded again, and read no more. `blobs` and `found` take each
   * changed text's blob id and bytes, hashed once as they were read (E49).
   */
  s.outside = (listing = listOrgFiles(s.folder), blobs?: Map<string, string>, found?: Map<string, Uint8Array>): Map<string, string | null> =>
    changedFiles(s.folder, readOrgFileRecords(s.db), namedByLayout, listing, (path, r) => recordFound(s.db, new Map([[path, r]]), []), blobs, found)

  /**
   * How many of `paths` changed outside Aleph since it last wrote them:
   * those files alone, each read only where its size or time moved, as
   * `outside` reads the folder. What a large save's landing asks of the
   * files it would write (EA15b part 3).
   */
  s.outsideAmong = (paths: readonly string[]): number => {
    if (paths.length === 0) return 0
    const all = readOrgFileRecords(s.db)
    const records = new Map<string, OrgFileRecord>()
    for (const path of paths) {
      const record = all.get(path)
      if (record !== undefined) records.set(path, record)
    }
    return changedFiles(s.folder, records, namedByLayout, stampsOf(s.folder, paths), (path, r) => recordFound(s.db, new Map([[path, r]]), [])).size
  }

  /**
   * The files of `changed` a writer named (EA13b, §6), and the trash file,
   * recorded as written: the base an edit made outside Aleph is read
   * against. Their content arrives by that writer's log. The paths taken.
   */
  s.takeNamed = (
    changed: ReadonlyMap<string, Found | null>,
    named: (path: string, blob: string | null) => boolean,
    namedTrash: (hash: string) => boolean,
  ): string[] => {
    const found = new Map<string, OrgFileRecord>()
    const gone: string[] = []
    const taken = new Map<string, Found | null>()
    for (const [path, file] of changed) {
      if (!named(path, file === null ? null : file.record.blob)) continue
      if (file === null) gone.push(path)
      else found.set(path, file.record)
      taken.set(path, file)
    }
    if (taken.size > 0) {
      recordFound(s.db, found, gone)
      s.keepFound(taken)
    }
    const trash = readTrashFile(s.folder)
    if (trash.kind === 'text' && !trashFileStands(trashRecord(s.db), trash) && namedTrash(trash.sha256)) recordFile(s.db, TRASH_FILE, trash.sha256, Date.now())
    return [...taken.keys()]
  }

  /** A file read in this process, as a reload takes it: its text in hand. */
  const inHand = (text: string, record: OrgFileRecord, bytes: Uint8Array | null = null): Found => ({
    record,
    ended: text.length === 0 || text.endsWith('\n'),
    part: null,
    text: () => text,
    bytes,
    copy: null,
    stored: false,
  })

  /**
   * The files changed outside Aleph, read here (`outside`): each with its
   * text in hand, its blob hashed once from its bytes, and its size and
   * time as they stand after the read; null for one gone.
   */
  s.foundHere = (listing?: ReturnType<typeof listOrgFiles>): Map<string, Found | null> => {
    const blobs = new Map<string, string>()
    const bytes = new Map<string, Uint8Array>()
    const out = new Map<string, Found | null>()
    for (const [path, text] of s.outside(listing, blobs, bytes)) {
      out.set(path, text === null ? null : inHand(text, stamped(s.folder, path, blobs.get(path)!), bytes.get(path) ?? null))
    }
    return out
  }

  /**
   * The files the jobs process read (`found-job.ts`), as a reload takes
   * them. One only touched is recorded again. One whose size or time
   * moved since the job read it, or that is back after it found it gone,
   * is left to the next read, its staged copy removed. A changed one
   * holds no text: `text()` reads the folder's file where the reload
   * needs it whole, and throws `Stale` when it is no longer the file read.
   */
  s.foundAway = (files: readonly FoundFile[]): Map<string, Found | null> => {
    const out = new Map<string, Found | null>()
    const records = readOrgFileRecords(s.db)
    let moved = false
    for (const file of files) {
      if (file.state === 'same') {
        recordFound(s.db, new Map([[file.path, file.record]]), [])
        continue
      }
      const now = stampsOf(s.folder, [file.path]).get(file.path)
      if (file.state === 'gone') {
        if (now !== undefined) moved = true
        else if (records.has(file.path)) out.set(file.path, null)
        continue
      }
      if (now === undefined || now.size !== file.record.size || now.mtimeMs !== file.record.mtimeMs) {
        if (file.copy !== null) rmSync(file.copy, { force: true })
        moved = true
        continue
      }
      const { path, record } = file
      let text: string | null = null
      out.set(path, {
        record,
        ended: file.ended,
        part: file.part !== null && partStands(path, file.part) ? file.part : null,
        text: () => {
          if (text !== null) return text
          let bytes: Buffer
          try {
            bytes = readFileSync(join(s.folder, path))
          } catch {
            throw new Stale(path)
          }
          const read = bytes.toString('utf8')
          if ((isUtf8(bytes) ? blobOfBytes(bytes) : blobId(read)) !== record.blob) throw new Stale(path)
          text = read
          return read
        },
        bytes: null,
        copy: file.copy,
        stored: file.stored,
      })
    }
    // What moved since is the watch's to read next.
    if (moved) s.watchSoon(0)
    return out
  }

  /**
   * Aleph's copies take the files as found: a text in hand written, a
   * copy the jobs process staged renamed into place, one gone removed.
   */
  s.keepFound = (files: ReadonlyMap<string, Found | null>) => {
    const texts = new Map<string, string | null>()
    const bytes = new Map<string, Uint8Array>()
    const staged = new Map<string, string>()
    for (const [path, file] of files) {
      if (file !== null && file.copy !== null) {
        staged.set(path, file.copy)
        continue
      }
      texts.set(path, file === null ? null : file.text())
      if (file !== null && file.bytes !== null) bytes.set(path, file.bytes)
    }
    if (texts.size > 0) s.last.write(texts, bytes)
    if (staged.size > 0) s.last.placeFound(staged)
  }

  /** The texts of the files found, each read where it isn't in hand: for a merge or a rebuild that takes them whole. */
  s.textsOf = (files: ReadonlyMap<string, Found | null>): Map<string, string | null> =>
    new Map([...files].map(([path, file]) => [path, file === null ? null : file.text()]))

  /**
   * The files of `listing` whose size or time is not the one recorded,
   * with the recorded ones it lacks, as `changedFiles` picks the files it
   * reads, and their sizes together.
   */
  s.movedIn = (listing: ReadonlyMap<string, OrgFileStamp>): { paths: string[]; bytes: number } => {
    const records = readOrgFileRecords(s.db)
    const paths: string[] = []
    let bytes = 0
    for (const [path, stamp] of listing) {
      if (!namedByLayout(path)) continue
      const r = records.get(path)
      if (r !== undefined && r.size === stamp.size && r.mtimeMs === stamp.mtimeMs) continue
      paths.push(path)
      bytes += stamp.size
    }
    for (const path of records.keys()) if (!listing.has(path)) paths.push(path)
    return { paths, bytes }
  }

  /** The copies a read in the jobs process staged that no reload took, removed: the files its label names. */
  s.dropFound = (label: string) => {
    try {
      for (const name of readdirSync(s.staging)) if (isFoundCopy(label, name)) rmSync(join(s.staging, name), { force: true })
    } catch {
      // why: with no staging folder nothing was staged; a copy left behind is a read of files already on disk, which the next drop or read replaces.
    }
  }
}
