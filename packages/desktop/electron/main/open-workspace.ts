// Opening a workspace: its index, caught up with its folder of org files
// (P1, docs/plans/p1-index-outlives-launch.md; by file since EA12a,
// docs/plans/ea12-the-folder-of-org-files.md).
//
// The index records what Aleph last wrote to each file (`org-file-state.ts`).
// The open lists the folder's files with their sizes and times: when every
// one is as recorded, and a load of this build's version built the index
// (`org-sync/load-version.ts`, EA11), the index already says everything the
// files say, and it opens as it is, with no file read and no write. A file
// whose size or time differs is read, and one whose text still has its
// recorded blob is no change. Otherwise the index takes the files by heading
// (EA11), from what Aleph last wrote to each (`LastWritten`) to the files as
// found, or is rebuilt from them, into a fresh index that then takes the old
// one's name.
//
// An index that won't open is rebuilt. Files that won't load are left alone:
// nothing is written after a failed load, because writing an index that does
// not hold the files would replace the user's notes. The old index stays as
// it was, too.
//
// A write of several files that stopped between its renames is finished
// first (`workspace-folder.ts`).
//
// What a load of the files can't rebuild has a copy in the workspace folder's
// `.aleph/`: graph positions and image widths (V2,
// docs/plans/v2-self-contained-workspace.md), reconciled by the rules in
// `workspace-files.ts`, a kept index in place, a rebuild by seeding the
// result before its load; and the trash, as Org in `trash.org`, which a
// rebuild loads with the org files (EA4, `workspace-trash.ts`).

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { HOME_FILE, LIBRARY_BLOCK_ID, joinFolder, namedByLayout } from '@aleph/org'
import { CLOUD_ONLY_CODE, ONLINE_ONLY_CODE, present } from '@aleph/shared'
import { DB_FILENAME, INDEX_VERSION, IndexVersionMismatch, indexFiles, openDatabase, removeIndex } from './db/index.js'
import { BASELINE_VERSION } from './db/schema.js'
import {
  compactUnwritten,
  namesTrashedSchema,
  needsRebuild,
  settleFieldSources,
  settleSearchQueries,
  settleTrails,
} from './org-sync/compact.js'
import { renderFolder } from './org-sync/sync.js'
import { labelsBehind } from './org-sync/org-writer.js'
import { readLabelsNote } from './labels-note.js'
import type { BehindEntry } from './services/labels-behind.js'
import { renderTrash, trashShown } from './org-sync/trash-render.js'
import { settleOwedFields } from './services/tag-fields.js'
import { settleTrashHeld } from './services/trash-held.js'
import { isCalendarBlock, keepCalendarBlocks, readCalendarBlocks, type KeptCalendarBlock } from './services/calendar-blocks.js'
import { keepLayout, layoutById } from './services/graph-kept.js'
import { readPlaceFiles, takePlaces } from './graph-places.js'
import {
  blobId,
  leftOut,
  readIndexZone,
  readOrgFileRecords,
  readOrgFileState,
  holdBack,
  recordAhead,
  recordFound,
  recordOrgFiles,
  unwrittenBlocks,
  type OrgFileRecord,
} from './org-file-state.js'
import type { HistoryWriter } from './history/workspace-history.js'
import {
  forgetFile,
  readCopies,
  readRecords,
  recordFile,
  reconcileKept,
  seedCopies,
  settleCopies,
  type CopyRules,
  type FoundText,
  type LocalCopies,
} from './workspace-files.js'
import {
  TRASH_FILE,
  readTrashFile,
  trashFileStands,
  trashRecord,
  trashToLoad,
  unwrittenBeside,
  writeTrashFile,
} from './workspace-trash.js'
import {
  LastWritten,
  changedFiles,
  finishOrgWrite,
  isUnread,
  lastWrittenDir,
  listOrgFiles,
  orgWriteStaging,
  readOrgTexts,
  recordOf,
  unreadError,
  waitForCloud,
  wholeListing,
  withChanges,
  withOnlineOnly,
  writeOrgFiles,
  type FolderChanges,
  type FolderListing,
  type FolderTexts,
} from './workspace-folder.js'
import { placeholders, quoteIdent } from './db/sql.js'

/**
 * How the open went. `kept`: the index as it was. `recovered`: the open
 * wrote the index to the files, because it held an edit the files lacked
 * (Aleph stopped before its last write). `reloaded`: the index took the
 * files changed while Aleph was closed by heading (EA11). `rebuilt`: the
 * index was built again from the files.
 */
export type LaunchPath = 'kept' | 'recovered' | 'reloaded' | 'rebuilt'

export type OpenedWorkspace =
  | {
      ok: true
      db: Database
      path: LaunchPath
      ms: number
      /**
       * The load's version that built the index, when it is another one
       * (`behind`): the index serves, and is rebuilt behind the window
       * (EA11, §2). Its saves record this one until then.
       */
      builtBy?: string
      /** The files the layout doesn't name, which the load leaves out (`joinFolder`). */
      leftOut: string[]
      /**
       * A rebuild replaced an index that held files back (EA13b,
       * `org_files_ahead`): the files lack edits this computer made, which
       * its document holds.
       */
      heldBack?: boolean
      /**
       * What the open couldn't read (#1345, docs/plans/unread-files.md): a
       * place or a file, with the error's code. Its rows stay as the index
       * holds them, nothing writes it, and the session reads it again.
       */
      unread: ReadonlyMap<string, string>
    }
  | { ok: false; error: unknown }

export interface OpenOptions {
  /**
   * Load the folder's files, joined (`joinFolder`), and the trash file's
   * text (EA4), with the note a rename's catch-up left in the folder, empty
   * when it left none (EA15b part 2d, `labels-note.ts`).
   */
  load: (db: Database, content: string, trash: string, behind: ReadonlyMap<string, BehindEntry>) => void
  /**
   * Bring an index from the files it holds to others, by heading (EA11,
   * `org-sync/reload.ts`): files changed while Aleph was closed. Without it,
   * the index is built again.
   */
  reload?: (db: Database, before: { text: string; trash: string }, after: { text: string; trash: string }) => { ok: boolean }
  /** The load's version (`LOAD_STAMP`): an index another version built is rebuilt. */
  loadVersion: string
  /**
   * The workspace's home zone, which `load` reads the files' times in
   * (docs/plans/home-time-zone.md): an index that read them in another is
   * brought up to its files in its own zone, then built again.
   */
  zone: string
  /** Rebuild whatever the record says: the Rebuild Index command, and a reload (LR1). */
  rebuild?: boolean
  /**
   * How long a rebuild waits for iCloud to download the files it keeps online
   * only (#1363, `waitForCloud`): the open job's, which holds no window. None
   * elsewhere: a rebuild asks for them and refuses while they are away.
   */
  cloudWaitMs?: number
  /**
   * An index another version of the load built opens as it is, for the
   * caller to rebuild behind the window (EA11, §2); without it, it is
   * rebuilt here.
   */
  behind?: boolean
  /**
   * The jobs process built or joined this index within this open (EA15b
   * part 8), with the workspace's lock held throughout: the load's repair
   * passes, the reconcile of the folder's copies and the write-back ran
   * there moments ago, and nothing has written since, so they are skipped
   * here and this process holds no longer than its reads.
   */
  fresh?: boolean
  /**
   * The text to load in place of the files' joined: a reload's merge of the
   * files with what Aleph held unsaved (LR1, docs/plans/live-reload.md). The
   * files are written only once it has loaded.
   */
  content?: string
  /** The trash file's text to load in place of the folder's: a reload's, with the session's trash (EA4). */
  trash?: string
  /**
   * The workspace's history (H1, docs/plans/history.md): Aleph's last write
   * is committed when it lacks it, then the files as found, before the open
   * writes them; after an edit made outside Aleph, Aleph's version first when
   * the index held one the files lack.
   */
  history?: {
    record(changes: FolderChanges, writer: HistoryWriter): void
    recordAll(files: FolderTexts, writer: HistoryWriter): void
    catchUp(blobs: ReadonlyMap<string, string>, copyOf: (path: string) => string | null): void
    /** Its last version came from the folder's bundle (V2): it was written elsewhere. */
    readonly fromBundle?: boolean
  }
  /**
   * What the computers that write the files named (EA13b,
   * docs/plans/ea13-devices-in-sync.md, §6): a file changed to a blob one
   * named, or the trash file to a hash, is recorded as written, its content
   * arriving by that computer's log. With `leave`, another computer writes
   * the files now, and a file changed otherwise is left to it.
   */
  named?: {
    file(path: string, blob: string | null): boolean
    trash(hash: string): boolean
    /** A JSON copy in `.aleph/` by its name, to a hash (EA13c). */
    copy(name: string, hash: string): boolean
    leave: boolean
  }
  now?: () => number
}

/**
 * Whether opening the index in `dir` can only rebuild it, read without
 * writing a thing: no index, one made by another era or a newer build, one
 * that won't open, one that read the files' times in another zone, or a
 * rebuild asked for. The session hands those to the jobs process (EA15b,
 * part 8) and answers the window meanwhile; everything else opens in place.
 * An index a migration brings up to date is not a rebuild, and the rare
 * deeper checks (`needsRebuild`, a dirty index whose reload fails) stay
 * inline: this probe reads cheaply and errs toward opening in place.
 */
export function rebuildNeeded(dir: string, zone: string, rebuild: boolean): boolean {
  if (rebuild) return true
  const file = join(dir, DB_FILENAME)
  if (statSync(file, { throwIfNoEntry: false }) === undefined) return true
  let db: Database
  try {
    db = new Sqlite(file, { readonly: true, fileMustExist: true })
  } catch {
    // why: an index that won't open is rebuilt from the org files, which hold everything a load builds.
    return true
  }
  try {
    const version = db.pragma('user_version', { simple: true }) as number
    if (version > INDEX_VERSION) return true
    if (version < BASELINE_VERSION) {
      // 0 with tables is another era's index; an empty file seeds in place.
      if (version !== 0) return true
      return (db.prepare("SELECT count(*) FROM sqlite_master WHERE type = 'table'").pluck().get() as number) > 0
    }
    try {
      return readIndexZone(db) !== zone
    } catch {
      // why: an index from before the zone was recorded has none to read; its migration records one, so it opens in place.
      return false
    }
  } catch {
    // why: an index this probe can't read is rebuilt from the org files, which hold everything a load builds.
    return true
  } finally {
    try {
      db.close()
    } catch {
      // why: the probe's handle is read-only, so a failed close leaves nothing unwritten, and the index is opened again either way.
    }
  }
}

/**
 * The zone the kept index in `dir` was read in, read without a write (the
 * index opened read-only, as `rebuildNeeded` opens it); null with no index,
 * one that won't open or read, or one that records none. The open takes its
 * zone from here when the folder's settings file records none that reads
 * (backlog #1346).
 */
export function keptIndexZone(dir: string): string | null {
  const file = join(dir, DB_FILENAME)
  if (statSync(file, { throwIfNoEntry: false }) === undefined) return null
  let db: Database | null = null
  try {
    db = new Sqlite(file, { readonly: true, fileMustExist: true })
    return (db.prepare('SELECT zone FROM index_zone WHERE id = 1').pluck().get() as string | undefined) ?? null
  } catch {
    // why: an index that won't open or read has no zone to offer; the open falls back to the Mac's, and the index's own checks decide whether it serves.
    return null
  } finally {
    try {
      db?.close()
    } catch {
      // why: the handle is read-only, so a failed close leaves nothing unwritten.
    }
  }
}

/** Open the index in `dir` for the workspace folder `folder`. */
export function openWorkspaceIndex(dir: string, folder: string, opts: OpenOptions): OpenedWorkspace {
  const start = performance.now()
  const now = opts.now ?? Date.now
  const staging = orgWriteStaging(dir)
  const copies = new LastWritten(lastWrittenDir(dir))
  let left: string[] = []
  /** What the open couldn't read: a place or a file, with its error's code (#1345). */
  const unread = new Map<string, string>()
  const done = (db: Database, path: LaunchPath, builtBy?: string, heldBack?: boolean): OpenedWorkspace => ({
    ok: true,
    db,
    path,
    ms: Math.round(performance.now() - start),
    ...(builtBy === undefined ? {} : { builtBy }),
    leftOut: left,
    ...(heldBack === true ? { heldBack } : {}),
    unread,
  })
  /** The open's write of the files: none while another computer writes them (EA13b), which holds them back. */
  const hold = opts.named?.leave === true
  /** How the JSON copies are taken (EA13c): a version a computer named is its write. */
  const copyRules: CopyRules | undefined = opts.named === undefined ? undefined : { named: opts.named.copy, leave: hold }

  let listing: FolderListing
  try {
    // A save of several files cut short lands first.
    if (finishOrgWrite(folder, staging)) console.log('[startup] a save of several files was cut short; its renames are finished')
    listing = listOrgFiles(folder)
  } catch (error) {
    // why: the error goes back in the result, and every caller logs it or throws it; nothing was written yet.
    return { ok: false, error }
  }
  // A folder that won't list is no workspace this open can read.
  const rootCode = listing.unread.get('')
  if (rootCode !== undefined) return { ok: false, error: unreadError(folder, '', rootCode) }
  // A workspace folder holds its home.org, or iCloud's placeholder of it (#1363): without it nothing is loaded, or written.
  if (!listing.files.has(HOME_FILE) && listing.unread.get(HOME_FILE) !== CLOUD_ONLY_CODE) return { ok: false, error: new Error(`${folder} holds no ${HOME_FILE}`) }
  left = [...listing.files.keys()].filter(p => !namedByLayout(p)).sort()
  // The folder's copies, read once for the open's rules (V2), the Graph's
  // places by group (EA14d, part 5), and its trash (EA4). A fresh open
  // (part 8) skips the passes that read them, so they are read on need.
  let settledMemo: ReturnType<typeof readCopies> | null = null
  const settled = () => (settledMemo ??= readCopies(folder, now()))
  let placeFilesMemo: ReturnType<typeof readPlaceFiles> | null = null
  const placeFiles = () => (placeFilesMemo ??= readPlaceFiles(folder))
  let trashFile = readTrashFile(folder)

  /** The files as found went into the history once, before anything writes them. */
  let foundRecorded = false
  let kept: Database | null = null
  // An index at a version this build doesn't read is rebuilt, with what a
  // load can't rebuild read straight off its tables.
  let stale: LocalState | null = null
  if (existsSync(join(dir, DB_FILENAME))) {
    try {
      kept = openDatabase(dir)
    } catch (err) {
      if (err instanceof IndexVersionMismatch) {
        console.info(`[startup] ${err.message}; building it again from the files`)
        stale = readStaleLocalState(join(dir, DB_FILENAME))
      } else {
        console.error('[startup] the index failed to open; building it again:', err)
      }
      removeIndex(dir)
    }
  }

  if (kept !== null && opts.rebuild !== true && opts.content === undefined) {
    try {
      let state = readOrgFileState(kept)
      const records = readOrgFileRecords(kept)
      // The files whose text differs from what the index recorded, read; those that won't read are unread (#1345), and so is one whose bytes a sync service keeps online only, which a read here would download (#1399).
      const changed = changedFiles(folder, records, namedByLayout, withOnlineOnly(folder, listing, () => records, namedByLayout), undefined, undefined, undefined, unread)
      for (const [key, code] of unread) {
        console.error(
          `[startup] ${key === '' ? 'the workspace folder' : key} could not be read (${code}): its rows stay as the index holds them, and the session reads it again`,
        )
      }
      // A file held back that changed outside Aleph: the index holds an edit the files lack, and the file wins through a rebuild.
      const heldChanged = !hold && changed.size > 0 && readAheadIfAny(kept).some(path => changed.has(path))
      // Those another computer wrote, recorded as written; with another
      // writing now, those changed outside Aleph left to it (EA13b).
      let trashLeft = false
      if (opts.named !== undefined) {
        const found = new Map<string, OrgFileRecord>()
        const gone: string[] = []
        for (const [path, text] of [...changed]) {
          if (opts.named.file(path, text === null ? null : blobId(text))) {
            if (text === null) gone.push(path)
            else found.set(path, recordOf(folder, path, text))
            copies.write(new Map([[path, text]]))
            records.delete(path)
            if (text !== null) records.set(path, present(found.get(path)))
            changed.delete(path)
          } else if (opts.named.leave) changed.delete(path)
        }
        if (found.size > 0 || gone.length > 0) recordFound(kept, found, gone)
        if (trashFile.kind === 'text' && !trashFileStands(trashRecord(kept), trashFile)) {
          if (opts.named.trash(trashFile.sha256)) recordFile(kept, TRASH_FILE, trashFile.sha256, now())
          else trashLeft = opts.named.leave
        }
      }
      // What Aleph last wrote to each file, kept beside the index: a file
      // still as Aleph wrote it gives its copy when the copy is missing.
      for (const path of records.keys()) if (!changed.has(path) && !copies.has(path) && !isUnread(unread, path)) copies.copyFrom(folder, path)
      // The history has Aleph's last write before anything after it, unless
      // a rename's holders were left behind in it (a quit or a crash
      // mid-catch-up): the session's catch-up ends in that version (EA15b part 2c).
      if (!labelsBehind(kept)) opts.history?.catchUp(new Map([...records].map(([path, r]) => [path, r.blob])), path => copies.fileOf(path))
      let matches = state !== null && records.size > 0 && changed.size === 0
      let path: LaunchPath = 'kept'
      // Another version of the load built it: it serves, when the caller
      // rebuilds behind the window, and what the open writes says so.
      const serves = state !== null && (state.loadVersion === opts.loadVersion || opts.behind === true)
      const version = state?.loadVersion ?? opts.loadVersion
      if (state !== null && records.size > 0 && !matches) {
        // The files changed outside Aleph since Aleph last wrote them, while
        // Aleph was closed: they load, and the history keeps them as an edit
        // made outside (LR1, Miguel's answer of 2026-10-19). An index holding
        // an edit the files lack (Aleph stopped within a second of it) has its
        // version kept in the history first.
        if (state.dirty || heldChanged) {
          const held = renderFolder(kept).files
          const ours = new Map<string, string | null>([...held].filter(([p, text]) => records.get(p)?.blob !== blobId(text)))
          for (const p of records.keys()) if (!held.has(p)) ours.set(p, null)
          opts.history?.record(ours, 'aleph')
        }
        opts.history?.record(changed, 'outside')
        foundRecorded = true
        // A clean index this load built takes them by heading (EA11): from
        // what Aleph last wrote, which it holds, to the files, and writes back
        // what the passes changed. Otherwise it is built again, below.
        if (opts.reload !== undefined && !state.dirty && serves && !heldChanged) {
          const last = copies.readAll(records.keys())
          const found = withChanges(last, changed)
          const before = { text: joinFolder(last).text, trash: renderTrash(kept, renderFolder(kept).written).text }
          const trash = trashToLoad(trashFile, trashRecord(kept), () => ownTrash(present(kept)))
          if (opts.reload(kept, before, { text: joinFolder(found).text, trash }).ok) {
            writeWorkspaceFiles(kept, folder, dir, version, now(), found, true, trashFile, false, unread)
            trashFile = readTrashFile(folder)
            state = readOrgFileState(kept)
            matches = true
            path = 'reloaded'
          }
        }
      }
      if (state !== null && matches) {
        // The jobs process built or joined this index within this open
        // (part 8): every pass below ran there moments ago, with the lock
        // held and nothing written since, so the continuation returns on
        // its reads alone.
        if (opts.fresh === true && serves && !state.dirty) {
          return done(kept, path, version === opts.loadVersion ? undefined : version)
        }
        // The index holds an edit the files lack, and nothing else has
        // written them since Aleph did: writing the index loses nothing.
        if (state.dirty) {
          if (hold) holdWorkspaceFiles(kept, folder, dir, version, now(), blobs(readOrgFileRecords(kept)))
          else writeWorkspaceFiles(kept, folder, dir, version, now(), blobs(readOrgFileRecords(kept)), false, undefined, false, unread)
          trashFile = readTrashFile(folder)
          path = 'recovered'
        }
        // The kept index stands with the trash file as this Mac left it: one
        // another writer changed is loaded, joined by this Mac's newer
        // entries. A binding, an Extends, a child tag or a task setting naming
        // a definition or a tag in the trash is one no load keeps
        // (`namesTrashedSchema`): the index is rebuilt, once.
        if (serves && (trashLeft || trashFileStands(trashRecord(kept), trashFile)) && !namesTrashedSchema(kept)) {
          // A year, month or day the files leave out stays, with its id: a
          // page, an undo step or Recent may name it (`keepCalendarBlocks`).
          const unwritten = unwrittenBlocks(kept).filter(id => !isCalendarBlock(kept, id))
          const zone = readIndexZone(kept)
          if (zone !== opts.zone) console.log(`[startup] the index read the files' times in ${zone}; reading them in ${opts.zone}`)
          else if (!needsRebuild(kept, unwritten)) {
            settleFieldSources(kept)
            settleTrails(kept)
            settleSearchQueries(kept)
            if (compactUnwritten(kept, unwritten, now()).length > 0) {
              if (hold) holdWorkspaceFiles(kept, folder, dir, version, now(), blobs(readOrgFileRecords(kept)))
              else writeWorkspaceFiles(kept, folder, dir, version, now(), blobs(readOrgFileRecords(kept)), false, undefined, false, unread)
            } else if (unwritten.length > 0) {
              kept.prepare('DELETE FROM org_unwritten').run()
            }
            // The compaction's deletes logged the blocks it dropped: the log
            // ends the open empty (EA15b part 6).
            if (unwritten.length > 0) settleOwedFields(kept)
            // What the trash holds, settled however the session ended (EA4).
            settleTrashHeld(kept)
            // A trash file gone from the folder, or unreadable, is written
            // again from the index; its record says nothing of it now. One
            // kept online only keeps its record and waits (#1400).
            if (trashFile.kind !== 'text' && trashFile.kind !== 'away' && !hold) {
              forgetFile(kept, TRASH_FILE)
              if (trashShown(kept).length > 0) writeTrashFile(kept, folder, renderTrash(kept, renderFolder(kept).written), now())
            }
            // The folder's copies, reconciled in place, and the places' groups
            // that changed taken as their layout; the session writes them.
            reconcileKept(kept, settled(), copyRules)
            settleCopies(kept, folder, settled(), now(), copyRules)
            takePlaces(kept, placeFiles(), copyRules, readRecords(kept), now())
            return done(kept, path, version === opts.loadVersion ? undefined : version)
          }
        }
      }
    } catch (err) {
      console.error('[startup] the index failed to catch up with the files; building it again:', err)
    }
  }

  // A rebuild reads every file, one whose bytes are online only too, which downloads as it is read (#1399): the kept open's note of one goes.
  for (const [key, code] of [...unread]) if (code === ONLINE_ONLY_CODE) unread.delete(key)
  // Every file is read: a rebuild loads them all.
  let found: Map<string, string>
  try {
    // A file iCloud keeps online only is asked for, and the open job waits for it (#1363); a place or a file that still won't
    // read refuses the rebuild (#1345): an index built without it would drop its rows.
    listing = waitForCloud(folder, listing, opts.cloudWaitMs ?? 0, namedByLayout)
    found = readOrgTexts(folder, [...wholeListing(folder, listing, namedByLayout).keys()].filter(namedByLayout))
  } catch (error) {
    // why: the error goes back in the result, and every caller logs it or throws it; the files were only read.
    return { ok: false, error }
  }
  // The note a rename's catch-up left in the folder (EA15b part 2d): the
  // nodes whose holders' files may still hold a name they had, which the
  // load reads as following them.
  const behind = readLabelsNote(folder)
  // A history read in from the folder's bundle holds no word of what Aleph
  // last wrote here: files that differ from its last version changed
  // outside Aleph (V2, docs/plans/v2-self-contained-workspace.md). With a
  // note naming a node, the files as found are half caught up, and no
  // version of their own (docs/plans/ea15-the-budgets.md, part 2d, decision
  // 17): the version after the catch-up takes every file, as after a quit
  // mid-catch-up on the kept index.
  if (!foundRecorded && behind.size === 0) opts.history?.recordAll(found, opts.history.fromBundle === true ? 'outside' : 'aleph')
  const local = (kept === null ? stale : readLocalState(kept)) ?? NO_LOCAL_STATE
  const heldBack = (local.ahead?.length ?? 0) > 0
  // The trash the rebuild loads, read off the old index before it closes
  // when it is to join another writer's file, or stand for a missing one.
  const trash = opts.trash ?? trashToLoad(trashFile, local.records.get(TRASH_FILE) ?? null, kept === null ? null : () => ownTrash(kept))
  try {
    kept?.close()
  } catch {
    // why: the old index is closed only so the rebuilt one can take its name; should the name stay taken, the rebuild's replace fails and comes back in the result below, with the org files untouched.
  }

  let db: Database
  try {
    db = rebuildInto(dir, opts.content ?? joinFolder(found).text, (d, c) => { opts.load(d, c, trash, behind) }, { ...local, ...seedCopies(local, settled(), copyRules) })
  } catch (error) {
    // why: the error goes back in the result, and every caller logs it or throws it; the org files are untouched, so the next open builds again.
    return { ok: false, error }
  }
  // What the repair passes changed reaches the files, and the record starts.
  // A write that fails leaves no record, so the next open rebuilds again.
  // Another computer writing the files, nothing is written: held back.
  try {
    if (hold) holdWorkspaceFiles(db, folder, dir, opts.loadVersion, now(), found)
    else writeWorkspaceFiles(db, folder, dir, opts.loadVersion, now(), found, true, trashFile, true)
  } catch (err) {
    console.error('[org] the write after the load failed:', err)
  }
  settleCopies(db, folder, settled(), now(), copyRules)
  // The places' groups that changed since the old index knew them, taken over
  // the layout it carried (EA14d, part 5).
  takePlaces(db, placeFiles(), copyRules, local.records, now())
  return done(db, 'rebuilt', undefined, heldBack)
}

/** The records as the blobs the folder holds, for `writeWorkspaceFiles` to compare. */
function blobs(records: ReturnType<typeof readOrgFileRecords>): Map<string, { blob: string }> {
  return new Map([...records].map(([path, r]) => [path, { blob: r.blob }]))
}

/** The trash of an index about to be rebuilt; an index that can't render it gives none. */
function ownTrash(db: Database): ReturnType<typeof renderTrash> {
  try {
    return renderTrash(db, renderFolder(db).written)
  } catch (err) {
    console.error('[startup] the old index’s trash could not be read; the folder’s stands:', err)
    return { text: '', held: new Set(), trashed: new Set(), reads: new Set(), entries: [] }
  }
}

/**
 * Write the index to the folder's files, and its trash to the trash file
 * first, and record what each holds: the open's write, which a session's
 * save matches (`OrgWriter`, `TrashFile`). `onDisk` is what the folder
 * holds now, as texts the open read or as the blobs the index recorded:
 * only a file whose text differs is written, and a file the layout names
 * that the index no longer writes is removed. `whole` keeps every file's
 * text as what Aleph last wrote (`LastWritten`); otherwise the files
 * written. `found` is the trash file the open read, which it may write
 * over: the open loaded it. `markCopies`, with `whole`, marks every copy as
 * the writer's render: the rebuild's write, whose copies are a full render
 * of the index the session opens, so its first save into a file starts from
 * them and renders no file whole (EA15b part 2d). `unread` names what the
 * open couldn't read (#1345): such a file is neither written nor recorded,
 * keeps Aleph's copy, and is held back (`org_files_ahead`) when the index
 * renders it otherwise.
 */
export function writeWorkspaceFiles(
  db: Database,
  folder: string,
  indexDir: string,
  loadVersion: string,
  now: number,
  onDisk: ReadonlyMap<string, string | { blob: string }>,
  whole: boolean,
  found?: FoundText,
  markCopies = false,
  unread: ReadonlyMap<string, string> = new Map(),
): void {
  const { files, written } = renderFolder(db)
  const trash = renderTrash(db, written)
  if (!writeTrashFile(db, folder, trash, now, found?.kind === 'text' ? found.sha256 : undefined)) {
    console.error(`[workspace] .aleph/${TRASH_FILE} changed outside Aleph, or is kept online only, while it opened: left as it is`)
  }
  const out = (path: string) => isUnread(unread, path)
  /** The files the open may write: those it read. */
  const shown = new Map([...files].filter(([path]) => !out(path)))
  const blob = (v: string | { blob: string }) => (typeof v === 'string' ? blobId(v) : v.blob)
  const differs = (path: string, text: string) => {
    const was = onDisk.get(path)
    return was === undefined || blob(was) !== blobId(text)
  }
  const changes = new Map<string, string | null>()
  for (const [path, text] of shown) if (differs(path, text)) changes.set(path, text)
  for (const path of onDisk.keys()) if (!files.has(path) && namedByLayout(path) && !out(path)) changes.set(path, null)
  const { wrote, gone } = writeOrgFiles(folder, orgWriteStaging(indexDir), changes)
  // Every file the index writes is recorded, the ones it left as they were too.
  for (const [path, text] of shown) if (!wrote.has(path)) wrote.set(path, recordOf(folder, path, text))
  const stale = [...readOrgFileRecords(db).keys()].filter(path => !files.has(path) && !out(path))
  recordOrgFiles(db, wrote, [...gone, ...stale], { all: unwrittenBeside(db, leftOut(db, written), trash) }, loadVersion, now)
  // An unread file the index renders otherwise waits for the session, which writes it once it reads.
  const unreadPaths = [...new Set([...files.keys(), ...onDisk.keys()])].filter(out)
  const held = unreadPaths.filter(path => {
    const text = files.get(path)
    return text === undefined ? namedByLayout(path) : differs(path, text)
  })
  if (held.length > 0) holdBack(db, held)
  const copies = new LastWritten(lastWrittenDir(indexDir))
  if (whole) {
    copies.replaceAll(new Map([...shown, ...copies.readAll(unreadPaths)]))
    if (markCopies) copies.markRendered(shown.keys())
  } else copies.write(changes)
}

/**
 * The open's write on a computer that doesn't write the files (EA13b,
 * docs/plans/ea13-devices-in-sync.md, §6): nothing is written. The files are
 * recorded as the folder holds them (`onDisk`, texts the open read or the
 * blobs the index recorded), and those the index renders otherwise held back
 * (`org_files_ahead`), for when it holds the role.
 */
export function holdWorkspaceFiles(
  db: Database,
  folder: string,
  indexDir: string,
  loadVersion: string,
  now: number,
  onDisk: ReadonlyMap<string, string | { blob: string }>,
): void {
  const { files, written } = renderFolder(db)
  const trash = renderTrash(db, written)
  const blob = (v: string | { blob: string }) => (typeof v === 'string' ? blobId(v) : v.blob)
  const ahead: string[] = []
  for (const [path, text] of files) {
    const was = onDisk.get(path)
    if (was === undefined || blob(was) !== blobId(text)) ahead.push(path)
  }
  for (const path of onDisk.keys()) if (!files.has(path) && namedByLayout(path)) ahead.push(path)
  const records = new Map<string, OrgFileRecord>()
  const texts = new Map<string, string>()
  for (const [path, v] of onDisk) {
    if (!namedByLayout(path) || typeof v !== 'string') continue
    records.set(path, recordOf(folder, path, v))
    texts.set(path, v)
  }
  const unwritten = { all: unwrittenBeside(db, leftOut(db, written), trash) }
  recordOrgFiles(db, records, [], unwritten, loadVersion, now)
  recordAhead(db, ahead, unwritten)
  const copies = new LastWritten(lastWrittenDir(indexDir))
  if (texts.size > 0) copies.replaceAll(texts)
  // What the index renders otherwise, held back, starts from no copy (EA15b).
  else copies.unmark(ahead)
}

/** What a load can't rebuild: the graph's node positions and image rows'
 *  resized widths (A2), with the record of the folder's files (V2, EA4);
 *  and the placements' ids, which a load mints afresh. */
export interface LocalState extends LocalCopies {
  /**
   * The windows key each row by its placement's id, and so do a row's
   * collapse state and the undo steps: a rebuild that kept them would
   * otherwise remount every row, losing the caret, and open or close rows
   * at random (LR1, a reload in place). A placement is known by its block
   * and its parent, one per pair.
   */
  placements: Array<{ id: string; block_id: string; parent_id: string | null }>
  /**
   * A run of the whole graph's places, by node id (EA14d, part 5): the index
   * keeps them by slot, which a rebuild gives out afresh. None from an index
   * made before them.
   */
  layout?: Array<[id: string, x: number, y: number]>
  /**
   * The years, months and days, with their ids: the file leaves out a day
   * holding no rows, and a load would make it again with another id, leaving
   * a page on it empty (`keepCalendarBlocks`).
   */
  calendar: KeptCalendarBlock[]
  /** The files it held back (EA13b, `org_files_ahead`); none from an index made before them. */
  ahead?: string[]
}

/** No old index, or one that can't be read: the folder's copies alone. */
export const NO_LOCAL_STATE: LocalState = { positions: [], assetWidths: [], settings: [], records: new Map(), placements: [], calendar: [] }

export function readLocalState(db: Database): LocalState | null {
  try {
    return {
      positions: db
        .prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions')
        .all() as LocalState['positions'],
      assetWidths: db
        .prepare('SELECT block_id, path, width, updated_at FROM asset_widths')
        .all() as LocalState['assetWidths'],
      settings: readSettingsIfAny(db),
      records: readRecords(db),
      placements: db.prepare('SELECT id, block_id, parent_id FROM placements').all() as LocalState['placements'],
      layout: readLayoutIfAny(db),
      calendar: readCalendarBlocks(db),
      ahead: readAheadIfAny(db),
    }
  } catch (err) {
    console.error('[startup] the old index could not be read; its graph positions and widths come from the folder alone:', err)
    return null
  }
}

/** The layout's places an index keeps, when it is one that keeps them (EA14d, part 5). */
function readLayoutIfAny(db: Database): Array<[id: string, x: number, y: number]> {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'graph_layout'").pluck().get() !== undefined
  return has ? layoutById(db) : []
}

/** The settings an index keeps, when it is one that keeps them (EA13c). */
function readSettingsIfAny(db: Database): LocalState['settings'] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'workspace_settings'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT key, value, updated_at FROM workspace_settings').all() as LocalState['settings']) : []
}

/** The files an index held back, when it is one that keeps them (EA13b). */
export function readAheadIfAny(db: Database): string[] {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'org_files_ahead'").pluck().get() !== undefined
  return has ? (db.prepare('SELECT path FROM org_files_ahead').pluck().all() as string[]) : []
}

/** The local state of an index at another version, opened read-only as it is. */
function readStaleLocalState(path: string): LocalState | null {
  let db: Database | null = null
  try {
    db = new Sqlite(path, { readonly: true })
    return readLocalState(db)
  } catch (err) {
    console.error('[startup] the old index could not be read; its graph positions and widths come from the folder alone:', err)
    return null
  } finally {
    db?.close()
  }
}

/** Give each placement the id it had in the index the rebuild replaces. */
function keepPlacementIds(db: Database, placements: LocalState['placements']): void {
  try {
    const keep = db.prepare('UPDATE placements SET id = ? WHERE block_id = ? AND parent_id IS ? AND id != ?')
    db.transaction(() => {
      for (const p of placements) keep.run(p.id, p.block_id, p.parent_id, p.id)
    })()
  } catch (err) {
    // The rows remount; nothing in the index depends on the ids.
    console.error('[startup] the placements’ ids could not be kept through the rebuild:', err)
  }
}

/**
 * Load `content` into a fresh index named `name` in `dir`, carrying what a
 * load can't rebuild (`local`), and close it: a rebuild's first half, which
 * the background rebuild runs in the jobs process (EA11; EA15b part 8,
 * `./workspace-jobs.ts`).
 */
export function buildIndex(
  dir: string,
  name: string,
  content: string,
  load: (db: Database, content: string) => void,
  local: LocalState,
): void {
  removeIndex(dir, name)
  const db = openDatabase(dir, name)
  try {
    // Positions and widths name blocks the load has not made yet.
    db.pragma('foreign_keys = OFF')
    db.transaction(() => {
      const position = db.prepare(
        'INSERT OR IGNORE INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)',
      )
      for (const r of local.positions) position.run(r.node_id, r.x, r.y, r.updated_at)
      const width = db.prepare(
        'INSERT OR IGNORE INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)',
      )
      for (const r of local.assetWidths) width.run(r.block_id, r.path, r.width, r.updated_at)
      const setting = db.prepare('INSERT OR IGNORE INTO workspace_settings (key, value, updated_at) VALUES (?, ?, ?)')
      for (const r of local.settings) setting.run(r.key, r.value, r.updated_at)
    })()
    db.pragma('foreign_keys = ON')
    load(db, content)
    keepCalendarBlocks(db, local.calendar)
    keepLayout(db, local.layout ?? [])
    keepPlacementIds(db, local.placements)
    db.close()
  } catch (err) {
    try {
      db.close()
    } catch {
      // why: the failed build is closed only to be removed; the next line removes it and the error is rethrown below.
    }
    removeIndex(dir, name)
    throw err
  }
}

/**
 * What a load can't rebuild, carried from the index `from` into `db`, one
 * built from the files: graph positions and the layout's, image widths, the record of the
 * folder's files and the calendar's own days, as `from` holds them now. The
 * rebuild behind the window's swap (EA11, §2); the places' ids came with the
 * build, and its catch-up took the rest.
 */
export function carryLocalState(db: Database, from: Database): void {
  const positions = from.prepare('SELECT node_id, x, y, updated_at FROM graph_node_positions').all() as LocalState['positions']
  const widths = from.prepare('SELECT block_id, path, width, updated_at FROM asset_widths').all() as LocalState['assetWidths']
  const settings = readSettingsIfAny(from)
  const records = readRecords(from)
  const calendar = readCalendarBlocks(from)
  // The Library's view, which no file holds (EA12c).
  const libraryView = from.prepare('SELECT * FROM block_views WHERE block_id = ?').get(LIBRARY_BLOCK_ID) as Record<string, unknown> | undefined
  db.pragma('foreign_keys = OFF')
  try {
    db.transaction(() => {
      db.prepare('DELETE FROM graph_node_positions').run()
      const position = db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of positions) position.run(r.node_id, r.x, r.y, r.updated_at)
      db.prepare('DELETE FROM asset_widths').run()
      const width = db.prepare('INSERT INTO asset_widths (block_id, path, width, updated_at) VALUES (?, ?, ?, ?)')
      for (const r of widths) width.run(r.block_id, r.path, r.width, r.updated_at)
      db.prepare('DELETE FROM workspace_settings').run()
      const setting = db.prepare('INSERT INTO workspace_settings (key, value, updated_at) VALUES (?, ?, ?)')
      for (const r of settings) setting.run(r.key, r.value, r.updated_at)
      for (const [name, r] of records) recordFile(db, name, r.sha256, r.writtenAt)
      db.prepare('DELETE FROM block_views WHERE block_id = ?').run(LIBRARY_BLOCK_ID)
      if (libraryView !== undefined) {
        const columns = Object.keys(libraryView)
        db.prepare(`INSERT INTO block_views (${columns.map(quoteIdent).join(', ')}) VALUES (${placeholders(columns.length)})`).run(...columns.map(c => libraryView[c]))
      }
    })()
  } finally {
    db.pragma('foreign_keys = ON')
  }
  keepCalendarBlocks(db, calendar)
  keepLayout(db, readLayoutIfAny(from), true)
}

/** Give the index `name` in `dir` the index's own name, the old one gone; it must be closed. */
export function replaceIndex(dir: string, name: string): void {
  removeIndex(dir)
  const from = indexFiles(name)
  const to = indexFiles(DB_FILENAME)
  for (let i = 0; i < from.length; i++) {
    const src = join(dir, present(from[i]))
    if (existsSync(src)) renameSync(src, join(dir, present(to[i])))
  }
}

/**
 * Load `content` into a fresh index beside the old one, then give it the old
 * one's name. Filling an empty index takes half as long as emptying a full
 * one and filling it again. The old index must be closed.
 */
function rebuildInto(
  dir: string,
  content: string,
  load: (db: Database, content: string) => void,
  local: LocalState,
): Database {
  const fresh = `${DB_FILENAME}.new`
  buildIndex(dir, fresh, content, load, local)
  replaceIndex(dir, fresh)
  return openDatabase(dir)
}
