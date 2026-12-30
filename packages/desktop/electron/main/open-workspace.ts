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
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { HOME_FILE, joinFolder, namedByLayout } from '@aleph/org'
import { placeholderByCode, present, now as clockNow } from '@aleph/shared'
import { DB_FILENAME, INDEX_VERSION, IndexVersionMismatch, openDatabase, removeIndex } from './db/index.js'
import { BASELINE_VERSION } from './db/schema.js'
import { DocumentTriggers, type Dropped } from './document/triggers.js'
import { dropsAtThisOpen, waitingForPlaceAt } from './document/unplaced.js'
import { standingNowhere } from './services/node-places.js'
import {
  compactUnwritten,
  namesTrashedSchema,
  needsRebuild,
  settleFieldSources,
  settleSearchQueries,
  settleTrails,
} from './org-sync/compact.js'
import { renderFolder } from './org-sync/sync.js'
import { returningRows } from './org-sync/returning.js'
import { labelsBehind } from './org-sync/org-writer.js'
import type { BehindEntry } from './services/labels-behind.js'
import { renderTrash, trashShown } from './org-sync/trash-render.js'
import { settleOwedFields } from './services/tag-fields.js'
import { settleTrashHeld } from './services/trash-held.js'
import { NO_LOCAL_STATE, buildIndex, droppedBy, lastWriteIds, readAheadIfAny, readLocalState, readStaleLocalState, replaceIndex, type LocalState } from './local-state.js'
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
  type OrgFileState,
} from './org-file-state.js'
import type { HistoryWriter } from './history/workspace-history.js'
import { carryRecords, readRebuildFiles, type AwayFiles, type AwayWait } from './rebuild-files.js'
import {
  forgetFile,
  readCopies,
  readRecords,
  recordFile,
  reconcileKept,
  seedCopies,
  settleCopies,
  type CopyRules,
  type FileRecord,
  type FoundText,
  type Recorded,
} from './workspace-files.js'
import {
  TRASH_FILE,
  readTrashFile,
  stampTrash,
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
  recordOf,
  unreadError,
  withChanges,
  withOnlineOnly,
  writeOrgFiles,
  type FileMark,
  type FolderChanges,
  type FolderListing,
  type FolderTexts,
} from './workspace-folder.js'

// What a load can't rebuild moved to `local-state.ts`; the session's files still import these from here.
export { carryLocalState, readAheadIfAny, replaceIndex } from './local-state.js'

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
       * What a rebuild built the index without that the index before it left
       * out of the files (#2016), with the lists it emptied and the trash
       * rows it left out of blocks it holds (#2126): the session names it for
       * the shared record.
       */
      dropped?: Dropped
      /**
       * What the open couldn't read (#1345, docs/plans/unread-files.md): a
       * place or a file, with the error's code. Its rows stay as the index
       * holds them, nothing writes it, and the session reads it again.
       */
      unread: ReadonlyMap<string, string>
    }
  | {
      ok: false
      error: unknown
      /** What the rebuild can't go on without, kept online only (#1420): the open job waits for it, and opens again. */
      away?: AwayFiles
      /** The open put what it found into History before it gave up, which the open that follows is told (`OpenOptions.recorded`). */
      recorded?: true
      /** The kept index can't serve, and nothing was rebuilt: the caller asked to have the rebuild elsewhere (`OpenOptions.handOver`). */
      handedOver?: true
    }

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
   * What a rebuild does about a file kept online only that Aleph can't go on
   * without (#1420, `rebuild-files.ts`): asked for, and the rebuild refused
   * with its code; `wait`, the open job's, named for it to wait for
   * (`when-here.ts`), a recorded file under a placeholder too; `waited`, once
   * its wait is out, refused with nothing asked again.
   */
  away?: AwayWait
  /** The index is never built again here: when the kept one can't serve, the open gives up just before the rebuild, for the jobs process to run it (#1420). */
  handOver?: boolean
  /** The open given up before this one put the index's own version and the files changed outside Aleph into History (#1420): this one records what has changed since. */
  recorded?: boolean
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
  /** An edit made outside Aleph on an older version (#1855, `outside-base.ts`): merged with that version before `take`; absent, it reads as any other. */
  older?: (kept: Database, marks: ReadonlyMap<string, FileMark>, last: FolderTexts, found: FolderTexts, take: (text: string) => boolean) => boolean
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
 * What one open holds from step to step (docs/plans/open-workspace-split.md):
 * its inputs, and what its steps read and settle.
 */
interface OpenRun {
  readonly dir: string
  readonly folder: string
  readonly opts: OpenOptions
  readonly start: number
  readonly now: () => number
  readonly copies: LastWritten
  /** What the open couldn't read: a place or a file, with its error's code (#1345). */
  readonly unread: Map<string, string>
  /** The open's write of the files: none while another computer writes them (EA13b), which holds them back. */
  readonly hold: boolean
  /** How the JSON copies are taken (EA13c): a version a computer named is its write. */
  readonly copyRules: CopyRules | undefined
  left: string[]
  listing: FolderListing
  /** The trash file as the open looked at it: left unread at the size and time the kept index recorded (#1423). */
  trashLook: FoundText | Recorded
  /** The trash file whole, for a load: one left unread is read as this is asked for. */
  readonly trashFile: FoundText
  /** The files as found went into the history once, before anything writes them. */
  foundRecorded: boolean
  kept: Database | null
  /** An index at a version this build doesn't read is rebuilt, with what a load can't rebuild read straight off its tables. */
  stale: LocalState | null
  settledMemo: ReturnType<typeof readCopies> | null
  placeFilesMemo: ReturnType<typeof readPlaceFiles> | null
}

/** What the catch-up of a kept index reads and judges. */
interface KeptRun {
  readonly kept: Database
  state: OrgFileState | null
  readonly records: ReturnType<typeof readOrgFileRecords>
  readonly changed: ReturnType<typeof changedFiles>
  /** What each changed file's written mark says (#1845). */
  readonly marks: ReadonlyMap<string, FileMark>
  readonly heldChanged: boolean
  trashLeft: boolean
  /** A file as recorded has no copy, and is kept online only (#1420). */
  uncopied: boolean
  matches: boolean
  path: LaunchPath
  serves: boolean
  version: string
}

type Listed = { ok: true; listing: FolderListing } | { ok: false; error: unknown }

/** Open the index in `dir` for the workspace folder `folder`. */
export function openWorkspaceIndex(dir: string, folder: string, opts: OpenOptions): OpenedWorkspace {
  const start = performance.now()
  const now = opts.now ?? clockNow
  const staging = orgWriteStaging(dir)
  const copies = new LastWritten(lastWrittenDir(dir))
  const hold = opts.named?.leave === true
  const copyRules: CopyRules | undefined = opts.named === undefined ? undefined : { named: opts.named.copy, leave: hold }
  const listed = listFolder(folder, staging)
  if (!listed.ok) return listed
  const run: OpenRun = {
    dir,
    folder,
    opts,
    start,
    now,
    copies,
    unread: new Map<string, string>(),
    hold,
    copyRules,
    left: [...listed.listing.files.keys()].filter(p => !namedByLayout(p)).sort(),
    listing: listed.listing,
    trashLook: { kind: 'missing' },
    get trashFile() {
      return wholeTrash(run)
    },
    foundRecorded: opts.recorded === true,
    kept: null,
    stale: null,
    settledMemo: null,
    placeFilesMemo: null,
  }
  openKept(run)
  lookAtTrash(run)
  if (run.kept !== null && opts.rebuild !== true && opts.content === undefined) {
    // The document's triggers, from the open's first write into the kept index (#114): what the
    // open drops or reads again by heading is named as a session's write is, and the document,
    // which finds them installed, takes it at its open. A rebuild closes the connection, and them.
    new DocumentTriggers(run.kept).install()
    try {
      const opened = catchUpKept(run, run.kept)
      if (opened !== null) return opened
    } catch (err) {
      console.error('[startup] the index failed to catch up with the files; building it again:', err)
    }
  }
  if (opts.handOver === true) return givenUp(run, { ok: false, error: new Error('the kept index can’t serve, and its rebuild was handed over'), handedOver: true })
  return rebuildFromFiles(run)
}

/** The open's result: the index and how it was reached. */
function done(run: OpenRun, db: Database, path: LaunchPath, builtBy?: string, { heldBack, dropped }: { heldBack?: boolean; dropped?: Dropped } = {}): OpenedWorkspace {
  return {
    ok: true,
    db,
    path,
    ms: Math.round(performance.now() - run.start),
    ...(builtBy === undefined ? {} : { builtBy }),
    leftOut: run.left,
    ...(heldBack === true ? { heldBack } : {}),
    ...(dropped === undefined || (dropped.blocks.length === 0 && dropped.lists.length === 0 && dropped.untrashed === undefined && dropped.missed === undefined) ? {} : { dropped }),
    unread: run.unread,
  }
}

/** What an index recorded of each file in `.aleph/`, by its name. */
type Records = ReadonlyMap<string, FileRecord>

/**
 * The folder's copies, read once for the open's rules (V2), and the Graph's places by group (EA14d, part 5): those at
 * the size and time `records` has are left unread (#1423), but by a rebuild somebody asked for, which reads them all.
 * A fresh open (part 8) skips the passes that read them, so they are read on need.
 */
const settled = (run: OpenRun, records: Records) => (run.settledMemo ??= readCopies(run.folder, run.now(), rebuildAsked(run) ? undefined : records))
const placeFiles = (run: OpenRun, records: Records) => (run.placeFilesMemo ??= readPlaceFiles(run.folder, rebuildAsked(run) ? undefined : records))

/** Rebuild Index, or a rebuild from nothing: not a reload's, whose session gives its trash. */
const rebuildAsked = ({ opts }: OpenRun): boolean => opts.rebuild === true && opts.trash === undefined

/** The trash file looked at: as the kept index recorded it, it is left unread. */
function lookAtTrash(run: OpenRun): void {
  run.trashLook = readTrashFile(run.folder, run.kept === null ? null : trashRecord(run.kept))
}

/** The trash file for a load, read whole: one left unread is read now. */
function wholeTrash(run: OpenRun): FoundText {
  if (run.trashLook.kind !== 'recorded') return run.trashLook
  const read = readTrashFile(run.folder)
  run.trashLook = read
  return read
}

/** Finish a cut-short save and list the folder; a folder that is no workspace this open can read fails here. */
function listFolder(folder: string, staging: string): Listed {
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
  // A workspace folder holds its home.org, or a sync service's placeholder of it (#1363, #1942): without it nothing is loaded, or written.
  if (!listing.files.has(HOME_FILE) && placeholderByCode(listing.unread.get(HOME_FILE)) === null) return { ok: false, error: new Error(`${folder} holds no ${HOME_FILE}`) }
  return { ok: true, listing }
}

/** Open the kept index; one that won't open is removed, and one at a version this build doesn't read stands until the rebuilt one takes its name, since a rebuild put off for a file that is away reads it again (#1420). */
function openKept(run: OpenRun): void {
  const { dir } = run
  if (!existsSync(join(dir, DB_FILENAME))) return
  try {
    run.kept = openDatabase(dir)
  } catch (err) {
    if (err instanceof IndexVersionMismatch) {
      console.info(`[startup] ${err.message}; building it again from the files`)
      run.stale = readStaleLocalState(join(dir, DB_FILENAME))
    } else {
      console.error('[startup] the index failed to open; building it again:', err)
      removeIndex(dir)
    }
  }
}

/** The path of a kept index that serves: the load's version that built it, when it is another one. */
function builtByOther(run: OpenRun, k: KeptRun): string | undefined {
  return k.version === run.opts.loadVersion ? undefined : k.version
}

/** The files the kept index's record says differ, read; null when the kept index can't serve as it is. */
function catchUpKept(run: OpenRun, kept: Database): OpenedWorkspace | null {
  const { folder, opts, unread, copies } = run
  const state = readOrgFileState(kept)
  const records = readOrgFileRecords(kept)
  // The files whose text differs from what the index recorded, read; those that won't read are unread (#1345), and so is one whose bytes a sync service keeps online only, which a read here would download (#1399).
  const marks = new Map<string, FileMark>()
  const changed = changedFiles(folder, records, namedByLayout, withOnlineOnly(folder, run.listing, () => records, namedByLayout), undefined, undefined, undefined, unread, marks)
  for (const [key, code] of unread) {
    console.error(
      `[startup] ${key === '' ? 'the workspace folder' : key} could not be read (${code}): its rows stay as the index holds them, and the session reads it again`,
    )
  }
  // A file held back that changed outside Aleph: the index holds an edit the files lack, and the file wins through a rebuild.
  const heldChanged = !run.hold && changed.size > 0 && readAheadIfAny(kept).some(path => changed.has(path) && changed.get(path) !== null)
  const k: KeptRun = { kept, state, records, changed, marks, heldChanged, trashLeft: false, uncopied: false, matches: false, path: 'kept', serves: false, version: opts.loadVersion }
  adoptNamed(run, k)
  // A recorded file the folder lacks keeps its rows (#2019): the session waits for it, and writes it again.
  const away = leaveAway(k)
  keepCopies(run, k, away)
  // The history has Aleph's last write before anything after it, unless
  // a rename's holders were left behind in it (a quit or a crash
  // mid-catch-up): the session's catch-up ends in that version (EA15b part 2c).
  // The open given up before this one put it there, and the files as found over it (#1420).
  if (!run.foundRecorded && !labelsBehind(kept)) opts.history?.catchUp(new Map([...records].map(([path, r]) => [path, r.blob])), path => copies.fileOf(path))
  k.matches = state !== null && records.size > 0 && changed.size === 0
  // Another version of the load built it: it serves, when the caller
  // rebuilds behind the window, and what the open writes says so.
  k.serves = state !== null && (state.loadVersion === opts.loadVersion || opts.behind === true)
  k.version = state?.loadVersion ?? opts.loadVersion
  recordOutside(run, k)
  const now = k.state
  if (now === null || !k.matches) return null
  return standKept(run, k, now)
}

/**
 * What Aleph last wrote to each file, kept beside the index: a file still as
 * Aleph wrote it gives its copy when the copy is missing, but one kept online
 * only, which the next open copies (#1420).
 */
function keepCopies(run: OpenRun, k: KeptRun, away: ReadonlySet<string>): void {
  const { copies, folder, unread } = run
  for (const path of k.records.keys()) {
    if (k.changed.has(path) || away.has(path) || copies.has(path) || isUnread(unread, path)) continue
    if (!copies.copyFrom(folder, path)) k.uncopied = true
  }
}

/** The recorded files `k.changed` holds as gone, once a writer's named removals are taken: left out of what the open reads, their rows kept. */
function leaveAway(k: KeptRun): Set<string> {
  const away = new Set([...k.changed].filter(([, text]) => text === null).map(([path]) => path))
  for (const path of away) {
    k.changed.delete(path)
    console.log(`[startup] ${path} is gone from the folder: its rows stay as the index holds them`)
  }
  return away
}

/**
 * Those another computer wrote, recorded as written: named by a writer, or
 * by their written mark (#1845); with another writing now, those changed
 * outside Aleph left to it (EA13b).
 */
function adoptNamed(run: OpenRun, k: KeptRun): void {
  const { named } = run.opts
  if (named === undefined) return
  adoptFiles(run, k, named)
  adoptNamedTrash(run, k, named)
}

type Named = NonNullable<OpenOptions['named']>

function adoptFiles(run: OpenRun, k: KeptRun, named: Named): void {
  const { kept, changed } = k
  const taken: Taken = { found: new Map(), gone: [] }
  /** Those adopted by their mark alone: their rows come by the writer's log, and the index may render them otherwise. */
  const marked = new Map<string, string>()
  for (const [path, text] of [...changed]) {
    const by = adoptedBy(k, named, path, text)
    if (by === null) {
      if (named.leave) changed.delete(path)
      continue
    }
    // A version Aleph wrote that holds rows the index no longer holds live is left to the session, whose Restore and reload by heading bring them back (#2019).
    if (text !== null && bringsBack(k.kept, text, run.copies.read(path))) {
      changed.delete(path)
      console.log(`[startup] ${path} holds rows the index no longer holds; the session brings them back`)
      continue
    }
    if (by === 'mark' && text !== null) marked.set(path, text)
    adoptOne(run, k, path, text, taken)
  }
  if (taken.found.size > 0 || taken.gone.length > 0) recordFound(kept, taken.found, taken.gone)
  holdBackMarked(kept, marked)
}

/** Whether `text` holds rows the index holds in no live place, against Aleph's copy of the file (`returningRows`). */
function bringsBack(kept: Database, text: string, copy: string | null): boolean {
  const rows = returningRows(kept, text, copy)
  return rows.restore.length > 0 || rows.graft.size > 0
}

/** The files an open adopts, recorded together. */
interface Taken {
  found: Map<string, OrgFileRecord>
  gone: string[]
}

/** Why the open adopts a changed file as another Aleph's write: a writer named it, or its mark names its text (#1845); null for neither. */
function adoptedBy(k: KeptRun, named: Named, path: string, text: string | null): 'name' | 'mark' | null {
  if (named.file(path, text === null ? null : blobId(text))) return 'name'
  return text !== null && k.marks.get(path)?.valid === true ? 'mark' : null
}

/** A file recorded as written: its copy, its record, and no longer a change. */
function adoptOne(run: OpenRun, k: KeptRun, path: string, text: string | null, taken: Taken): void {
  if (text === null) taken.gone.push(path)
  else taken.found.set(path, recordOf(run.folder, path, text))
  run.copies.write(new Map([[path, text]]))
  k.records.delete(path)
  if (text !== null) k.records.set(path, present(taken.found.get(path)))
  k.changed.delete(path)
}

/** A file this index renders otherwise, adopted by its mark: the index holds rows the file lacks, written once this computer writes the files. */
function holdBackMarked(kept: Database, marked: ReadonlyMap<string, string>): void {
  if (marked.size === 0) return
  const { files } = renderFolder(kept)
  const behind = [...marked].filter(([path, text]) => files.get(path) !== text).map(([path]) => path)
  if (behind.length > 0) holdBack(kept, behind)
}

function adoptNamedTrash(run: OpenRun, k: KeptRun, named: Named): void {
  const { trashLook: trashFile } = run
  if (trashFile.kind === 'text' && !trashFileStands(trashRecord(k.kept), trashFile)) {
    if (named.trash(trashFile.sha256)) recordFile(k.kept, TRASH_FILE, trashFile.sha256, run.now(), trashFile.stamp)
    else k.trashLeft = named.leave
  }
}

/**
 * The files changed outside Aleph since Aleph last wrote them, while Aleph
 * was closed: they load, and the history keeps them as an edit made outside
 * (LR1, Miguel's answer of 2026-10-19). An index holding an edit the files
 * lack (Aleph stopped within a second of it) has its version kept in the
 * history first.
 */
function recordOutside(run: OpenRun, k: KeptRun): void {
  const { kept, state, records, changed } = k
  if (state === null || records.size === 0 || k.matches) return
  const { opts } = run
  if ((state.dirty || k.heldChanged) && !run.foundRecorded) {
    const held = renderFolder(kept).files
    const ours = new Map<string, string | null>([...held].filter(([p, text]) => records.get(p)?.blob !== blobId(text)))
    for (const p of records.keys()) if (!held.has(p)) ours.set(p, null)
    opts.history?.record(ours, 'aleph')
  }
  opts.history?.record(changed, 'outside')
  run.foundRecorded = true
  // A clean index this load built takes them by heading (EA11): from
  // what Aleph last wrote, which it holds, to the files, and writes back
  // what the passes changed. Otherwise it is built again, below: with a
  // copy missing too, or that file would be written again while it is away.
  if (opts.reload !== undefined && !state.dirty && k.serves && !k.heldChanged && !k.uncopied) reloadByHeading(run, k, opts.reload)
}

function reloadByHeading(run: OpenRun, k: KeptRun, reload: NonNullable<OpenOptions['reload']>): void {
  const { kept } = k
  const last = run.copies.readAll(k.records.keys())
  const found = withChanges(last, k.changed)
  const before = { text: joinFolder(last).text, trash: renderTrash(kept, renderFolder(kept).written).text }
  const take = (text: string) => reload(kept, before, { text, trash: trashToLoad(run.trashFile, trashRecord(kept), () => ownTrash(kept)) }).ok
  if (run.opts.older?.(kept, k.marks, last, found, take) ?? take(joinFolder(found).text)) {
    writeWorkspaceFiles(kept, run.folder, run.dir, k.version, run.now(), found, true, run.trashFile, false, run.unread)
    lookAtTrash(run)
    k.state = readOrgFileState(kept)
    k.matches = true
    k.path = 'reloaded'
  }
}

/** The index's write while the open keeps it: held back for another computer, or written. */
function writeKept(run: OpenRun, k: KeptRun): void {
  const { kept } = k
  if (run.hold) holdWorkspaceFiles(kept, run.folder, run.dir, k.version, run.now(), blobs(readOrgFileRecords(kept)))
  else writeWorkspaceFiles(kept, run.folder, run.dir, k.version, run.now(), blobs(readOrgFileRecords(kept)), false, undefined, false, run.unread)
}

/** A kept index that matches its files: returned as it is, written back when dirty, or settled in place. */
function standKept(run: OpenRun, k: KeptRun, state: OrgFileState): OpenedWorkspace | null {
  const { kept } = k
  // The jobs process built or joined this index within this open
  // (part 8): every pass below ran there moments ago, with the lock
  // held and nothing written since, so the continuation returns on
  // its reads alone.
  if (run.opts.fresh === true && k.serves && !state.dirty) {
    return done(run, kept, k.path, builtByOther(run, k))
  }
  // The index holds an edit the files lack, and nothing else has
  // written them since Aleph did: writing the index loses nothing.
  if (state.dirty) {
    writeKept(run, k)
    lookAtTrash(run)
    k.path = 'recovered'
  }
  // The kept index stands with the trash file as this Mac left it: one
  // another writer changed is loaded, joined by this Mac's newer
  // entries. A binding, an Extends, a child tag or a task setting naming
  // a definition or a tag in the trash is one no load keeps
  // (`namesTrashedSchema`): the index is rebuilt, once.
  if (k.serves && (k.trashLeft || trashFileStands(trashRecord(kept), run.trashLook)) && !namesTrashedSchema(kept)) {
    return settleKept(run, k)
  }
  return null
}

function settleKept(run: OpenRun, k: KeptRun): OpenedWorkspace | null {
  const { kept } = k
  // What the files leave out goes, as a load of them would leave it out: a
  // year, month or day holding no row that nothing names among it, by the
  // writer's own rule (`isEmptyCalendarSubtree`, backlog #1350). A date
  // written on again is made with its date's id (`dayBlockId`).
  // What a take left waiting for its place stays, and stays listed (#2100, `unplaced.ts`).
  const unwritten = dropsAtThisOpen(kept, run.dir, unwrittenBlocks(kept))
  const zone = readIndexZone(kept)
  if (zone !== run.opts.zone) {
    console.log(`[startup] the index read the files' times in ${zone}; reading them in ${run.opts.zone}`)
    return null
  }
  if (needsRebuild(kept, unwritten)) return null
  settleInPlace(run, k, unwritten)
  return done(run, kept, k.path, builtByOther(run, k))
}

/** The passes that bring a kept index up to date without a load. */
function settleInPlace(run: OpenRun, k: KeptRun, unwritten: string[]): void {
  const { kept } = k
  const { folder, hold } = run
  settleFieldSources(kept)
  settleTrails(kept)
  settleSearchQueries(kept)
  if (compactUnwritten(kept, unwritten, run.now()).length > 0) {
    writeKept(run, k)
  } else if (unwritten.length > 0) {
    kept.prepare('DELETE FROM org_unwritten WHERE block_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(unwritten))
  }
  // The compaction's deletes logged the blocks it dropped: the log
  // ends the open empty (EA15b part 6).
  if (unwritten.length > 0) settleOwedFields(kept)
  // What the trash holds, settled however the session ended (EA4).
  settleTrashHeld(kept)
  // A trash file gone from the folder, or unreadable, is written
  // again from the index; its record says nothing of it now. One
  // kept online only keeps its record and waits (#1400).
  if ((run.trashLook.kind === 'missing' || run.trashLook.kind === 'unreadable') && !hold) {
    forgetFile(kept, TRASH_FILE)
    if (trashShown(kept).length > 0) writeTrashFile(kept, folder, renderTrash(kept, renderFolder(kept).written), run.now())
  }
  stampTrash(kept, run.trashLook)
  // The folder's copies, reconciled in place, and the places' groups
  // that changed taken as their layout; the session writes them.
  const records = readRecords(kept)
  const copies = settled(run, records)
  reconcileKept(kept, copies, run.copyRules)
  settleCopies(kept, folder, copies, run.now(), run.copyRules)
  takePlaces(kept, placeFiles(run, records), run.copyRules, records, run.now())
}

/** An open that rebuilds nothing, the kept index closed and as it was: what the open that follows it takes. */
function givenUp(run: OpenRun, result: Extract<OpenedWorkspace, { ok: false }>): OpenedWorkspace {
  closeKept(run)
  return run.foundRecorded ? { ...result, recorded: true } : result
}

/** What the repair passes changed reaches the files, and the record starts. */
function writeRebuilt(run: OpenRun, db: Database, found: Map<string, string | { blob: string }>): void {
  // A write that fails leaves no record, so the next open rebuilds again.
  // Another computer writing the files, nothing is written: held back.
  try {
    if (run.hold) holdWorkspaceFiles(db, run.folder, run.dir, run.opts.loadVersion, run.now(), found)
    else writeWorkspaceFiles(db, run.folder, run.dir, run.opts.loadVersion, run.now(), found, true, run.trashFile, true, run.unread)
  } catch (err) {
    console.error('[org] the write after the load failed:', err)
  }
}

/** The kept index closed, for a rebuild to take its name, or for the open that follows one given up. */
function closeKept(run: OpenRun): void {
  try {
    run.kept?.close()
  } catch {
    // why: the old index is closed only so the rebuilt one can take its name; should the name stay taken, the rebuild's replace fails and comes back in its result, with the org files untouched.
  }
}

/**
 * Whether the document holds what the files lack, and is read into the rebuilt index: an edit held back, or a block a
 * take left waiting for its place that still stands nowhere in the kept index (#2100, `unplaced.ts`). A listed block
 * with its place since is in the files, and reading the document in would undo what changed in them outside Aleph.
 */
function documentAhead(dir: string, ahead: readonly string[] | undefined, kept: Database | null): boolean {
  const { ids } = waitingForPlaceAt(dir)
  return (ahead?.length ?? 0) > 0 || (kept === null ? ids : standingNowhere(kept, ids)).length > 0
}

/** Build the index again from every file, carrying what a load can't rebuild. */
function rebuildFromFiles(run: OpenRun): OpenedWorkspace {
  const { dir, folder, opts, unread, kept } = run
  const local = (kept === null ? run.stale : readLocalState(kept)) ?? NO_LOCAL_STATE
  // Every file is read: a rebuild loads them all.
  // One kept online only is read from Aleph's copy, or named for whoever waits for it (#1420).
  const from = { folder, listing: run.listing, copies: run.copies, local, away: opts.away, trash: run.trashFile, ownTrash: kept !== null || opts.trash !== undefined }
  const read = readRebuildFiles(from)
  if (!read.ok) return givenUp(run, read)
  const { found, behind } = read
  // One the kept open could not read is read now.
  for (const path of found.keys()) unread.delete(path)
  for (const [path, code] of read.covered) unread.set(path, code)
  // A history read in from the folder's bundle holds no word of what Aleph
  // last wrote here: files that differ from its last version changed
  // outside Aleph (V2, docs/plans/v2-self-contained-workspace.md). With a
  // note naming a node, the files as found are half caught up, and no
  // version of their own (docs/plans/ea15-the-budgets.md, part 2d, decision
  // 17): the version after the catch-up takes every file, as after a quit
  // mid-catch-up on the kept index.
  if (!run.foundRecorded && behind.size === 0) opts.history?.recordAll(found, opts.history.fromBundle === true ? 'outside' : 'aleph')
  const heldBack = documentAhead(dir, local.ahead, kept)
  // The trash the rebuild loads, read off the old index before it closes
  // when it is to join another writer's file, or stand for a missing one.
  const trash = opts.trash ?? trashToLoad(run.trashFile, local.records.get(TRASH_FILE) ?? null, kept === null ? null : () => ownTrash(kept))
  // The texts it loads, unless the caller gave them, and what of Aleph's last write the drops keep to (#2031): read before the rebuild's write replaces the copies.
  const loaded = opts.content === undefined ? withAway(run, found, local.orgFiles) : null
  const written = lastWriteIds(local, loaded, run.copies)
  closeKept(run)

  let db: Database
  try {
    db = rebuildInto(dir, opts.content ?? joinFolder(present(loaded)).text, (d, c) => { opts.load(d, c, trash, behind) }, { ...local, ...seedCopies(local, settled(run, local.records), run.copyRules) })
  } catch (error) {
    // why: the error goes back in the result, and every caller logs it or throws it; the org files are untouched, so the next open builds again.
    return { ok: false, error }
  }
  writeRebuilt(run, db, new Map<string, string | { blob: string }>([...found, ...carryRecords(db, from, read.covered)]))
  settleCopies(db, folder, settled(run, local.records), run.now(), run.copyRules)
  // The places' groups that changed since the old index knew them, taken over
  // the layout it carried (EA14d, part 5).
  takePlaces(db, placeFiles(run, local.records), run.copyRules, local.records, run.now())
  return done(run, db, 'rebuilt', undefined, { heldBack, dropped: droppedBy(db, local, written) })
}

/**
 * The files a rebuild loads: those the folder holds, and Aleph's copy of each
 * recorded file it lacks and could read (#2019, decision 11). The open's write
 * then puts such a file back, since `found` stays the folder's texts. A
 * recorded file a placeholder of any sync service still holds, once iCloud's
 * wait is out, is loaded from Aleph's copy too, and the write leaves it alone,
 * since it is named unread (#1942, decision 8). A file unread otherwise, or
 * in a place that won't list, is left out.
 */
function withAway(run: OpenRun, found: ReadonlyMap<string, string>, recorded: readonly string[]): Map<string, string> {
  const loaded = new Map(found)
  for (const path of recorded) {
    if (!namedByLayout(path) || found.has(path) || (isUnread(run.unread, path) && placeholderByCode(run.unread.get(path)) === null)) continue
    const text = run.copies.read(path)
    if (text !== null) loaded.set(path, text)
  }
  return loaded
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
    return { text: '', held: new Set(), trashed: new Set(), reads: new Set(), dates: new Map(), places: [], entries: [] }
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
  // A file the open went without keeps its copy (#2116).
  if (texts.size > 0) copies.replaceAll(new Map([...copies.readAll([...onDisk.keys()].filter(path => !texts.has(path))), ...texts]))
  // What the index renders otherwise, held back, starts from no copy (EA15b).
  else copies.unmark(ahead)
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
