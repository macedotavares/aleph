// The open workspace: its index, its folder of org files, and the writer
// between them.
//
// One at a time. A switch writes what is pending, closes the current one and
// opens the other through the path a launch takes, so returning to a recent
// workspace opens the index it kept (docs/plans/p1-index-outlives-launch.md).
//
// A save renders only what changed (P2, docs/plans/p2-saves-write-what-changed.md,
// `OrgWriter`), writes only the files whose text changed (EA12a,
// docs/plans/ea12-the-folder-of-org-files.md), and first checks that the
// files still hold what Aleph last wrote. An edit made outside Aleph is never
// written over: a watcher on the workspace folder notices it within a
// second, and the index reloads from the files in place, merged by heading
// with any edit Aleph holds unsaved (LR1, docs/plans/live-reload.md). A save
// or a quit that finds a file changed first takes the same merge.

import type { Database } from 'better-sqlite3'
import { newBlockId } from '@aleph/shared'
import { isUtf8 } from 'node:buffer'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs'
import { auditScope } from './audit.js'
import { dirname, join } from 'node:path'
import { changedSections, flattenOrgLabel, joinFolder, mergeOrg, namedByLayout, scanSections, splitText, type PartRead } from '@aleph/org'
import type { LongWriteOutcome, OpeningProgress, ReloadPlace, WorkspaceReload, WorkspaceStatus } from '@aleph/shared'
import { buildAncestorPaths } from './services/placements.js'
import { DB_FILENAME, openDatabase, removeIndex } from './db/index.js'
import { loadBroadcast, loadFiles } from './org-sync/load-files.js'
import { behindNote, type BehindEntry } from './services/labels-behind.js'
import { readLabelsNoteText, renderLabelsNote, writeLabelsNote } from './labels-note.js'
import {
  NEVER_IN_PART,
  partStands,
  reloadByFiles,
  reloadByFilesLong,
  reloadByHeading,
  textsInPart,
  type FilesPlan,
  type FilesReload,
  type FilesReloaded,
  type Reloaded,
  type WorkspaceTexts,
} from './org-sync/reload.js'
import { OrgWriter, labelsBehind, type LabelStep, type LabelsWritten, type RenderedOrg } from './org-sync/org-writer.js'
import { SnapshotWriter } from './org-sync/snapshot.js'
import { renderFolder, renderWorkspace } from './org-sync/sync.js'
import { snapshotsHere, type SnapshotBuilds } from './org-sync/snapshot-builds.js'
import { PlacesCopy, placesHere, type PlacesTexts } from './graph-places.js'
import { renderFiles } from './org-sync/file-scope.js'
import { FilesCarry } from './org-sync/files-carry.js'
import type { Ctx } from './services/context.js'
import type { SemanticIndex } from './services/semantic-search.js'
import { graphOwed, keepGraph, settleGraph, takeGraphDelta } from './services/graph-kept.js'
import { TAKE_STEP_MS, TakeLine, afterTakeStep } from './document/take-line.js'
import { asDevice, changeSeq, inWindow, notifyGraphChanged, sendChangeSet, sendEverything, sendLists, sendLongWrite, sendMeaning, sendSearchResults, setChangeSource } from './ipc/graph-changed.js'
import { LONG_ROWS, WriteLine } from './services/write-line.js'
import { forgetTagLineage } from './services/tag-lineage.js'
import { keptTaking, markTaking, refusedTaking } from './services/take-away.js'
import { ChangeSets } from './change-sets.js'
import type { Applied } from './document/applier.js'
import { WorkspaceDocument, joinWaiting } from './document/document.js'
import { deviceIdentity, thisComputerWord } from './document/device.js'
import { DocumentFolder } from './document/folder.js'
import { WriterRole, listDevices, namedIn, type RoleHooks, type Tenure } from './document/role.js'
import { SearchKeeper } from './services/search-kept.js'
import { applyLibraryView } from './services/views.js'
import { homeTimeZone, keepSettingsIn, settingsFromIndex, settingsTaken, workspaceSettings, writeSettingsToIndex } from './workspace-settings.js'
import { keptSiteIcons } from './site-icons.js'
import { ListKeeper } from './services/list-kept.js'
import { HolderKeeper } from './services/holders-kept.js'
import { UnlinkedKeeper } from './services/unlinked-kept.js'
import { DaysKeeper } from './services/days-kept.js'
import { ListFilters } from './services/list-filter.js'
import type { SearchRuns } from './services/search-runs.js'
import { acquireWorkspaceLock } from './workspace-lock.js'
import { carryLocalState, openWorkspaceIndex, rebuildNeeded, replaceIndex } from './open-workspace.js'
import { owedWaiting, startOwedSettle } from './open-settle.js'
import { writeStartupError } from './startup-log.js'
import type { OpenedByJob } from './open-job.js'
import type { RebuildBehind, StartRebuild } from './rebuild-behind.js'
import type { RunningJob, WorkspaceJobs } from './workspace-jobs.js'
import { isFoundCopy, type FoundFile } from './found-job.js'
import { LOAD_STAMP } from './org-sync/load-version.js'
import {
  EncodedText,
  blobId,
  blobOfBytes,
  forgetOrgFiles,
  holdsBack,
  leftOut,
  markIndexDirty,
  readIndexZone,
  readOrgFileRecords,
  readOrgFileState,
  recordAhead,
  recordFound,
  recordOrgFiles,
  takeAhead,
  type OrgFileRecord,
  type Unwritten,
} from './org-file-state.js'
import {
  LastWritten,
  changedFiles,
  landOrgFiles,
  lastWrittenDir,
  listOrgFiles,
  listedByFolder,
  orgWriteStaging,
  readOrgTexts,
  stamped,
  stageTextsSync,
  stampsOf,
  unstage,
  withChanges,
  writeOrgFiles,
  type FolderChanges,
  type FolderTexts,
  type OrgFileStamp,
  type StagedTexts,
} from './workspace-folder.js'
import { SaveFlight, onThread, type Landing, type SavedText } from './save-flight.js'
import { TextParts } from './org-sync/text-parts.js'
import type { SaveBytes } from './save-bytes.js'
import { workspaceIndexDir, workspaceKey } from './workspace-index.js'
import { WorkspaceCopies, recordFile } from './workspace-files.js'
import { TRASH_FILE, TrashFile, readTrashFile, trashFileStands, trashRecord, trashToLoad, unwrittenAfter, unwrittenBeside } from './workspace-trash.js'
import { TrashHeldWatch } from './services/trash-held.js'
import { renderTrash, type Carried, type RenderedTrash } from './org-sync/trash-render.js'
import { labelsDeferred, settleAllLabels } from './services/labels.js'
import { openActivityLog, type ActivityLog } from './services/activity-log.js'
import type { PreferenceStore } from './preferences.js'
import { HISTORY_REPO, historyBundleDir, WorkspaceHistory, type HistoryWriter } from './history/workspace-history.js'
import { VersionIndexes } from './history/version-indexes.js'
import { PhoneCaptures } from './phone-captures.js'

/** How long the flusher waits for quiet before writing the org file. */
const ORG_FLUSH_DEBOUNCE_MS = 1000

/**
 * A save that comes due with more ids than this still to translate into the
 * document waits for the translator (EA15b part 3,
 * docs/plans/ea15-the-budgets.md, E25). A landing ends with the document's
 * log, which must hold what the files hold when the role names them
 * (`role.wrote`, `heardVersion`), so the log step translated whatever the
 * ticks had not reached, in one task: 1,866 ms after a tag came off 5,110
 * rows at 100,000 blocks. The wait moves before the save, the ticks do the
 * reading, and the landing's step translates the few left.
 */
const DOCUMENT_BACKLOG = 20

/**
 * From how many bytes of rendered text a save's ids and writes go through
 * the thread pool (EA15b, part 1c, docs/plans/ea15-the-budgets.md). Below
 * it they cost a millisecond or two, and the save lands at once.
 * `ALEPH_SAVE_POOL_BYTES` sets another: 0 sends every save through the pool.
 */
const SAVE_POOL_BYTES = 1 << 20

/**
 * From how many bytes of unheard log another device's change is imported in
 * the jobs process and lands in steps (EA15b part 8c,
 * docs/plans/ea15-the-budgets.md; your answer of 2026-11-15: in place, in
 * small steps). Below it a take runs in one pass, as it always has. A row
 * is 150 to 320 bytes of log and costs a one-pass take 0.9 ms at 10,000
 * blocks and 1.5 ms at 100,000, with its change set a third more: 16 KiB is
 * some 55 rows, about 100 ms at 100,000 blocks, where the 512 KiB it was
 * held 1.1 s at 28,000 for a tag off 1,255 rows (part 7).
 * `ALEPH_TAKE_JOB_BYTES` sets another: 0 sends every take through the job.
 */
const TAKE_JOB_BYTES = 16 * 1024

/**
 * From how many blocks and lists named a save renders in the jobs process
 * (EA15b part 3, docs/plans/ea15-the-budgets.md, decision 21), counted from
 * the writer's trigger tables before any render. At 100,000 blocks a tag's
 * row costs the save 0.22 ms, so 500 rows hold the main process about
 * 110 ms. Only the debounced save goes there: one that must land before it
 * returns (a quit, `settle`, a catch-up's landing) renders here.
 * `ALEPH_SAVE_JOB_BLOCKS` sets another; a negative one sends no save there.
 */
const SAVE_JOB_BLOCKS = 500
/** Or from how many files reached: the count a catch-up's landings keep ahead (`CATCH_UP_LAND_FILES`, `org-sync/step-costs.ts`). */
const SAVE_JOB_FILES = 8
/**
 * Or several files whose recorded sizes pass this together: what the writer
 * may hold between saves (`HELD_TEXT`). One large file alone renders here,
 * by heading.
 */
const SAVE_JOB_BYTES = 64 * 1024 * 1024

/**
 * Files changed outside Aleph whose sizes pass this together are read in
 * the jobs process (EA15b part 4, docs/plans/ea15-the-budgets.md, decision
 * 14, `found-job.ts`). Reading, hashing and cutting a file hold the main
 * process about 6 ms a MB, and a fork holds it 50 to 170 ms (E43): under
 * the bound the watch's reload reads here. Only the watch's reload goes
 * there: one whose caller holds the process (a quit, History opening, a
 * catch-up's landing) reads here. `ALEPH_FOUND_JOB_BYTES` sets another: 0
 * sends every file the watch finds changed through the job.
 */
const FOUND_JOB_BYTES = 16 * 1024 * 1024

/** How long after a save, with no write since, the idle check renders the files it wrote (EA12a). */
const IDLE_CHECK_MS = 30_000

/**
 * Between two steps of a rename's catch-up, the files its holders' headings
 * are in written a few at a time once the writes pause (EA15b part 2c,
 * docs/plans/ea15-the-budgets.md): a turn for the windows' calls between.
 */
const CATCH_UP_GAP_MS = 20
/** How long the swap of an index built behind the window waits before it asks again whether a large write has ended (EA15b part 3). */
const SWAP_RETRY_MS = 100

/**
 * Unbroken editing is committed this often (H1, docs/plans/history.md), so an
 * hour of typing isn't one version. Otherwise a version waits for the quiet
 * stretch the idle check takes.
 */
const HISTORY_MAX_WAIT_MS = 10 * 60_000

/**
 * How often the history's copy in the workspace folder is brought up to
 * date, besides at a switch and at quit (V2,
 * docs/plans/v2-self-contained-workspace.md).
 */
const HISTORY_BUNDLE_MS = 30 * 60_000

export interface OpenRequest {
  /** Build the index again from the file, whatever its record says. */
  rebuild?: boolean
}

/**
 * Starts a workspace's semantic index from its folder's files, or returns
 * null (no model, tests). Given by the app, which knows where the worker and
 * the model are.
 */
export type StartSemanticIndex = (files: {
  indexPath: string
  vectorsPath: string
  rebuilt: boolean
  onPassed: (related: string[], queries: string[]) => void
}) => SemanticIndex | null

/**
 * Starts the thread that runs a workspace's search queries whole (EA8), or
 * returns null (tests), where the main process runs them. Given by the app,
 * which knows where the thread's code is.
 */
export type StartSearchRuns = (indexPath: string) => SearchRuns | null

/** The snapshot's thread (EA12b), for the index at `indexPath` and the workspace at `folder`. */
export type StartSnapshots = (indexPath: string, folder: string, db: () => Database | null) => SnapshotBuilds

/** Starts the thread the Graph's places' texts are made on (EA14d, part 5), for the index at `indexPath`. */
export type StartPlaces = (indexPath: string, db: () => Database | null) => PlacesTexts

/** After the last event for the file, how long the watcher waits for quiet (LR1). */
const WATCH_SETTLE_MS = 300

/** After the last change set, how long before the search nodes no re-test keeps are named (EA8). */
const SEARCHES_SETTLE_MS = 1000

/** After a change in the devices' folder, how long the watch waits for the rest of it (EA13b). */
const DEVICES_SETTLE_MS = 200

/** A path in the folder that is a device's: its file or its log (EA13, `document/folder.ts`). */
const DEVICE_PATH = /^\.aleph[\\/]devices[\\/]/u

/** How many quiet stretches a file that doesn't end its last line gets to finish. */
const WATCH_WAITS = 3

/**
 * How often the file's size and time are read besides the watch: macOS can
 * drop an event close to a watch's start, and a synced folder can report
 * late. A stat costs nothing.
 */
const WATCH_POLL_MS = 5000

/**
 * A reload's places for the toast (your answer of 2026-11-13): each the row
 * that holds what changed, its label and its path, as a search result shows
 * them, most rows first.
 */
function reloadPlaces(db: Database, found: ReadonlyArray<{ id: string; rows: number }>): ReloadPlace[] {
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  const live = found.filter(p => db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(p.id) !== undefined)
  const parentOf = db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 1').pluck()
  const contentOf = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  const parents = live.map(p => (parentOf.get(p.id) as string | null | undefined) ?? null)
  const paths = buildAncestorPaths(ctx, parents)
  return live
    .map((p, i) => ({
      blockId: p.id,
      label: flattenOrgLabel((contentOf.get(p.id) as string | undefined) ?? ''),
      ancestors: (parents[i] !== null ? paths.get(parents[i]!) : undefined) ?? [],
      rows: p.rows,
    }))
    .sort((x, y) => y.rows - x.rows)
}

/** Hears the index reloaded from the file. Given by the app, which tells the windows. */
export type ReloadListener = (reload: WorkspaceReload) => void

/**
 * Hears the files in the folder that the layout doesn't name, which the load
 * leaves out (EA12a): `home 2.org`, iCloud's conflict copy. Given by the app,
 * which tells the windows; true when a window heard them.
 */
export type LeftOutListener = (files: string[]) => boolean

/** The first line of the copy a conflict keeps beside Aleph's block (LR1, question 3). */
function conflictNote(now: Date): string {
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `Changed outside Aleph at ${time}. The node above keeps the edit made in Aleph.`
}

export interface WorkspaceSession {
  /** Null while no workspace is open: the setup screen runs without one. */
  getCtx(): Ctx | null
  getStatus(): WorkspaceStatus
  getOrgPath(): string
  /** Open the workspace `status` names, when it is ready, closing any other. */
  open(status: WorkspaceStatus, request?: OpenRequest): void
  /** Write the file now if the index has changed since the last write. */
  flush(): void
  /** Flush, then close the index and let the file go. */
  close(): void
  /**
   * At quit: the final save, then the phone's snapshot with its searches run
   * again, waiting `ms` for them at most (M2), then close.
   */
  quit(ms: number): Promise<void>
  /**
   * What a window's check found it showed unlike a fresh read (EA6, under
   * ALEPH_VERIFY_CHANGES): written beside the change sets' own misses, for
   * the e2e harness to fail the spec on.
   */
  reportWindowMiss(text: string): void
  /**
   * The files the load left out that no window has heard of yet, each once a
   * session: a window asks as it starts, since the open's come before it.
   */
  takeLeftOut(): string[]
  /** Whether this computer writes the folder's files now (EA13b, `document/role.ts`). */
  writesFiles(): boolean
}

interface OpenWorkspace {
  ctx: Ctx
  /** The workspace's `home.org`. */
  homePath: string
  release: () => void
  /** Cancel the debounced write, the idle check and the watcher. */
  cancel: () => void
  /** Write what is pending, and check the file against a full render. */
  flush: () => void
  /**
   * A rename's catch-up (EA15b part 2c), its steps taken now, holding the
   * process, until `deadline` (`performance.now()`'s clock) or the end: a
   * quit's, as far as its hold allows, and a rebuild's, whole.
   */
  catchUp: (deadline: number) => void
  /**
   * Whether History's next version waits for a rename's catch-up: a file
   * half caught up reads the old name as a label of your own (EA15b part 2c).
   */
  versionWaits: () => boolean
  /** The writer of the index open now: a reload builds a new index, and a new writer. */
  writer: () => OrgWriter
  /** The record of what the writes change, for the windows (EA6), new with each index too. */
  changes: () => ChangeSets
  /** The folder's copies beside the index open now (V2), new with each index too. */
  copies: () => WorkspaceCopies
  /** The watch on what the trash holds (EA4), new with each index too. */
  trashHeld: () => TrashHeldWatch
  /** The document your devices keep in step (EA13a); null when it failed to open. */
  document: WorkspaceDocument | null
  /** Which computer writes the files (EA13b). */
  role: WriterRole
  /** The phone's snapshot (M2): one for the session, reading the index open now at each call. */
  snapshots: SnapshotWriter
  semantic: SemanticIndex | null
  /** The thread that runs search queries whole (EA8). */
  searchRuns: SearchRuns | null
  /** The thread the phone's snapshot is built on (EA12b). */
  snapshotBuilds: SnapshotBuilds
  /** The thread the Graph's places' texts are made on (EA14d, part 5). */
  placesTexts: PlacesTexts
  history: WorkspaceHistory | null
  /** Where the windows' check writes what they showed wrongly; null with no check. */
  windowMisses: string | null
}

/**
 * A file found changed outside Aleph, as a reload takes it (EA15b part 4):
 * read in this process, its text in hand, or read in the jobs process
 * (`found-job.ts`), which cut it against Aleph's copy (`part`), staged its
 * bytes as the next copy (`copy`) and stored them in History's repository
 * (`stored`). The reload then reads its text only where it needs the file
 * whole.
 */
interface Found {
  /** Its blob, and its size and time as it was read. */
  record: OrgFileRecord
  /** Its last line ends: a file still being written often doesn't. */
  ended: boolean
  /** The file and Aleph's copy of it, each cut down to what differs, where the jobs process made them and they stand for both texts. */
  part: PartRead | null
  /** Its text: the one in hand, or the folder's file read now, which throws `Stale` when it is no longer the file that was read. */
  text(): string
  /** Its bytes, where they are in hand and are the text's own. */
  bytes: Uint8Array | null
  copy: string | null
  stored: boolean
}

/** A file the jobs process read is another by now: nothing of that read is taken, and the next one reads it. */
class Stale extends Error {}

/** A reload in slices was given up, at a quit, a switch or a rebuild: whoever holds the process reads the files. */
class Abandoned extends Error {}

/** What a reload from the files did: `wait` and `missing` are tried again, `failed` left the index as it was. */
type ReloadResult = 'unchanged' | 'reloaded' | 'wait' | 'missing' | 'failed'

/** Each file's blob as the index recorded it: what History compares its HEAD with (EA12a). */
function recordedBlobs(db: Database): Map<string, string> {
  return new Map([...readOrgFileRecords(db)].map(([path, r]) => [path, r.blob]))
}

export function createWorkspaceSession(
  appDataDir: string,
  /** This build (`buildStamp`), which History names in each version. */
  build: string,
  startSemantic?: StartSemanticIndex,
  /** Hears each reload from the file; the app tells the windows. */
  onReload: ReloadListener = () => {},
  /** The app's preferences, for the activity log; without them, as in tests, none is kept. */
  preferences?: PreferenceStore,
  /** The bundled git, for the history; without it no history is kept. */
  gitPath: string | null = null,
  /** The search thread; without it the main process runs every search (tests). */
  startSearchRuns?: StartSearchRuns,
  /**
   * The rebuild behind the window (EA11, §2); without it, an index another
   * version of the load built is rebuilt at the open.
   */
  startRebuild?: StartRebuild,
  /** Hears the files the load leaves out; the app tells the windows. */
  onLeftOut: LeftOutListener = () => false,
  /** The snapshot's thread; without it the main process builds the snapshot (tests). */
  startSnapshots?: StartSnapshots,
  /** Takes away a sync service's copy of a version the logs hold (EA13b): the app puts it in the system's Trash. */
  removeCopy: (file: string) => void = file => rmSync(file, { force: true }),
  /** The Graph's places' thread; without it the main process makes their texts (tests). */
  startPlaces?: StartPlaces,
  /**
   * The workspace's large jobs' host (EA15b part 8,
   * docs/plans/ea15-the-budgets.md): an open that can only rebuild the index
   * runs there while this process answers. Without it, as in tests, every
   * open runs here.
   */
  jobs?: WorkspaceJobs,
  /** Hears the status change: an opening workspace's progress, and its landing. The app tells the windows. */
  onStatus: (status: WorkspaceStatus) => void = () => {},
  /** The save thread; without it the main process makes a save's bytes (tests). */
  startSaveBytes?: () => SaveBytes,
): WorkspaceSession {
  let status: WorkspaceStatus = { path: null, dir: null, status: 'not_configured' }
  let current: OpenWorkspace | null = null
  /** An open building its index in the jobs process (EA15b part 8a), with the workspace's lock held for it. */
  let opening: { token: object; run: RunningJob; lock: { release: () => void }; folder: string; progress?: OpeningProgress } | null = null
  /** The lock a finished job hands its continuation, which re-enters `open` with it. */
  let heldLock: { folder: string; release: () => void } | null = null
  /** What the job's open found, consumed by the continuation's `open`. */
  let jobOpened: OpenedByJob | null = null
  /** The status as the window reads it, the opening's progress carried with it. */
  const statusNow = (): WorkspaceStatus =>
    opening === null || opening.progress === undefined ? status : { ...status, progress: opening.progress }
  /** The files left out that a window has heard of, or will: each is told once a session. */
  let toldLeftOut = new Set<string>()
  /** The ones no window has heard of yet, for the next to ask (`takeLeftOut`). */
  let pendingLeftOut: string[] = []

  /** Tell the files in `paths` the layout doesn't name that no window has heard of. */
  const noticeLeftOut = (paths: Iterable<string>) => {
    const fresh = [...paths].filter(p => !namedByLayout(p) && !toldLeftOut.has(p)).sort()
    if (fresh.length === 0) return
    for (const p of fresh) toldLeftOut.add(p)
    if (!onLeftOut(fresh)) pendingLeftOut.push(...fresh)
  }

  /**
   * The fields the last session owed, when more than a turn (E104,
   * docs/plans/e104-relaunch-fields-owed.md, `./open-settle.ts`): the first
   * turn runs here, and when nodes remain the window shows the opening state
   * while the rest go a chunk a turn. The continuation re-enters `open` with
   * the lock (`handed`), which skips both gates, and the open finds the log
   * empty. A turn that fails is logged and the open settles the rest inline;
   * a switch or a quit stops the turns (`close`). True when the turns run on.
   */
  function settleOwedFirst(next: WorkspaceStatus, folder: string, dir: string, lock: { release: () => void }): boolean {
    if (!owedWaiting(dir)) return false
    let run: RunningJob | null = null
    const token = {}
    // Its count, a turn at a time (EA15d): the first turn's comes before the window hears of the opening.
    const first: { progress?: OpeningProgress } = {}
    const heard = (progress: OpeningProgress) => {
      if (opening === null) {
        first.progress = progress
        return
      }
      if (opening.token !== token) return
      opening.progress = progress
      onStatus(statusNow())
    }
    try {
      run = startOwedSettle(dir, heard)
    } catch (err) {
      console.error('[startup] the fields the last session owed could not be settled before the open; the open settles them:', err)
    }
    if (run === null) return false
    opening = { token, run, lock, folder, ...first }
    status = { path: next.path, dir: next.dir, status: 'opening' }
    onStatus(statusNow())
    /** The lock handed to the continuation, let go when it was not consumed (a throw before the lock step). */
    const letHeldGo = () => {
      if (heldLock === null) return
      heldLock.release()
      heldLock = null
    }
    void run.done.then(result => {
      if (opening?.token !== token) return
      const o = opening
      opening = null
      if (!result.ok && result.error !== 'stopped') {
        console.error('[startup] the turns of the fields owed failed; the open settles the rest:', result.error)
      }
      if (!result.ok && result.error === 'stopped') return
      heldLock = { folder, release: o.lock.release }
      try {
        open(next, {})
      } catch (err) {
        console.error('[startup] the workspace failed to open after the turns of the fields owed:', err)
      }
      letHeldGo()
      onStatus(statusNow())
    })
    return true
  }

  function open(next: WorkspaceStatus, request: OpenRequest = {}): void {
    // A rebuild reads the files: a rename's holders reach them first, whole (EA15b part 2c).
    if (request.rebuild === true && current !== null) {
      try {
        finalSave()
        current.catchUp(Infinity)
      } catch (err) {
        console.error('[org] the catch-up before the rebuild failed:', err)
      }
    }
    close()
    status = next
    toldLeftOut = new Set()
    pendingLeftOut = []
    if (next.status !== 'ready' || next.path === null) return
    const homePath = next.path
    // The workspace folder (docs/plans/workspace-vault.md), its files the
    // layout's (EA12a).
    const folder = next.dir ?? dirname(homePath)

    // One writer per workspace: another copy of Aleph with its own data
    // directory may have this workspace open already (./workspace-lock.ts).
    // A continuation after the jobs process built the index re-enters here
    // with the lock in hand (EA15b part 8a).
    const handed = heldLock !== null && heldLock.folder === folder ? heldLock : null
    if (heldLock !== null && handed === null) heldLock.release()
    heldLock = null
    const lock = handed !== null ? ({ held: true, release: handed.release } as const) : acquireWorkspaceLock(folder)
    if (!lock.held) {
      status = { path: homePath, dir: next.dir, status: 'in_use' }
      return
    }

    // `dir` here is the workspace's INDEX folder in app data.
    const dir = workspaceIndexDir(appDataDir, folder)
    // The zone the files write every time in, wherever the Mac is
    // (docs/plans/home-time-zone.md). An index read in another is read again.
    const zone = homeTimeZone(folder)

    // What the jobs process's open found, when this is its continuation.
    const builtByJob = jobOpened
    jobOpened = null
    // A workspace whose index can only be rebuilt is built in the jobs
    // process (EA15b part 8a), and one whose document waits for a join of
    // the base and the logs joins there too (8b): the open returns at once,
    // the window shows the opening state with how far the job has got, and
    // the continuation re-enters here once it lands, where it finds a kept
    // index and a joined document.
    if (jobs !== undefined && handed === null && (rebuildNeeded(dir, zone, request.rebuild === true) || joinWaiting(dir, folder))) {
      console.log(`[startup] ${folder}: the index can only be rebuilt; the jobs process builds it`)
      const token = {}
      const run = jobs.run(
        { kind: 'open', dir, folder, zone, build, gitPath, rebuild: request.rebuild === true },
        progress => {
          if (opening === null || opening.token !== token) return
          opening.progress = progress
          onStatus(statusNow())
        },
      )
      opening = { token, run, lock, folder }
      status = { path: homePath, dir: next.dir, status: 'opening' }
      onStatus(statusNow())
      void run.done.then(result => {
        if (opening === null || opening.token !== token) return
        const o = opening
        opening = null
        if (!result.ok) {
          o.lock.release()
          if (result.error === 'stopped') return
          console.error('[startup] the jobs process could not build the index:', result.error)
          writeStartupError(appDataDir, result.error)
          status = { path: homePath, dir: next.dir, status: 'unreadable', ...(o.progress === undefined ? {} : { failedIn: o.progress.phase }) }
          onStatus(statusNow())
          return
        }
        const opened = result.opened ?? null
        if (opened !== null) console.log(`[startup] the jobs process built the index in ${opened.ms} ms (${opened.path})`)
        heldLock = { folder, release: o.lock.release }
        jobOpened = opened
        try {
          open(next, {})
        } catch (err) {
          console.error('[startup] the workspace failed to open on the index the jobs process built:', err)
        }
        // Not consumed (a throw before the lock step): let them go.
        if (heldLock !== null) {
          heldLock.release()
          heldLock = null
        }
        jobOpened = null
        onStatus(statusNow())
      })
      return
    }
    if (handed === null && request.rebuild !== true && settleOwedFirst(next, folder, dir, lock)) return
    // The trash file's text rides along (EA4); a past version, read for
    // History, has none. And the note a rename's catch-up left in the
    // folder, which a rebuild from the files reads (EA15b part 2d).
    const load = (db: Database, content: string, trash?: string, behind?: ReadonlyMap<string, BehindEntry>) =>
      loadFiles(db, content, { zone, ...(trash === undefined ? {} : { trash }), ...(behind === undefined ? {} : { behind }) })
    // What Aleph last wrote to each file, beside the index (EA12a), and
    // where a save of several files waits to land.
    const last = new LastWritten(lastWrittenDir(dir))
    const staging = orgWriteStaging(dir)
    // Which computer writes the files (EA13b, docs/plans/ea13-devices-in-sync.md,
    // §6): this one's part, read before the open, which takes what a writer
    // named as written. Its steps call the session's own, defined below.
    mkdirSync(dir, { recursive: true })
    const identity = deviceIdentity(dir)
    /** The tenure this computer took the role from: a file it named that arrives late is its write. */
    let predecessor: Tenure | null = null
    /** The role's hand-over under way (E103): History's versions going into the folder's copy, and whether they are named. */
    let handing: { versions: Promise<void> | null; done: boolean; toLog: boolean } | null = null
    const roleHooks: RoleHooks = {
      // The role given up to a computer used later, in phases (E103,
      // docs/plans/e103-role-handover.md), the process held by none: this
      // computer's last writes land through the saves and the catch-up it
      // runs every day, a save rendered in the jobs process and the
      // catch-up in its steps, with no cap on their time, so the versions
      // handed over hold no file half caught up (EA15b part 2c). No other
      // device's log is taken meanwhile. Then History commits what is
      // pending and writes the month's bundle in a child process, the files
      // sealed, and the role passes once its version is named.
      handOver: () => {
        if (stopped || !db.open || current?.ctx.db !== db) return 'done'
        handing ??= { versions: null, done: false, toLog: false }
        if (handing.versions === null) {
          // An edit a file changed outside Aleph would be written over by: it goes by this computer's log.
          const toSave = !handing.toLog && (dirty || writer.changed() || writer.ahead())
          if (reading !== null) {
            // A read of changed files in the jobs process isn't waited for
            // (E103, 2026-12-01): this computer's save lands past it, as the
            // close's does, and the read's answer, older than that save, is
            // dropped as it comes; the files it read are the next read's, the
            // next writer's once the role passes. The save writes no file
            // changed outside Aleph (LR1, F11): with one in its reach it
            // writes nothing, and the edit goes by this computer's log. The
            // catch-up waits for the read, as it does at a close.
            if (flight === null && timer === null && (toSave || saveOwed)) {
              saveOwed = false
              if (toSave) {
                const moved = movedIn(listOrgFiles(folder)).paths
                const reach = moved.length === 0 || writer.ahead() ? null : writer.reaching()
                if (moved.length > 0 && (reach === null || moved.some(path => reach.has(path)))) handing.toLog = true
                else save('aleph', false)
              }
            }
            if (flight !== null || timer !== null || slicing !== null || (!handing.toLog && (dirty || writer.changed() || writer.ahead()))) return 'writing'
          } else if (flight !== null || timer !== null || catchTimer !== null || slicing !== null || toSave || writer.labelsDue() || saveOwed) {
            if (toSave && timer === null && flight === null) armSave(0)
            if (writer.labelsDue() && catchTimer === null) armCatchUp(0)
            return 'writing'
          }
          if (versionWaits()) {
            history?.dropPending()
            historyOwed = true
          } else history?.commitPending()
          const h = handing
          h.versions = (history?.handOver(() => role.holding) ?? Promise.resolve())
            .catch(err => console.error('[history] the versions were not handed over:', err))
            .then(() => {
              h.done = true
              devicesSoon()
            })
          return 'versions'
        }
        return handing.done ? 'done' : 'versions'
      },
      kept: () => {
        handing = null
        // A save that landed while the files were sealed held its files back,
        // as on a computer that reads them: this computer writes them again.
        if (stopped || !db.open || current?.ctx.db !== db) return
        const ahead = takeAhead(db)
        if (ahead.length === 0) return
        writer.touch(ahead)
        requestOrgSync()
      },
      // At the close, holding the process.
      flush: () => {
        // After the session's own last save (a close) there is nothing more to write.
        if (stopped || !db.open || current?.ctx.db !== db) return
        settle()
        if (timer !== null) clearTimeout(timer)
        timer = null
        // A file changed outside Aleph is never written over (LR1, F11):
        // when the save would write one, this computer writes nothing more.
        // The next writer reads the file, and the edit held here reaches it
        // by this computer's log, through the save armed below. The save
        // writes the files the edit reaches (`reaching`); with a whole
        // render owed, or a catch-up's steps rendered, any file.
        const changed = outside()
        const reach = changed.size === 0 || writer.ahead() ? null : writer.reaching()
        const over = changed.size > 0 && (reach === null || [...changed.keys()].some(path => reach.has(path)))
        if (!over && (dirty || writer.changed() || writer.ahead())) save()
        // A rename's holders, written whole while this computer still writes
        // the files, so the versions handed over hold none half caught up
        // (EA15b part 2c). One a typing still defers waits for the next writer.
        // With a file changed outside Aleph it writes nothing, as at a close.
        catchUpNow(Infinity, Infinity, true)
        if (versionWaits()) {
          history?.dropPending()
          historyOwed = true
        } else history?.commitPending()
        // The versions so far reach the folder's copy, for the next writer to hold (EA13c).
        history?.handOverNow()
        if (over && dirty) armSave(ORG_FLUSH_DEBOUNCE_MS)
      },
      ready: tenure => {
        const records = readOrgFileRecords(db)
        for (const [path, blob] of Object.entries(tenure.files)) {
          if (blob === null ? !records.has(path) : records.get(path)?.blob === blob) continue
          // A file the index records otherwise: the watch takes it as named, with no read here (E103).
          watchSoon(0)
          return false
        }
        if (tenure.trash !== null) {
          const found = readTrashFile(folder)
          if (found.kind !== 'text' || found.sha256 !== tenure.trash) return false
        }
        // And the versions it named (EA13c, §10), the folder's copy read in a child process (E103).
        if (tenure.history !== undefined && history !== null) {
          const version = history.checkVersion(tenure.history)
          if (version !== true) return version === 'reading' ? 'reading' : false
        }
        return document === null || document.holds(tenure.heard)
      },
      took: from => {
        predecessor = from
        // History's versions continue the last writer's (EA13c, §10).
        if (from?.history !== undefined) history?.follow(from.history)
        // The merges this computer took while another wrote the files, settled now (EA13b, §5).
        if (document?.settleOwed() === true) requestOrgSync()
        // Every file it named is recorded already, with its blob and its copy:
        // `ready` waited for that, so none is read again (E103). The trash file is taken as named.
        if (from !== null) takeNamed(new Map(), () => false, hash => hash === from.trash)
        // The folder's copies checked against the index (EA13c).
        copies.taken()
        // And the note of a rename's catch-up, which the last writer may
        // have written or taken away since this computer last read it.
        noteText = null
        syncLabelsNote()
        // What this computer held back while another wrote the files, and the trash file whole.
        const ahead = takeAhead(db)
        if (from === null && ahead.length === 0) {
          // A rename's holders this computer's index lists, with no save to
          // follow: they follow once the writes pause (EA15b part 2c).
          if (writer.labelsDue()) armCatchUp(ORG_FLUSH_DEBOUNCE_MS)
          return
        }
        writer.touch(ahead)
        requestOrgSync()
      },
      left: () => {
        handing = null
        predecessor = null
        // An edit made while the files were sealed goes by this computer's log.
        if (dirty) armSave(ORG_FLUSH_DEBOUNCE_MS)
      },
      heard: () => document?.heardVersion() ?? {},
      held: () => document?.held() ?? null,
    }
    const role = new WriterRole(new DocumentFolder(folder, identity.id), identity.name, roleHooks)
    /** Another computer writes the files as this one opens: the open writes none of them. */
    const anotherWrites = role.anotherWrites()
    /** The role's first step is taken, after the open (EA13c). */
    let roleDecided = false
    /** Each file the layout leaves out, by its size and time when read: its blob, null for none. */
    const leftOutBlobs = new Map<string, OrgFileStamp & { blob: string | null }>()
    /**
     * The files of `listing` the layout leaves out, but for a sync service's
     * copies (EA13b, §6): a file whose text is a version a computer named,
     * made where two computers' writes met while cut off from each other.
     * The logs hold its edits. The writer takes it away; nobody is told.
     */
    const leftOutBut = (listing: ReadonlyMap<string, OrgFileStamp>): string[] => {
      const out: string[] = []
      for (const [path, stamp] of listing) {
        if (namedByLayout(path)) continue
        let known = leftOutBlobs.get(path)
        if (known === undefined || known.size !== stamp.size || known.mtimeMs !== stamp.mtimeMs) {
          let blob: string | null = null
          try {
            blob = blobId(readFileSync(join(folder, path), 'utf8'))
          } catch {
            // Gone since the listing.
          }
          known = { ...stamp, blob }
          leftOutBlobs.set(path, known)
        }
        if (known.blob === null || !role.namedBlob(known.blob)) out.push(path)
        else if (role.writing) {
          removeCopy(join(folder, path))
          leftOutBlobs.delete(path)
          console.log(`[org] ${path}, a sync copy of a version the devices' logs hold, taken away`)
        }
      }
      return out
    }
    // Every version of the file, in a repo beside the index (H1,
    // docs/plans/history.md), with the copy the folder carries read in
    // before the file as found is committed: a moved folder, or a new Mac,
    // brings its versions (V2, docs/plans/v2-self-contained-workspace.md).
    let history: WorkspaceHistory | null = null
    if (gitPath !== null) {
      history = WorkspaceHistory.open({
        gitPath,
        dir,
        build,
        bundles: historyBundleDir(folder),
        // The jobs process's open read them in moments ago (part 8).
        bundlesRead: builtByJob !== null,
        zone,
        // The computer that writes the files commits the versions and writes
        // the bundles (EA13c, §10); until the role's first step, one that
        // finds no other writing counts as writing, so the open's versions
        // are kept.
        // A writer handing the role over holds it until History's versions
        // are named: a quit meanwhile commits them and writes their bundle (E103).
        writes: () => role.holding || (!roleDecided && !anotherWrites),
        bundled: head => role.wroteHistory(head),
        // The folder's copy read in for the role's check: the role asks again (E103).
        readIn: () => devicesSoon(),
        // A large version's scan runs in the jobs process (EA15b part 2e).
        ...(jobs === undefined
          ? {}
          : {
              scan: files =>
                jobs.run({ kind: 'scan', gitPath, repo: join(dir, HISTORY_REPO), files }).done.then(result => {
                  if (!result.ok) throw new Error(result.error)
                  if (result.scanned === undefined) throw new Error('the scan gave no answer')
                  return result.scanned
                }),
            }),
      })
    }
    const opened = openWorkspaceIndex(dir, folder, {
      load,
      reload: (d, before, after) => reloadByHeading(d, before, after, { syncTagTemplate: loadBroadcast }),
      loadVersion: LOAD_STAMP,
      zone,
      behind: startRebuild !== undefined,
      // The jobs process built or joined the index moments ago (part 8).
      fresh: builtByJob !== null,
      rebuild: request.rebuild === true,
      ...(history === null ? {} : { history }),
      named: { file: (path, blob) => role.named(path, blob), trash: hash => role.namedTrash(hash), copy: (name, hash) => role.namedCopy(name, hash), leave: anotherWrites },
    })
    if (!opened.ok) {
      history?.close()
      // Nothing is written: the file stays as it is (./open-workspace.ts).
      const detail = opened.error instanceof Error ? (opened.error.stack ?? opened.error.message) : String(opened.error)
      console.error('[org] the workspace could not be loaded:', detail)
      writeStartupError(appDataDir, detail)
      status = { path: homePath, dir: next.dir, status: 'unreadable' }
      lock.release()
      return
    }
    // Written down as well as printed: a packaged app's output goes nowhere,
    // and this is how a launch on the user's machine says which path it took.
    console.log(`[startup] ${folder}: index ${opened.path} in ${opened.ms} ms`)
    if (opened.leftOut.length > 0) console.log(`[startup] left out of the load, which the layout doesn't name: ${opened.leftOut.join(', ')}`)
    if (opened.leftOut.length > 0) noticeLeftOut(leftOutBut(listOrgFiles(folder)))
    try {
      writeFileSync(
        join(dir, 'last-open.json'),
        `${JSON.stringify(
          {
            path: opened.path,
            ms: opened.ms,
            at: new Date().toISOString(),
            ...(builtByJob === null ? {} : { job: { path: builtByJob.path, ms: builtByJob.ms } }),
          },
          null,
          2,
        )}\n`,
      )
    } catch {
      // A diagnostic only.
    }

    let db = opened.db
    // The Library's view, which no file holds, from the settings (EA12c),
    // which the index keeps since EA13c.
    applyLibraryView(db, settingsFromIndex(db).library, Date.now())
    /**
     * The load's version that built the index, which every save records: this
     * build's, or another until the rebuild behind the window swaps (EA11).
     */
    let indexLoad = opened.builtBy ?? LOAD_STAMP
    /** The files the saves and reloads wrote since the idle check last ran: the ones it renders (EA12a). */
    let savedSince = new Set<string>()
    /**
     * The files a reload found changed outside Aleph whose copies are the
     * files as found, until a save renders them (EA15b part 4, E50): one
     * whose render is the text found is the writer's render again (`landSave`).
     */
    const foundOutside = new Set<string>()
    /** The trash file as the last save rendered it: a new render asks again about every block it holds (EA12b). */
    let lastTrash: RenderedTrash | null = null
    // What the open wrote (a rebuild's rewrite, a recovery) is a version
    // of its own, after the files as found. A rename's holders an earlier
    // session left behind wait for their catch-up first (EA15b part 2c).
    /** History's next version takes every file the index records, once a rename's holders are written (`caughtUp`). */
    let historyOwed = labelsBehind(db)
    if (!historyOwed) history?.catchUp(recordedBlobs(db), path => last.fileOf(path))
    // The folder's copy of the history is written every half hour, and at
    // the switch or the quit that closes it.
    history?.bundleEvery(HISTORY_BUNDLE_MS)
    // Vectors beside the index, in a file no rebuild touches
    // (docs/plans/s2-semantic-index.md); an index built again has each checked (EA9).
    const semantic =
      startSemantic?.({
        indexPath: join(dir, DB_FILENAME),
        vectorsPath: join(dir, 'vectors.db'),
        // A reload by heading at the open told it nothing: each is checked.
        // The jobs process building the index counts as a rebuild (part 8a).
        rebuilt: opened.path === 'rebuilt' || opened.path === 'reloaded' || builtByJob !== null,
        // A pass's end names the Related lists and the search nodes by
        // meaning it could have changed, with the index's status (EA9).
        onPassed: (related, queries) => {
          if (current === null) return
          sendMeaning(related)
          const nodes = searches.byMeaning(queries)
          if (nodes.length === 0) return
          snapshots.searchesChanged(nodes)
          sendSearchResults(nodes)
        },
      }) ?? null
    // And the thread a search query runs whole on (EA8).
    const searchRuns = startSearchRuns?.(join(dir, DB_FILENAME)) ?? null
    // And the thread the phone's snapshot is built on (EA12b).
    const liveDb = () => (stopped || !db.open ? null : db)
    const snapshotBuilds = startSnapshots?.(join(dir, DB_FILENAME), folder, liveDb) ?? snapshotsHere(folder, liveDb)
    const placesTexts = startPlaces?.(join(dir, DB_FILENAME), liveDb) ?? placesHere(liveDb)
    // The activity log, in a file of its own beside them.
    let activity: ActivityLog | null = null
    if (preferences !== undefined) {
      try {
        activity = openActivityLog(dir, { preferences })
      } catch (err) {
        console.error('[activity] the log failed to open; nothing is recorded:', err)
      }
    }
    // From here every write the session makes is recorded for the writer:
    // the open's own writes are in the file already. A file it doesn't hold
    // starts from the text its last save wrote (EA15b).
    const renderedBase = (path: string) => last.rendered(path)
    let writer = new OrgWriter(db, null, renderedBase)
    writer.install()
    // And for the windows, which hear what each write changed (EA6). Every
    // change set is held against a diff of the tables with the e2e
    // harness's ALEPH_VERIFY_CHANGES.
    const verifying = process.env['ALEPH_VERIFY_CHANGES'] === '1'
    const changesLog = verifying ? join(dir, 'change-set-misses.log') : null
    let changes = new ChangeSets(db, changesLog)
    changes.install()
    // The kept graph settled as the session opens (EA14b): an index made
    // before it builds it here, where a keystroke would have. Unless the
    // Graph is off on this computer (Settings › Features).
    keepGraph(db, preferences?.get().features.graph ?? true)
    settleGraph(db)
    takeGraphDelta(db)
    // And for the document your devices keep in step (EA13a,
    // docs/plans/ea13-devices-in-sync.md): its own triggers, its buckets in
    // app data, and its log and base in the folder. It takes each write once
    // the call has answered the window.
    let document: WorkspaceDocument | null = null
    try {
      document = new WorkspaceDocument(db, { dir, folder, zone, writes: () => role.writing })
      // An index built again from files that may lack this computer's edits
      // takes them from the document (EA13b); one that held an edit the
      // files lacked at a crash is read whole into it. One the jobs process
      // built is a rebuild too (part 8a), whatever path this open took; the
      // document work the job already did (a join, `intoIndex`) is done (8b).
      document.open({
        intoIndex:
          builtByJob?.documentDone !== true &&
          (opened.path === 'rebuilt' || builtByJob !== null) &&
          (anotherWrites || opened.heldBack === true || builtByJob?.heldBack === true),
        whole: opened.path === 'recovered',
      })
    } catch (err) {
      console.error('[document] the document could not open; the session goes on without it:', err)
      document = null
    }
    // And kept in every search node's results, before any window hears of
    // them (EA8, docs/plans/ea8-search-kept-current.md).
    const searches = new SearchKeeper({ runs: searchRuns === null ? null : (filter, limit, meaning) => searchRuns.run(filter, limit, meaning) })
    // And in the order of each long sorted list a window shows, sorted on
    // the same thread, and in the Library's orphans (EA10,
    // docs/plans/ea10-long-lists-by-window.md, §2).
    const lists = new ListKeeper({ orders: searchRuns === null ? null : (parentId, view, only) => searchRuns.order(parentId, view, only) })
    // And the holders of each node many values name a window lists, read
    // and sorted on the same thread (EA15b part 9).
    const holders = new HolderKeeper({ build: searchRuns === null ? null : (id) => searchRuns.holders(id) })
    // And the Unlinked mentions of each page whose names many rows say,
    // read on the same thread (EA15b part 10).
    const unlinked = new UnlinkedKeeper({ build: searchRuns === null ? null : (id, rule) => searchRuns.unlinked(id, rule) })
    // And the Calendar's days, read first on the same thread (E110).
    const days = new DaysKeeper({ read: searchRuns === null ? null : () => searchRuns.days(), verifyLog: changesLog })
    // And the rows each filtered list shows (docs/plans/view-filter.md):
    // a change set names the lists whose shown rows it changed. The
    // Library's is built on the same thread (docs/plans/library-filter.md).
    const filters = new ListFilters(sendLists, { runs: searchRuns === null ? null : (filter, limit, meaning) => searchRuns.run(filter, limit, meaning) })
    // Each change set names the search nodes whose results changed, and
    // the phone's snapshot hears them; a node whose query no re-test keeps
    // is named once writing pauses, in a change set of its own.
    let later = new Set<string>()
    let laterTimer: NodeJS.Timeout | null = null
    // And a query that reads the clock changes at local midnight with
    // nothing written: its nodes are named then.
    let midnightTimer: NodeJS.Timeout | null = null
    const armMidnight = () => {
      if (midnightTimer !== null) clearTimeout(midnightTimer)
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      midnightTimer = setTimeout(() => {
        midnightTimer = null
        if (current !== null) {
          const nodes = searches.midnight()
          snapshots.searchesChanged(nodes)
          sendSearchResults(nodes)
        }
        armMidnight()
      }, next.getTime() - now.getTime() + 1000)
    }
    const keeping = (from: ChangeSets) => ({
      drain: () => {
        document?.changed()
        let body = from.drain()
        // What they changed of the kept graph goes with them, and alone
        // when they changed nothing else: a node's place (EA14b).
        // It goes out in the next change set, whose number it keeps for
        // the slots it gave to another node (EA14d, part 3).
        const graph = current === null ? null : takeGraphDelta(current.ctx.db, changeSeq() + 1)
        if (body === null) {
          if (graph === null) return body
          body = { blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [], globals: [] }
        }
        if (graph !== null) body.graph = graph
        // What a document reads goes to the semantic index, `renamed` with
        // it, which no window hears (EA9).
        semantic?.changed(body)
        delete body.renamed
        // The holders a node's name settled names are the kept searches'
        // to leave out (EA15b part 2); a window reads them as any.
        const { followers, daysIn } = body
        delete body.followers
        delete body.daysIn
        if (current === null) return body
        if (taking) {
          // A large take lands in ticks (part 8c): the kept searches and
          // lists are cleared whole at its end, and no slice is re-tested
          // meanwhile. The windows still hear what changed.
          body.results = []
          return body
        }
        filters.take(current.ctx, body)
        lists.take(current.ctx, body)
        holders.take(current.ctx, body, followers ?? [])
        unlinked.take(current.ctx, body)
        days.take(current.ctx.db, body, daysIn)
        const named = searches.take(current.ctx, followers === undefined ? body : { ...body, followers })
        body.results = named.now
        snapshots.searchesChanged([...named.now, ...named.later])
        for (const id of named.later) later.add(id)
        if (later.size > 0) {
          if (laterTimer !== null) clearTimeout(laterTimer)
          laterTimer = setTimeout(() => {
            laterTimer = null
            const nodes = [...later]
            later = new Set()
            if (current !== null) sendSearchResults(nodes)
          }, SEARCHES_SETTLE_MS)
        }
        return body
      },
    })
    setChangeSource(keeping(changes))
    // And heard for the folder's copies (V2): positions and widths a second
    // after their last change. The trash file follows each save (EA4).
    // The computer that writes the files writes them, naming each (EA13c).
    const copiesRole = {
      writes: () => role.writing,
      named: (name: string, hash: string) => role.namedCopy(name, hash),
      wrote: (name: string, hash: string) => role.wroteCopy(name, hash),
      wroteAll: (copies: ReadonlyArray<readonly [string, string]>) => role.wroteCopies(copies),
      // Writing a copy records it in the index: it waits for a large write's end (EA15b part 3).
      paused: () => writing,
    }
    // And the Graph's places, in 64 files, their texts made on a thread (EA14d, part 5).
    const placesOf = (on: Database) => (heard: () => void) => new PlacesCopy(on, folder, placesTexts, heard, copiesRole)
    let copies = new WorkspaceCopies(db, folder, copiesRole, placesOf(db))
    copies.install()
    let trashFile = new TrashFile(db, folder)
    // And the rows the trash holds follow its entries (EA4).
    let trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    // The phone's snapshot of the graph (M2, docs/plans/m2-snapshot-and-captures.md),
    // written into `.aleph/` once the saves settle, and at quit. It reads the
    // index and the writer open now, which a reload replaces, at each call.
    const snapshots = new SnapshotWriter({
      folder,
      // The computer that writes the files writes it (EA13b).
      ctx: () => (stopped || !db.open || !role.writing ? null : (current?.ctx ?? null)),
      builds: () => snapshotBuilds,
      pending: () => dirty || timer !== null || flight !== null || saveOwed || taking || writing,
      siteIcons: () => keptSiteIcons(appDataDir, workspaceSettings(folder).previews),
    })
    // The kept views read everything again: the index built again, a large write rolled back, or a take landed.
    const clearKept = () => {
      for (const kept of [searches, lists, holders, unlinked, days, filters]) kept.clear()
      snapshots.searchesChanged('all')
    }
    // Every save checks every one; the e2e harness sets it.
    const verifyEverySave = process.env['ALEPH_VERIFY_ORG_WRITES'] === '1'
    const poolBytes = Number(process.env['ALEPH_SAVE_POOL_BYTES'] ?? SAVE_POOL_BYTES)
    const takeJobBytes = Number(process.env['ALEPH_TAKE_JOB_BYTES'] ?? TAKE_JOB_BYTES)
    const saveJobBlocks = Number(process.env['ALEPH_SAVE_JOB_BLOCKS'] ?? SAVE_JOB_BLOCKS)
    const foundJobBytes = Number(process.env['ALEPH_FOUND_JOB_BYTES'] ?? FOUND_JOB_BYTES)
    /** Stands for a text the jobs process rendered and staged (EA15b part 3): this process never held it. */
    const AWAY = new EncodedText('')
    // And every reload by heading against a fresh load (EA11).
    const verifyingReloads = process.env['ALEPH_VERIFY_RELOAD'] === '1'
    let dirty = false
    let timer: NodeJS.Timeout | null = null
    /** The document's log, waiting on a write the files don't hold (EA13c). */
    let logTimer: NodeJS.Timeout | null = null
    let idleTimer: NodeJS.Timeout | null = null
    /** The session closed, or its index failed to reopen after a reload: nothing more is written. */
    let stopped = false
    /** A row was left with its edit still to be saved: that save cuts a version. */
    let cutAtSave = false
    /**
     * A save whose ids and writes are in the thread pool (EA15b, part 1c,
     * `SaveFlight`): until it lands, its render's edits are in neither the
     * folder nor `dirty`. Whatever reads the folder, its record, Aleph's
     * copies or History's pending versions lands it first (`settle`).
     * A large save rendering in the jobs process is the save in flight too
     * (EA15b part 3, `saveAway`): its `finish` stops the job and renders here.
     */
    let flight: { finish(): void } | null = null
    /** The save thread, started at the first save that flies (EA15b part 2d). */
    let saveBytes: SaveBytes | null = null
    /** The debounced save came due while one flew: it follows the landing. */
    let saveOwed = false
    /**
     * The next step of a rename's catch-up (EA15b part 2c): the holders'
     * headings the files take a few at a time once the writes pause.
     */
    let catchTimer: NodeJS.Timeout | null = null
    /** A catch-up's save waited for a file still being written outside Aleph, this many times (EA15b part 2e, F10). */
    let landWaited = 0
    /** When the first step rendered since the last save's render (EA15b part 2e); null with nothing rendered since. */
    let aheadSince: number | null = null
    /** The idle check met a rename's holders still behind: it runs once they're written. */
    let checkOwed = false
    /** The rebuild behind the window waits for them too: it reads the files. */
    let rebuildOwed = false
    /**
     * Another device's large change is on its way in (EA15b part 8c): the
     * import in the jobs process, then the apply in ticks here. Saves, the
     * document's own work, the role's steps and the watcher's reloads wait
     * for the landing; the index keeps every edit meanwhile.
     */
    let taking = false
    /**
     * A large write of your own runs in slices (EA15b part 3,
     * `services/write-line.ts`): one transaction held open across ticks.
     * What a take parks waits for it too, and whatever else would write the
     * index on a timer or an event, or read it whole: a rollback would take
     * such a write with it, and a reader would hold half a write.
     */
    let writing = false
    /**
     * The workspace's write line: every call waits its turn in it, and a
     * large write runs through it. It starts one only with no save in flight
     * and no take applying, since a save's landing writes its record into
     * the index, which a rollback would take back with the files written.
     */
    const line = new WriteLine({
      ready: () => flight === null && !taking,
      begin: () => {
        writing = true
        document?.park()
        // No whole run starts on the search thread until it ends: the thread
        // reads committed rows alone, and would miss the slices made so far.
        for (const kept of [searches, lists, holders, unlinked, days]) kept.hold()
        filters.holdRuns()
        // The rows held for a redo, as they stand: a rollback puts them back so.
        markTaking(db)
      },
      end: committed => {
        writing = false
        document?.unpark()
        if (committed) keptTaking(db)
        if (!committed) {
          // What a step kept in memory of the rows it wrote went with them:
          // the tags' lineage, read inside the transaction, and the rows an
          // undo began holding or a redo brought back.
          forgetTagLineage(db)
          refusedTaking(db)
          // What its slices told the kept views and the windows never was: all read again.
          changes.dropAll()
          clearKept()
          sendEverything()
          // The index's mark went with the rollback when a slice's write was
          // the first since the last save: an edit still to save keeps it.
          if (dirty && db.open) {
            try {
              markIndexDirty(db)
            } catch (err) {
              console.error('[org] failed to mark the index changed:', err)
            }
          }
        }
        // The runs that waited start now, on the write committed or rolled back.
        for (const kept of [searches, lists, holders, unlinked, days]) kept.unhold()
        filters.unholdRuns()
        // A reload of many headings lands with its commit, before a save or a call that waited (`slicing`).
        try {
          slicing?.ended(committed)
        } catch (err) {
          console.error('[org] the reload from the file failed:', err)
        }
        afterTaking()
      },
      changed: () => {
        requestOrgSync()
        sendChangeSet()
      },
      progress: sendLongWrite,
      // The WAL's checkpoint after a large write, on the save thread's own
      // connection (EA15b part 16, E95).
      ...(startSaveBytes === undefined ? {} : { checkpoint: () => (saveBytes ??= startSaveBytes()).checkpoint(join(dir, DB_FILENAME)) }),
    })
    /**
     * Files changed outside Aleph are being read in the jobs process (EA15b
     * part 4, `readAway`): the debounced save, a rename's catch-up, the idle
     * check, a take, a filing of the phone's captures and a swap wait for
     * its answer to land, the index keeping every edit meanwhile, and a
     * second change found sets `again`. A caller that holds the process
     * stops it and reads here (`stopReading`). `gen` is `saveGen` as it
     * started: an answer from before another save is dropped.
     */
    let reading: { run: RunningJob; again: boolean; gen: number; label: string } | null = null
    /** The jobs process's read failed: the watch's next one is made here. */
    let readHere = false
    /**
     * A reload from outside runs in turns (EA15b part 4b, step 7,
     * `reloadFiles`): its tries each a task, the write line held between
     * them, and a try of many headings in slices on the line (part 4, step
     * 7). The line tells it each such try's end, in the tick of its commit
     * or its rollback: the foreign keys go back on, and a try that committed
     * lands there (its records, its copies, its save), so a quit that
     * finishes the write finds the files recorded as the index holds them.
     * Null once it is over, or given up: a quit, a switch or a rebuild takes
     * it (`cancel`), and it ends at its next turn, a try rolled back then
     * followed by none.
     */
    let slicing: { ended(committed: boolean): void } | null = null
    /**
     * A reload from outside is under way: its files read in the jobs
     * process (`reading`), or its tries and slices running (`slicing`).
     * What would write the index or the files, or read them whole, waits
     * for its landing: the debounced save, a rename's catch-up, the idle
     * check, a take, a filing of the phone's captures, a swap, the watch.
     * The writer's role waits for the tries and slices alone (`slicing`):
     * a reload still reading asks the role at its landing.
     */
    const reloading = () => reading !== null || slicing !== null
    /** The import running in the jobs process, stopped at a switch or quit. */
    let takeRun: RunningJob | null = null
    /** The idle check's render running in the jobs process (part 8d). */
    let checkRun: RunningJob | null = null
    /** Saves landed since the session opened: a check whose count moved reads a changed index, and starts again. */
    let saveGen = 0
    /** Names each save's staged files apart. */
    let flights = 0
    let watcher: FSWatcher | null = null
    let watchTimer: NodeJS.Timeout | null = null
    let devicesTimer: NodeJS.Timeout | null = null
    let watchPoll: NodeJS.Timeout | null = null
    /** The phone's captures (M2), filed as they arrive: watched while the file is. */
    const captures = new PhoneCaptures(folder, file => fileFromPhone(file))

    // A save that differs from a full render is a bug in the writer: it is
    // written down where it can be found, and the full render is written.
    const divergence = (path: string, saved: string, full: string) => {
      const a = saved.split('\n')
      const b = full.split('\n')
      const at = a.findIndex((line, i) => line !== b[i])
      const report =
        `${new Date().toISOString()} the save of ${path} differs from a full render at line ${at + 1}\n` +
        `  saved: ${a.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n` +
        `  full:  ${b.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n`
      console.error(`[org] ${report}`)
      try {
        appendFileSync(join(dir, 'org-write-divergence.log'), report)
      } catch {
        // The console has it.
      }
      writer.reset('a check found the file and the index apart')
    }

    /** The note of a rename's catch-up as the folder holds it (`labels-note.ts`); null until read. */
    let noteText: string | null = null
    /**
     * The note follows the index's list (EA15b part 2d,
     * docs/plans/ea15-the-budgets.md, decision 15): written by the computer
     * that writes the files, before the files of each save, so it names a
     * renamed node before any file shows its new name, and after the landing
     * that takes a node off the list. A rebuild from the files reads it.
     */
    const syncLabelsNote = () => {
      if (stopped || !db.open || !role.writing) return
      try {
        const text = renderLabelsNote(behindNote(db))
        noteText ??= readLabelsNoteText(folder)
        if (text === noteText) return
        writeLabelsNote(folder, text)
        noteText = text
      } catch (err) {
        console.error("[org] the note of a rename's catch-up could not be written:", err)
      }
    }

    // Every write records what it put in the files, in the same tick as the
    // renames that put them there, so nothing that reads the folder finds the
    // one without the other. The trash file goes first: a crash between the
    // two leaves no trashed row out of both (EA4). Only the files whose text
    // changed are written (EA12a), from the texts staged in app data (EA15b,
    // part 1c). `clean`: no write from the window landed since the render.
    const commit = (
      changes: ReadonlyMap<string, SavedText | null>,
      blobs: ReadonlyMap<string, string>,
      staged: StagedTexts,
      trash: RenderedTrash,
      unwritten: Unwritten,
      by: HistoryWriter,
      clean: boolean,
      labels: LabelsWritten,
      /** A large save's, from the jobs process: its texts never reached this process. */
      away = false,
    ) => {
      saveGen++
      // The note names a renamed node before any file shows its new name,
      // the trash file among them (EA15b part 2d).
      syncLabelsNote()
      trashFile.write(trash)
      // The copies of the files written are no render of what the folder
      // holds until they follow it: a stop between leaves them unmarked (EA15b).
      last.unmark(changes.keys())
      const placed = (of: Map<string, string>) => new Map([...changes].map(([path, text]) => [path, text === null ? null : of.get(path)!]))
      const { wrote, gone } = landOrgFiles(folder, staging, placed(staged.files), blobs)
      recordOrgFiles(db, wrote, gone, unwritten, indexLoad, Date.now(), clean)
      // A renamed node whose every holder the files now hold leaves the list (EA15b part 2c).
      writer.landed(labels)
      // And the note, after the files that caught it up (EA15b part 2d).
      syncLabelsNote()
      // Written from the index, which holds the document's base (EA13d).
      document?.rendered()
      last.placeRendered(placed(staged.copies))
      for (const path of changes.keys()) savedSince.add(path)
      // The phone's captures the files now hold leave their files, and not before (M2).
      captures.written()
      // A save is the semantic index's cue: it embeds what changed once the saves settle.
      semantic?.saved()
      // And the phone's snapshot's, which follows once the saves settle (M2).
      snapshots.saved()
      // And the document's log takes what the document took since (EA13a).
      document?.saved()
      // A large save hands History no text, nor one whose month was written from its parts (E107): its version takes every file
      // the index records, from Aleph's copies, as the one after a rename's
      // catch-up does (EA15b part 3, decision 28).
      const fromCopies = away || [...changes.values()].some(text => text instanceof TextParts)
      if (fromCopies && history !== null) {
        history.dropPending()
        historyOwed = true
      }
      // While a rename's holders are behind, the version waits for them (EA15b part 2c).
      const waits = versionWaits()
      if (history !== null && !fromCopies) {
        const texts = new Map([...changes].map(([path, text]) => [path, text instanceof EncodedText ? text.text : null]))
        // A filing of the phone's captures is a version of its own (M2),
        // or joins the one after the catch-up.
        if (by === 'phone' && !waits) {
          history.record(texts, 'phone', blobs)
        } else {
          history.saved(texts, blobs)
          if (!waits && ((cutAtSave && clean) || history.pendingFor() >= HISTORY_MAX_WAIT_MS)) history.commitPending()
        }
      }
      // A row left after the render: its edit is the next save's, and so is the cut.
      if (clean && !waits) cutAtSave = false
      // Named in this computer's file, after its log took the save: a computer taking the role checks both (EA13b).
      role.wrote(new Map([...changes].map(([path, text]) => [path, text === null ? null : blobs.get(path)!])), trashRecord(db)?.sha256 ?? null)
      scheduleIdleCheck()
      // The version a large save owes, once nothing else holds it back, in a task of its own.
      if (fromCopies) {
        const on = db
        setImmediate(() => {
          if (!stopped && on.open && db === on && current?.ctx.db === on) caughtUp(false)
        })
      }
    }

    /** `commit` from texts in hand, holding the process: the idle check's full render. */
    const commitNow = (changes: FolderChanges, trash: RenderedTrash, unwritten: Unwritten) => {
      const texts = new Map([...changes].map(([path, text]) => [path, text === null ? null : new EncodedText(text)]))
      const blobs = new Map<string, string>()
      const bytes = new Map<string, Uint8Array>()
      for (const [path, text] of texts) {
        if (text === null) continue
        blobs.set(path, text.blobNow())
        bytes.set(path, text.bytes)
      }
      commit(texts, blobs, stageTextsSync(staging, `c${++flights}`, bytes), trash, unwritten, 'aleph', !dirty, [])
    }

    /**
     * What a render changed in the folder: each file whose text differs from
     * the blob the index recorded, and each file it no longer writes; after
     * a render of the whole folder, each recorded file it left out too.
     */
    const changesFrom = <T,>(files: ReadonlyMap<string, T | null>, whole: boolean, blobOf: (path: string, text: T) => string): Map<string, T | null> => {
      const changes = new Map<string, T | null>()
      const records = readOrgFileRecords(db)
      for (const [path, text] of files) {
        const record = records.get(path)
        if (text === null ? record !== undefined : record?.blob !== blobOf(path, text)) changes.set(path, text)
      }
      if (whole) for (const path of records.keys()) if (!files.has(path)) changes.set(path, null)
      return changes
    }

    // Leaving a row cuts a version (your answer, 2026-10-18): its edit is in
    // the index already, the window sends its last save first. A save still
    // waiting takes the cut; with none, what the saves wrote is committed now.
    // A text the last version holds commits nothing.
    const cutVersion = () => {
      if (history === null || stopped) return
      // A rename's holders still behind: the cut waits for the catch-up (EA15b part 2c).
      if (dirty || timer !== null || flight !== null || saveOwed || versionWaits()) {
        cutAtSave = true
        return
      }
      history.commitPending()
    }

    /**
     * Whether History's next version waits: a rename's holders not all
     * written (EA15b part 2c), or a version owed that takes every file.
     */
    const versionWaits = () => historyOwed || writer.labelsBehind()

    // History opening lists what you just wrote: a save still waiting goes
    // now (through the merge, when the file changed outside Aleph), and its
    // version is committed before the list is read.
    const settleVersion = async () => {
      if (history === null || stopped) return
      settle()
      // A save that waits for changed files being read in the jobs process
      // goes now too: the read stops, and the save's own reload reads them here (EA15b part 4).
      if (saveOwed) stopReading()
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
        saveOrMerge()
      }
      // A rename's holders reach the files first, a step a turn: no version
      // holds a file half caught up (EA15b part 2c).
      // A large write of your own that started in one of those turns goes
      // first (EA15b part 3): a step's save would land inside its transaction.
      while (!stopped && db.open && role.writing && !writing && writer.labelsDue()) {
        if (!catchUpNow(-Infinity, 1)) break
        await new Promise(resolve => setImmediate(resolve))
      }
      if (stopped) return
      if (!versionWaits()) history.commitPending()
      await history.settled()
    }

    /** What a large save's job staged and no landing took, removed: the files its label names. */
    const dropStaged = (label: string) => {
      try {
        for (const name of readdirSync(staging)) if (name.startsWith(`${label}g`)) rmSync(join(staging, name), { force: true })
      } catch {
        // No staging folder yet: nothing was staged.
      }
    }

    /**
     * A large save, rendered in the jobs process (EA15b part 3,
     * docs/plans/ea15-the-budgets.md, decisions 21 to 28, `save-job.ts`):
     * the writer hands over what its triggers recorded (`away`), and the
     * save lands here in one tick once the job answers, as any save
     * (`landSave`). Until then it is the save in flight: whatever must have
     * it landed (`settle`) stops the job, gives the writer its record back
     * and renders here. A write made meanwhile is the next save's, and the
     * index keeps its mark. False when the next render takes the folder
     * whole, which stays here (E47).
     *
     * A file changed outside Aleph while the job ran is never written over
     * (LR1): the job renders from the index and reads no file, so the
     * landing asks first, as a save here does before it renders. With one
     * of the files it staged changed, nothing of the flight lands: the
     * writer takes its record back, the file loads through the reload in
     * place, merged with what Aleph holds, and the reload's save renders
     * again. One the job did not stage is the watch's to load, after the
     * landing. A flight stopped for a save here (`finish`) asks about the
     * whole folder, and leaves the edit to the merge its caller, or the
     * save it arms, takes next.
     */
    const saveAway = (by: HistoryWriter): boolean => {
      if (jobs === undefined) return false
      const start = performance.now()
      const from = writer
      const on = db
      const ask = from.away()
      if (ask === null) return false
      // The ask took every write so far: one after it marks the index
      // again, and is the next save's.
      dirty = false
      aheadSince = null
      const label = `j${++flights}`
      const run = jobs.run({ kind: 'save', dir, staging, label, ...ask, writes: role.writing })
      const named = ask.recorded.changed.length + ask.recorded.parents.length
      /** Nothing of the flight lands: the job stopped, what it staged removed, and its record the writer's again, with whatever was written since. */
      const takeBack = () => {
        flight = null
        run.stop()
        dropStaged(label)
        from.giveBack(ask)
        dirty = true
      }
      const mine = {
        finish: () => {
          if (flight !== mine) return
          takeBack()
          // A file changed outside Aleph since the job started: nothing is
          // rendered over it. Whoever asked for the landing reads the folder
          // next and takes the merge (a reload, a quit); the save armed here
          // takes it otherwise.
          if (role.writing && outside().size > 0) {
            saveOwed = true
            afterFlight()
            return
          }
          save(by, true)
        },
      }
      flight = mine
      /** The job failed, or can't be landed: the save renders here. */
      const here = () => {
        try {
          mine.finish()
        } catch (err) {
          console.error('[org] a save failed:', err)
        }
      }
      const timing = { start, held: performance.now() - start }
      void run.done.then(result => {
        if (flight !== mine) return
        if (stopped || !on.open || db !== on || current?.ctx.db !== on) return
        auditScope('org-save', () => {
          const saved = result.ok ? result.saved : undefined
          if (saved === undefined || saved.files === null || saved.trash === null || saved.unwritten === null) {
            if (!result.ok) console.error('[org] a large save failed in the jobs process; it renders here:', result.error)
            else if (saved !== undefined) from.reset("a file a render alone can't scope")
            return here()
          }
          const { files, trash, unwritten } = saved
          // A file the landing would write, changed outside Aleph while the
          // job ran (LR1): it loads first, and its reload's save writes what
          // the job rendered, and what the merge made of it.
          const met = role.writing ? outsideAmong(files.filter(file => file.changed).map(file => file.path)) : 0
          if (met > 0) {
            console.log(`[org] a large save found ${met} ${met === 1 ? 'file' : 'files'} changed outside Aleph as it landed; nothing of it is written, and the reload goes first`)
            takeBack()
            try {
              saveOrMerge(false)
            } catch (err) {
              console.error('[org] background sync failed:', err)
            }
            // A reload that waits for a write still in progress outside landed nothing.
            if (flight === null) afterFlight()
            return
          }
          const staged: StagedTexts = { files: new Map(saved.staged?.files ?? []), copies: new Map(saved.staged?.copies ?? []) }
          // Every file as the save leaves the folder, against a full render,
          // as `save` compares: a landing no write has passed, with no
          // rename's holders behind.
          if (verifyEverySave && !dirty && !from.labelsBehind()) {
            const full = renderFolder(on)
            const records = readOrgFileRecords(on)
            const rendered = new Map(files.map(file => [file.path, file.blob]))
            const blob = (path: string) => (rendered.has(path) ? rendered.get(path)! : (records.get(path)?.blob ?? null))
            const apart = [...new Set([...records.keys(), ...rendered.keys(), ...full.files.keys()])].filter(path => {
              const text = full.files.get(path)
              return blob(path) !== (text === undefined ? null : blobId(text))
            })
            if (apart.length > 0) {
              const savedText = (path: string): string => {
                const at = staged.files.get(path)
                if (at === undefined) return rendered.get(path) === null ? '' : (last.read(path) ?? '')
                try {
                  return readFileSync(at, 'utf8')
                } catch {
                  return ''
                }
              }
              // Written down, and the folder rendered whole here (`divergence` resets the writer).
              for (const path of apart) divergence(path, savedText(path), full.files.get(path) ?? '')
              unstage(staged)
              return here()
            }
          }
          const changes = new Map<string, EncodedText | null>()
          const blobs = new Map<string, string>()
          for (const file of files) {
            if (file.blob !== null) blobs.set(file.path, file.blob)
            if (file.changed) changes.set(file.path, file.blob === null ? null : AWAY)
          }
          from.tookAway(saved.keys)
          trashFile.take(trash)
          lastTrash = trash
          const how =
            `in the jobs process: ${named} blocks and lists named, ${saved.rendered} ${saved.rendered === 1 ? 'file' : 'files'} rendered, ` +
            `${(saved.chars / 1_048_576).toFixed(1)} M characters; the job reached ${Math.round(saved.ms.reach)} ms, rendered ${Math.round(saved.ms.render)} ms, ` +
            `staged ${Math.round(saved.ms.stage)} ms, trash ${Math.round(saved.ms.trash)} ms, heap ${saved.heapMB} MB`
          try {
            const rendered = new Set(files.filter(file => file.blob !== null).map(file => file.path))
            landSave({ changes, blobs, staged }, { trash, unwritten, by, how, timing, labels: [], rendered, away: true })
          } catch (err) {
            // As a save that fails as it lands (`SaveFlight`): its edits are
            // the next save's, whole, which a write or a quit asks for.
            unstage(staged)
            dirty = true
            from.reset('a write failed')
            afterFlight()
            console.error('[org] a save failed:', err)
          }
        })
      })
      return true
    }

    /**
     * Render what changed and write it; `by` names its version's writer.
     * The render is made here; its texts' ids and writes go through the
     * thread pool when they pass `poolBytes` and `wait` doesn't ask for the
     * save landed on return (EA15b, part 1c), and the save lands once they're
     * done (`landSave`). A save still landing lands first. A large one
     * renders in the jobs process (`saveAway`).
     */
    const save = (by: HistoryWriter = 'aleph', wait = true, step = false, begun?: number) => {
      settle()
      // A large save renders in the jobs process (EA15b part 3): the
      // debounced one alone, which nothing waits for.
      const away = !wait && !step && jobs !== undefined && saveJobBlocks >= 0
      // A save nothing waits for leaves a large month the catch-up works on ahead (E107).
      const keep = !wait && !step
      if (away && writer.waiting() > saveJobBlocks && saveAway(by)) return
      // A landing of a rename's catch-up counts from the step that asked for it (EA15b part 2d).
      const start = begun ?? performance.now()
      let out: RenderedOrg
      // The render takes whatever the catch-up's steps rendered (EA15b part 2e).
      aheadSince = null
      try {
        // One that reaches more files than a save renders here gives its
        // record back and goes there too.
        const bounded = away ? writer.render({ files: SAVE_JOB_FILES, bytes: SAVE_JOB_BYTES }, keep) : writer.render(undefined, keep)
        if (bounded !== null) out = bounded
        else {
          if (saveAway(by)) return
          out = writer.render(undefined, keep)
        }
      } catch (err) {
        writer.reset('a render failed')
        throw err
      }
      // Not while a rename's holders are behind: the files keep the old name
      // there until the catch-up writes them (EA15b part 2c).
      if (verifyEverySave && !writer.labelsBehind()) {
        // Every file as the save leaves the folder, against a full render.
        const changes = new Map([...changesFrom(out.files, out.whole, (_, text) => blobId(String(text)))].map(([path, text]) => [path, text === null ? null : String(text)]))
        const full = renderFolder(db)
        const records = readOrgFileRecords(db)
        const blob = (path: string) => {
          if (!changes.has(path)) return records.get(path)?.blob ?? null
          const text = changes.get(path)!
          return text === null ? null : blobId(text)
        }
        const apart = [...new Set([...records.keys(), ...changes.keys(), ...full.files.keys()])].filter(path => {
          const text = full.files.get(path)
          return blob(path) !== (text === undefined ? null : blobId(text))
        })
        if (apart.length > 0) {
          for (const path of apart) divergence(path, (changes.has(path) ? changes.get(path) : last.read(path)) ?? '', full.files.get(path) ?? '')
          out = { ...out, files: full.files, whole: true, carries: full.written, asked: null, touched: { ...out.touched, globals: true } }
        }
      }
      // The trash file beside them, and what neither holds (EA4).
      const trash = trashFile.render(out.carries, out.touched)
      const unwritten = unwrittenAfter(db, out, trash, lastTrash)
      lastTrash = trash
      // The render took every write so far: one after it marks the index
      // again, and is the next save's.
      dirty = false
      const how =
        (step ? "a rename's catch-up landing: " : '') +
        (out.full === null
          ? `${out.read} blocks and ${out.lists} child lists named, ${out.rendered} ${out.rendered === 1 ? 'file' : 'files'} rendered, ${out.rows} rows read`
          : `everything rendered: ${out.full}`)
      const texts = new Map<string, SavedText | null>()
      // The texts' length stands in for their bytes: a save that flies has
      // them made on the save thread (EA15b part 2d), a month's from its parts (E107).
      let bytes = 0
      for (const [path, text] of out.files) {
        texts.set(path, typeof text === 'string' ? new EncodedText(text) : text)
        bytes += text?.length ?? 0
      }
      const whole = out.whole
      // The files this save rendered a text for: one a reload found outside may be the writer's again (`foundOutside`).
      const rendered = new Set([...out.files].filter(([, text]) => text !== null).map(([path]) => path))
      // How long the main process held for it before the pool took it; null while it lands at once.
      const timing = { start, held: null as number | null }
      /** Its bytes went through the pool: turns passed between the folder as its caller read it and its landing. */
      let flew = false
      const next = new SaveFlight(texts, staging, `s${++flights}`, {
        changes: blobs => changesFrom(texts, whole, path => blobs.get(path)!),
        writes: () => role.writing,
        land: landing => {
          // A file it would write, changed outside Aleph while it flew (LR1): nothing of it lands.
          if (flew && metOutside(landing)) return
          landSave(landing, { trash, unwritten, by, how, timing, labels: out.labels, rendered })
        },
        failed: () => {
          if (flight === next) flight = null
          // Its edits are the next save's, which a write or a quit asks for.
          dirty = true
          writer.reset('a write failed')
          afterFlight()
        },
        ...(startSaveBytes === undefined ? {} : onThread(() => (saveBytes ??= startSaveBytes()))),
      })
      flight = next
      if (wait || bytes < poolBytes) {
        next.finish()
        return
      }
      flew = true
      next.fly()
      timing.held = performance.now() - start
    }

    /**
     * A save that flew through the thread pool, about to land, whoever lands
     * it (the pool, or `settle`): whether a file it would write changed
     * outside Aleph while it flew (LR1). Its caller read the folder before
     * the render, and the flight lands some turns later, so the landing asks
     * again, about those files alone, as a large save's does (`saveAway`).
     * With one changed, nothing of the flight lands: what it staged is
     * removed, and its edits are the next save's, whole, as after a write
     * that failed. Whoever asked for the landing reads the folder next and
     * takes the merge (a reload, a quit); the save armed here takes it
     * otherwise, through the reload in place that goes before it. A file the
     * flight doesn't write is the watch's to load, after the landing. A save
     * that lands at once asks nothing: no turn passed since its caller's read.
     */
    const metOutside = (landing: Landing): boolean => {
      if (!role.writing) return false
      const met = outsideAmong([...landing.changes.keys()])
      if (met === 0) return false
      console.log(`[org] a save found ${met} ${met === 1 ? 'file' : 'files'} changed outside Aleph as it landed; nothing of it is written, and the reload goes first`)
      flight = null
      if (landing.staged !== null) unstage(landing.staged)
      dirty = true
      writer.reset('a save met a file changed outside Aleph')
      saveOwed = true
      afterFlight()
      return true
    }

    /**
     * A save's landing, in one tick (`SaveFlight`): the files written and
     * recorded, held back for the computer that writes them, or found as
     * they are.
     */
    const landSave = (
      { changes, blobs, staged }: Landing,
      at: {
        trash: RenderedTrash
        unwritten: Unwritten
        by: HistoryWriter
        how: string
        timing: { start: number; held: number | null }
        labels: LabelsWritten
        /** The files the save rendered a text for, whether or not the folder needed it written. */
        rendered: ReadonlySet<string>
        /** A large save's, from the jobs process: History takes its files from Aleph's copies. */
        away?: boolean
      },
    ) => {
      flight = null
      const landing = performance.now()
      // A file a reload found outside whose render is the text found needs
      // no write, and its copy, the file as found, is the writer's render
      // again: the next save starts from it (EA15b part 4, E50). One the
      // save writes has its copy placed and marked below, as any.
      if (foundOutside.size > 0 && role.writing) {
        const alike = [...at.rendered].filter(path => foundOutside.has(path) && !changes.has(path))
        if (alike.length > 0) last.markRendered(alike)
        for (const path of at.rendered) foundOutside.delete(path)
      }
      // A write from the window since the render: the index keeps its mark,
      // and a version cut waits for that write's save.
      const clean = !dirty
      const { trash, unwritten, by, how, timing, labels } = at
      const took = () => {
        const now = performance.now()
        const main = timing.held === null ? now - timing.start : timing.held + now - landing
        return `in ${Math.round(now - timing.start)} ms, ${Math.round(main)} ms of it on the main process`
      }
      try {
        if (!role.writing) {
          // Another computer writes the files (EA13b): those this one's render
          // reads otherwise are held back for when it takes the role, and its
          // log takes the edit, which the writer writes into them.
          recordAhead(db, changes.keys(), unwritten, clean)
          // Their copies are what the folder holds, and no render of the index (EA15b).
          last.unmark(changes.keys())
          if (clean) cutAtSave = false
          semantic?.saved()
          document?.saved()
          console.log(`[org] ${changes.size} ${changes.size === 1 ? 'file' : 'files'} held back for the computer that writes them ${took()} (${how})`)
          return
        }
        if (changes.size === 0) {
          // The texts the files hold already: nothing is written, and no
          // version, snapshot or semantic pass follows (E5,
          // docs/efficiency-audit.md). The index is recorded as matching the
          // files, and the trash file follows the index. The note of a
          // rename's catch-up follows it too, before and after (EA15b part 2d).
          syncLabelsNote()
          trashFile.write(trash)
          recordOrgFiles(db, new Map(), [], unwritten, indexLoad, Date.now(), clean)
          writer.landed(labels)
          syncLabelsNote()
          document?.rendered()
          role.wrote(new Map(), trashRecord(db)?.sha256 ?? null)
          captures.written()
          const waits = versionWaits()
          if (history !== null && by !== 'phone' && !waits && ((cutAtSave && clean) || history.pendingFor() >= HISTORY_MAX_WAIT_MS)) history.commitPending()
          if (clean && !waits) cutAtSave = false
          console.log(`[org] nothing to write ${took()} (${how})`)
          return
        }
        commit(changes, blobs, staged!, trash, unwritten, by, clean, labels, at.away === true)
        console.log(`[org] saved ${changes.size} ${changes.size === 1 ? 'file' : 'files'} ${took()} (${how})`)
      } finally {
        afterFlight()
      }
    }

    /** A save on its way lands now, holding the process (`flight`). */
    const settle = () => {
      flight?.finish()
    }

    /** The debounced save that came due while one flew follows it now; with none, a rename's catch-up takes its next step. */
    const afterFlight = () => {
      if (stopped) return
      // A large write that waited for the landing starts; the save owed follows its end.
      line.resume()
      if (!saveOwed) return armCatchUp()
      saveOwed = false
      if (timer === null) armSave(0)
    }

    /**
     * A rename's catch-up (EA15b part 2c, docs/plans/ea15-the-budgets.md):
     * once the writes pause, the files its holders' headings are in, a few
     * at a time (`OrgWriter.stepLabels`). A step renders and writes nothing
     * (part 2e): what the steps rendered lands in one save about once a
     * second, at eight files ahead, or at their end, and a large month at its end or past 64 Mi characters of pages (`landDue`, `landSteps`).
     * A write in between goes first, its save taking what they rendered too,
     * and the catch-up follows that save's landing.
     */
    const armCatchUp = (ms = CATCH_UP_GAP_MS) => {
      if (catchTimer !== null || stopped || !db.open || !role.writing) return
      if (!writer.labelsDue() && !writer.ahead()) return caughtUp(false)
      catchTimer = setTimeout(() => auditScope('labels-catch-up', () => {
        catchTimer = null
        if (stopped || !db.open || current?.ctx.db !== db || !role.writing) return
        // A read of changed files in the jobs process (EA15b part 4), or a reload in turns (part 4b): the next step follows its landing (`afterReading`).
        if (dirty || timer !== null || flight !== null || saveOwed || taking || writing || reloading()) return
        try {
          const at = performance.now()
          // A save that waited for the folder goes before any more steps.
          if (landWaited > 0) return landSteps(at)
          const step = writer.stepLabels()
          // No holder is left to render: what the steps rendered lands.
          if (step === null) return writer.ahead() ? landSteps(at) : caughtUp(false)
          // A large month's steps are done: it lands before another month starts (E107).
          if (step === 'landing') return landSteps(at)
          logStep(step, at)
          if (step === 'rendered' && landDue(at)) return landSteps(performance.now())
          // A step writes nothing: the next follows.
          armCatchUp()
        } catch (err) {
          console.error('[org] a step of the catch-up after a rename failed:', err)
        }
      }), ms)
    }

    /**
     * The catch-up's steps now, holding the process, landed as the timer's
     * are (`landDue`), each landing done before the next step: `steps` of
     * them at most, until `deadline` or the end. At a close, what they
     * rendered lands before it returns. What waits for the catch-up follows
     * if it ended; at a close, only History.
     */
    const catchUpNow = (deadline: number, steps = Infinity, closing = false): boolean => {
      if (stopped || !db.open || !role.writing) return false
      if (catchTimer !== null) clearTimeout(catchTimer)
      catchTimer = null
      settle()
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      // A file changed outside Aleph goes first (LR1, F10): at a close the
      // next launch loads it and writes the rest; otherwise it loads now.
      if (closing) {
        if (outside().size > 0) return false
      } else {
        const found = reloadFromFile(false)
        if (found !== 'unchanged' && found !== 'reloaded') return false
      }
      if (dirty || writer.changed()) save()
      const land = (at: number) => {
        save('aleph', true, true, at)
        // Its landing armed the next step: this loop takes it.
        if (catchTimer !== null) clearTimeout(catchTimer)
        catchTimer = null
      }
      // At a close the catch-up goes on past its hold until one step has
      // rendered: a step that only read renders nothing (EA15b part 2d).
      let rendered = false
      for (let n = 0; n < steps; n++) {
        if (n > 0 && performance.now() >= deadline && (rendered || !closing)) break
        const at = performance.now()
        const step = writer.stepLabels()
        if (step === null) {
          if (writer.ahead()) land(at)
          break
        }
        if (step === 'landing') {
          land(at)
          continue
        }
        logStep(step, at)
        if (step !== 'rendered') continue
        rendered = true
        if (landDue(at)) land(performance.now())
      }
      // At a close, what the steps rendered lands before the process goes on.
      if (closing && writer.ahead()) land(performance.now())
      caughtUp(closing)
      return true
    }

    /**
     * Whether what the catch-up's steps rendered lands now (EA15b part 2e,
     * decision 9; E107): `OrgWriter.landDue`, counted from the first step
     * that rendered since the last save's render, `at` being the start of
     * the one that just did.
     */
    const landDue = (at: number): boolean => {
      aheadSince ??= at
      return writer.landDue(performance.now() - aheadSince)
    }

    /**
     * What the catch-up's steps rendered, landed in one save (EA15b part
     * 2e, F10): a file changed outside Aleph loads first, as before any
     * other save (LR1), and its reload's save takes what the steps rendered.
     */
    const landSteps = (at: number) => {
      const found = reloadFromFile(landWaited >= WATCH_WAITS)
      // A write still in progress outside: the save waits for it, and no step runs before it.
      if (found === 'wait') {
        landWaited++
        return armCatchUp(WATCH_SETTLE_MS)
      }
      landWaited = 0
      // A load that failed left the index as it was: the watch's next reload goes on.
      if (found === 'failed') return
      // The reload's own save took what they rendered; the next step follows.
      if (found === 'reloaded') return armCatchUp()
      if (writer.ahead()) save('aleph', false, true, at)
      else armCatchUp()
    }

    /** A step of the catch-up, as the log says it: none writes anything. */
    const logStep = (step: LabelStep, at: number) => {
      const ms = Math.round(performance.now() - at)
      const { rows, path, bytes, chars: drawn } = writer.stepRead
      if (step === 'rendered') {
        const { files, chars } = writer.aheadOf
        // The characters the step rendered: its holders' pages in a Library month (E107).
        console.log(
          `[org] a step of a rename's catch-up rendered ${rows} of its holders in ${ms} ms (${files} ${files === 1 ? 'file' : 'files'} ahead, ` +
            `${(chars / 1_048_576).toFixed(1)} M characters; ${(drawn / 1_048_576).toFixed(1)} M characters rendered)`,
        )
      } else if (step === 'gathered') console.log(`[org] a step of a rename's catch-up read ${rows} of its holders in ${ms} ms`)
      else console.log(`[org] a step of a rename's catch-up read ${path}${step === 'primed' ? ' (cut)' : ''} (${(bytes / 1_048_576).toFixed(1)} MB) in ${ms} ms`)
    }

    /**
     * Once every renamed node's holders are written (none deferred by a
     * typing either): History's version owed, over every file the index
     * records; the idle check, and the rebuild behind the window, that
     * waited for it.
     */
    const caughtUp = (closing: boolean) => {
      if (writer.labelsBehind()) return
      if (historyOwed) {
        historyOwed = false
        // What the saves wrote meanwhile is in the records: one version takes it all.
        history?.dropPending()
        history?.catchUp(recordedBlobs(db), path => last.fileOf(path))
        if (!dirty) cutAtSave = false
      } else if (cutAtSave && !dirty && timer === null && flight === null) {
        cutAtSave = false
        history?.commitPending()
      }
      if (closing) return
      if (checkOwed) {
        checkOwed = false
        scheduleIdleCheck()
      }
      if (rebuildOwed) {
        rebuildOwed = false
        rebuildBehind()
      }
    }

    /**
     * The idle check (EA12a): the files the saves wrote since it last ran,
     * each rendered alone from the index (`renderFiles`), whole and without
     * the writer's model, compared with what each was given; and the trash
     * file rendered afresh. A file apart, or files a render alone can't
     * scope, take the full render, which writes what it finds.
     */
    const checkSaved = () => {
      const paths = [...savedSince]
      savedSince = new Set()
      const alone = paths.length === 0 ? new Map<string, string | null>() : renderFiles(db, paths)
      if (alone === null) return checkFull()
      lastTrash = trashFile.check(new FilesCarry(db, alone))
      if (paths.length === 0) return
      const records = readOrgFileRecords(db)
      const apart = paths.filter(path => {
        const text = alone.get(path) ?? null
        const record = records.get(path)
        return text === null ? record !== undefined : record?.blob !== blobId(text)
      })
      if (apart.length > 0) checkFull()
    }

    /** A full render, compared with what each file was last given; the trash file's too. */
    const checkFull = () => {
      const full = renderFolder(db)
      const trash = trashFile.check(full.written)
      lastTrash = trash
      const records = readOrgFileRecords(db)
      const changes = new Map<string, string | null>()
      for (const [path, text] of full.files) if (records.get(path)?.blob !== blobId(text)) changes.set(path, text)
      for (const path of records.keys()) if (!full.files.has(path)) changes.set(path, null)
      if (changes.size === 0) return
      for (const [path, text] of changes) divergence(path, last.read(path) ?? '', text ?? '')
      commitNow(changes, trash, { all: unwrittenBeside(db, leftOut(db, full.written), trash) })
      // Written whole just now: nothing is left to check.
      savedSince = new Set()
    }

    /**
     * The files changed outside Aleph since it last wrote them, read: a text
     * for each one changed or new, null for each gone. A file only touched
     * is recorded again, and read no more. `blobs` and `found` take each
     * changed text's blob id and bytes, hashed once as they were read (E49).
     */
    const outside = (listing = listOrgFiles(folder), blobs?: Map<string, string>, found?: Map<string, Uint8Array>): Map<string, string | null> =>
      changedFiles(folder, readOrgFileRecords(db), namedByLayout, listing, (path, r) => recordFound(db, new Map([[path, r]]), []), blobs, found)

    /**
     * How many of `paths` changed outside Aleph since it last wrote them:
     * those files alone, each read only where its size or time moved, as
     * `outside` reads the folder. What a large save's landing asks of the
     * files it would write (EA15b part 3).
     */
    const outsideAmong = (paths: readonly string[]): number => {
      if (paths.length === 0) return 0
      const all = readOrgFileRecords(db)
      const records = new Map<string, OrgFileRecord>()
      for (const path of paths) {
        const record = all.get(path)
        if (record !== undefined) records.set(path, record)
      }
      return changedFiles(folder, records, namedByLayout, stampsOf(folder, paths), (path, r) => recordFound(db, new Map([[path, r]]), [])).size
    }

    /**
     * The files of `changed` a writer named (EA13b, §6), and the trash file,
     * recorded as written: the base an edit made outside Aleph is read
     * against. Their content arrives by that writer's log. The paths taken.
     */
    const takeNamed = (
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
        recordFound(db, found, gone)
        keepFound(taken)
      }
      const trash = readTrashFile(folder)
      if (trash.kind === 'text' && !trashFileStands(trashRecord(db), trash) && namedTrash(trash.sha256)) recordFile(db, TRASH_FILE, trash.sha256, Date.now())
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
    const foundHere = (listing?: ReturnType<typeof listOrgFiles>): Map<string, Found | null> => {
      const blobs = new Map<string, string>()
      const bytes = new Map<string, Uint8Array>()
      const out = new Map<string, Found | null>()
      for (const [path, text] of outside(listing, blobs, bytes)) {
        out.set(path, text === null ? null : inHand(text, stamped(folder, path, blobs.get(path)!), bytes.get(path) ?? null))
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
    const foundAway = (files: readonly FoundFile[]): Map<string, Found | null> => {
      const out = new Map<string, Found | null>()
      const records = readOrgFileRecords(db)
      let moved = false
      for (const file of files) {
        if (file.state === 'same') {
          recordFound(db, new Map([[file.path, file.record]]), [])
          continue
        }
        const now = stampsOf(folder, [file.path]).get(file.path)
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
              bytes = readFileSync(join(folder, path))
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
      if (moved) watchSoon(0)
      return out
    }

    /**
     * Aleph's copies take the files as found: a text in hand written, a
     * copy the jobs process staged renamed into place, one gone removed.
     */
    const keepFound = (files: ReadonlyMap<string, Found | null>) => {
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
      if (texts.size > 0) last.write(texts, bytes)
      if (staged.size > 0) last.placeFound(staged)
    }

    /** The texts of the files found, each read where it isn't in hand: for a merge or a rebuild that takes them whole. */
    const textsOf = (files: ReadonlyMap<string, Found | null>): Map<string, string | null> =>
      new Map([...files].map(([path, file]) => [path, file === null ? null : file.text()]))

    const scheduleIdleCheck = () => {
      if (idleTimer !== null) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => auditScope('idle-check', () => {
        idleTimer = null
        if (!db.open) return
        // A save on its way, or an outside edit the watcher will reload:
        // the check waits for the next quiet stretch. Another computer
        // writing the files checks them (EA13b). Changed files being read
        // in the jobs process, or a reload in turns: the check follows their
        // landing (EA15b part 4, part 4b).
        if (dirty || stopped || timer !== null || flight !== null || saveOwed || taking || writing || reloading() || !role.writing) return
        // A rename being typed, or its holders not all written: the files
        // keep the name from before it, which a render would find apart
        // (EA15b part 2). The check runs once the catch-up is done.
        if (labelsDeferred(db) || writer.labelsBehind()) {
          checkOwed = true
          return
        }
        if (outside().size > 0) return
        // The render runs in the jobs process (part 8d): its cost is the
        // files' size, and a clean check costs this process nothing.
        if (jobs !== undefined) return startCheckJob()
        try {
          checkSaved()
        } catch (err) {
          console.error('[org] the idle check failed:', err)
        }
        // A quiet stretch: what the saves wrote becomes a version.
        history?.commitPending()
      }), IDLE_CHECK_MS)
    }

    /** The idle check's render, in the jobs process; what differs is rendered whole and committed here, as ever. */
    const startCheckJob = (): void => {
      if (jobs === undefined || checkRun !== null) return
      const gen = saveGen
      const run = jobs.run({ kind: 'check', dir, paths: [...savedSince] })
      checkRun = run
      void run.done.then(result => {
        if (checkRun !== run) return
        checkRun = null
        if (stopped || !db.open || current?.ctx.db !== db) return
        auditScope('idle-check', () => {
          // A rename's holders behind since it started: it runs again once they're written (EA15b part 2c).
          if (writer.labelsBehind()) {
            checkOwed = true
            return
          }
          // A write landed while the job read: the next quiet stretch checks again.
          if (gen !== saveGen || dirty || timer !== null || flight !== null || saveOwed || taking || writing || reloading() || !role.writing) return scheduleIdleCheck()
          if (!result.ok) {
            if (result.error !== 'stopped') console.error('[org] the idle check failed in the jobs process:', result.error)
            return
          }
          if (result.check?.clean === true) {
            savedSince = new Set()
          } else {
            // The folder was read before the job started, and the full
            // render writes every file its record calls apart: a file
            // changed outside Aleph while the job read is never written
            // over (LR1). The watch loads it, and its reload's landing asks
            // for the check again, which still holds the files to render.
            if (outside().size > 0) return
            console.error(`[org] the idle check found the index and the files apart (${result.check?.reason ?? 'no reason given'}); everything is rendered`)
            try {
              checkFull()
            } catch (err) {
              console.error('[org] the idle check failed:', err)
            }
          }
          // A quiet stretch: what the saves wrote becomes a version.
          history?.commitPending()
        })
      })
    }

    /**
     * Files changed outside Aleph: reload the index from them, in place,
     * with no question and no window reload (LR1, docs/plans/live-reload.md).
     * Nothing pending: the files load as they are. Aleph holding an edit it
     * hasn't saved: the two merge by heading (`mergeOrg`), base what Aleph
     * last wrote (`LastWritten`), ours a full render, theirs the files, each
     * joined into one text, and the merge loads; a heading changed on both
     * sides keeps Aleph's text, the files' beside it as a copy. The history
     * keeps the files' version, then the one Aleph writes back.
     *
     * The index takes them by heading (EA11,
     * docs/plans/ea11-a-reload-that-takes-what-changed.md): what differs
     * between what Aleph last wrote and the files is written through the
     * session's triggers, so the windows hear a change set naming what
     * changed, and the save after it writes back what the load's passes
     * changed. Files it can't take so build the index again.
     *
     * `final` loads a file that doesn't end its last line, which otherwise
     * waits for the next quiet stretch as a write still in progress.
     *
     * The save after it starts each changed file from the text Aleph's last
     * save wrote (`OrgWriter.prime`, EA15b part 4, E50), taken before the
     * copy moves to the file as found: it renders the headings the reload
     * wrote. It is landed on return unless `wait` is false, the watch's,
     * whose bytes may go through the thread pool as a debounced save's do.
     *
     * `away` is what the jobs process read of the files the watch found
     * changed (`readAway`, EA15b part 4): the reload takes its parts, and
     * reads a text of those files only where it needs one whole (a file
     * asked for, a merge with an unsaved edit that reaches it). `'wait'` is
     * its answer too when such a file is another by then. Without `away`
     * the files are read here, and a read still running there stops: the
     * caller holds the process.
     *
     * On the watch's path, and the debounced save's (part 4b, E59), a reload
     * goes in turns once a try asks for more files, reads texts past a
     * million characters, or writes `LONG_ROWS` headings or more (part 4b,
     * step 7): the answer is then a promise, of null when a quit, a switch
     * or a rebuild took it over. The write line is held from the first turn
     * to the landing (`WriteLine.reserve`, `slicing`), each try a task of
     * its own, and the window shows the line from the first turn. A try of
     * `LONG_ROWS` headings or more is a large write on the line, of kind
     * `outside`, in slices as a large write of your own (part 4, step 7),
     * and lands in the tick of its commit; a shorter one is written in its
     * try's task. A try asks for the files it needs before its first write;
     * one that finds a need only its writes reveal (a field renamed) rolls
     * back, every window reads everything, and the next try follows in the
     * next task. What waited (a save, a catch-up) follows the reload's end
     * (`afterReading`). A caller that holds the process runs it in one go.
     */
    const reloadFiles = (
      final: boolean,
      listing: ReturnType<typeof listOrgFiles> | undefined,
      wait: boolean,
      away?: { files: readonly FoundFile[]; ms: number },
    ): ReloadResult | Promise<ReloadResult | null> => {
      if (stopped || !db.open) return 'unchanged'
      if (away === undefined) stopReading()
      // A save still landing lands first: the files and their record hold it.
      settle()
      /** What Aleph last wrote to each changed file, as the reload read it: the writer starts from the ones its saves rendered. */
      const baseRead = new Map<string, string>()
      // Each changed file's blob id and bytes come from its one read: its
      // record, its copy, the role's file and History take them (EA15b part 4, E49).
      const changed = away === undefined ? foundHere(listing) : foundAway(away.files)
      if (changed.size === 0) return 'unchanged'
      // The devices' files first: a writer that another computer's file
      // says has lost the role finds out before it reads a file (EA13b, §6).
      role.tick()
      // Another computer writes the files: what it named is recorded as
      // written, and an edit made outside Aleph left to it.
      if (!role.writing) {
        takeNamed(changed, (path, blob) => role.named(path, blob), hash => role.namedTrash(hash))
        return 'unchanged'
      }
      // A file the last writer named that arrived after this computer took
      // the role is its write, and so is one named by a computer that wrote
      // the files alongside this one, cut off from it: recorded, and written
      // again from the index, which takes its edits by its log.
      const writers = [...(predecessor === null ? [] : [predecessor]), ...role.alongside()]
      if (writers.length > 0) {
        const late = takeNamed(changed, (path, blob) => writers.some(t => namedIn(t, path, blob)), hash => writers.some(t => t.trash === hash))
        if (late.length > 0) {
          for (const path of late) changed.delete(path)
          writer.touch(late)
          requestOrgSync()
          if (changed.size === 0) return 'unchanged'
        }
      }
      // Gone, or between a sync service's delete and its write.
      if (changed.has('home.org') && changed.get('home.org') === null) return 'missing'
      if (!final && [...changed.values()].some(file => file !== null && !file.ended)) return 'wait'
      const start = performance.now()
      const pending = dirty || timer !== null
      // The files the unsaved edit reaches: a read of others takes Aleph's
      // copies as the text the index holds, with no render and no merge
      // (EA15b part 4, E52). Null, a render of the whole folder is owed.
      const reach = pending ? writer.reaching() : null
      const mine = (paths: ReadonlySet<string>) => pending && (reach === null || [...paths].some(path => reach.has(path)))
      /** What the last read cut down to the headings that differ, and whether one merged an unsaved edit. */
      const inPart = { files: 0, headings: 0, kept: 0, ms: 0 }
      let merged = false
      // A rename's holders not all written: the files keep its old name there (EA15b part 2c).
      const holdersBehind = writer.labelsBehind()
      const records = readOrgFileRecords(db)
      // What Aleph holds unsaved, the merge's `ours`: each file the reload
      // reads, rendered alone from the index (EA12b), which the reload rolls
      // back to before each read; the save after it still hears the writes.
      // Whether the files carry a block, for the trash file's places.
      const carries = new FilesCarry(db, new Map())
      const ours = (paths: ReadonlySet<string>): Map<string, string> => {
        const alone = renderFiles(db, paths) ?? new Map([...renderFolder(db).files].filter(([path]) => paths.has(path)))
        return new Map([...alone].filter((e): e is [string, string] => e[1] !== null))
      }
      const trash = trashForReload(pending ? carries : null, () => carries)
      if (history !== null) {
        // The files as found, for their version: a text for each. One whose
        // blob the jobs process stored in the repository comes with its blob alone (EA15b part 4).
        const texts = new Map<string, string | null>()
        const blobs = new Map<string, string>()
        const stored = new Set<string>()
        try {
          for (const [path, file] of changed) {
            if (file !== null) blobs.set(path, file.record.blob)
            if (file?.stored === true) stored.add(path)
            texts.set(path, file === null ? null : file.stored ? '' : file.text())
          }
        } catch (err) {
          if (err instanceof Stale) return 'wait'
          throw err
        }
        // Aleph's last save first, then the files as found. With a rename's
        // holders behind, Aleph's saves join the version after the catch-up,
        // which takes every file (EA15b part 2c).
        if (holdersBehind || historyOwed) {
          history.dropPending()
          historyOwed = true
        } else history.commitPending()
        history.record(texts, 'outside', blobs, stored)
      }

      // By heading, in place, reading the changed files and what they ask
      // for (EA12a): what Aleph last wrote to each, and the files as found,
      // each changed one cut down to the headings that differ (EA15b part
      // 4), or whole and merged by heading with an unsaved edit that
      // reaches one of the files read.
      /** False once a reload in slices was given up: its next try reads nothing. */
      let live = () => true
      const reload: FilesReload = {
        changed,
        all: new Set([...records.keys(), ...changed.keys()]),
        texts: (paths, whole, keep, open) => {
          if (!live()) throw new Abandoned()
          merged = mine(paths)
          // The parts the jobs process cut stand for both texts of their
          // files, which stay unread. One the read asks for whole is
          // read, and so is every one when an unsaved edit reaches the
          // files read. One a try asks headings of is read too, and cut
          // again here with those headings kept (EA15b part 4c, decision
          // 6): the jobs process cut it without them, and is not asked again.
          const made = new Map<string, PartRead>()
          if (!merged) {
            for (const path of paths) {
              const part = changed.get(path)?.part ?? null
              if (part !== null && !whole.has(path) && !keep.has(path)) made.set(path, part)
            }
          }
          const base = last.readAll([...paths].filter(path => records.has(path) && !made.has(path)))
          for (const [path, text] of base) if (changed.has(path)) baseRead.set(path, text)
          const theirs = withChanges(base, textsOf(new Map([...changed].filter(([path]) => paths.has(path) && !made.has(path)))))
          if (!merged) {
            const at = performance.now()
            const part = textsInPart(base, theirs, whole, made, keep, open)
            inPart.files = part.parts.size
            inPart.headings = part.headings
            inPart.kept = part.kept
            inPart.ms = performance.now() - at
            return { before: joinFolder(part.before).text, after: joinFolder(part.after).text, conflicts: 0, parts: part.parts, ajar: part.ajar, windowed: part.windowed }
          }
          const held = joinFolder(ours(paths)).text
          const both = mergeOrg(joinFolder(base).text, held, joinFolder(theirs).text, {
            newId: () => newBlockId(),
            conflictNote: conflictNote(new Date()),
          })
          return { before: held, after: both.text, conflicts: both.conflicts.length }
        },
        trash: { before: pending ? renderTrash(db, carries).text : heldTrash(() => carries), after: trash },
      }

      /**
       * The index took the files: their records, Aleph's copies, the role's
       * file, the save that writes back what the passes changed, and the
       * toast. `sliced`: the reload ran in turns or in slices (part 4b,
       * step 7), so the files were read a
       * while ago, and one that changed again since is never written over
       * (LR1): no save lands with the reload, and the debounced one follows,
       * which reads the folder first and merges such a file with what the
       * index holds. It follows the document's translator too, which has
       * the reload's headings to read (EA15b part 4b, E58).
       */
      const landReload = (byHeading: Extract<FilesReloaded, { ok: true }>, sliced: boolean): 'reloaded' => {
        // The files hold theirs: the save compares with them, and writes the
        // merge and what the passes changed, or nothing.
        if (timer !== null) clearTimeout(timer)
        timer = null
        const found = new Map<string, OrgFileRecord>()
        for (const [path, file] of changed) if (file !== null) found.set(path, file.record)
        recordFound(db, found, [...changed].filter(([, file]) => file === null).map(([path]) => path))
        // The trash file the reload took in is the one this Mac knows now, so
        // the next save writes the index's trash over it. Left on Aleph's last
        // write, the record called every later write another writer's and
        // refused it until the next open (2026-11-22, a trash by `pnpm backlog`).
        if (trashTaken !== null && trashRecord(db)?.sha256 !== trashTaken) recordFile(db, TRASH_FILE, trashTaken, Date.now())
        trashTaken = null
        // The writer holds each from the text its last save wrote, before the copy moves (EA15b part 4, E50):
        // read here where the reload did not, since the jobs process's part held it (decision 17).
        const kept = [...changed].filter(([, file]) => file !== null).map(([path]) => path)
        writer.prime(kept, path => (last.isRendered(path) ? (baseRead.get(path) ?? last.read(path)) : null))
        for (const path of kept) foundOutside.add(path)
        keepFound(changed)
        // Named as taken in, for the computers that don't write the files to record (EA13b).
        role.wrote(new Map([...changed].map(([path, file]) => [path, file === null ? null : file.record.blob])))
        // The idle check renders them as the index now holds them.
        for (const path of changed.keys()) savedSince.add(path)
        trashHeld.settle()
        const again = sliced && movedSince(changed)
        if (again || (sliced && !verifyingReloads)) {
          // After a reload in slices the debounced save writes back what the
          // passes changed (EA15b part 4b, E58). It waits for the document's
          // translator, which has every heading of the reload to read
          // (`DOCUMENT_BACKLOG`), and it reads the folder first, so a file
          // that changed again is merged (LR1). A save that came due while
          // the slices ran is this one, which takes every write so far.
          saveOwed = false
          markDirty()
          armSave(0)
        } else {
          save('aleph', wait || verifyingReloads)
        }
        if (!versionWaits()) history?.commitPending()
        // The phone's snapshot and the semantic index follow the files, as
        // they follow a save (M2, EA9).
        snapshots.saved()
        semantic?.saved()
        scheduleIdleCheck()
        if (verifyingReloads && !again && !writer.labelsBehind()) verifyReload()
        if (inPart.files > 0) {
          console.log(
            `[org] read ${inPart.files} changed ${inPart.files === 1 ? 'file' : 'files'} in part in ${Math.round(inPart.ms)} ms: ${inPart.kept} of ${inPart.headings} headings`,
          )
        }
        console.log(
          `[org] reloaded ${changed.size} ${changed.size === 1 ? 'file' : 'files'} by heading in ${Math.round(performance.now() - start)} ms` +
            ` (${byHeading.read} of ${records.size} files read, ${byHeading.whole} whole, in ${byHeading.tries} ${byHeading.tries === 1 ? 'try' : 'tries'}, ${byHeading.headings} headings and ${byHeading.lists} lists written, ${byHeading.outside} headings changed outside` +
            `${merged ? `, merged with an unsaved edit, ${byHeading.conflicts} conflicts` : ''}` +
            `${away === undefined ? '' : `, read in the jobs process in ${Math.round(away.ms)} ms`}` +
            `${sliced ? ', in slices' : ''})`,
        )
        onReload({
          changed: byHeading.changed,
          headings: byHeading.outside,
          conflicts: byHeading.conflicts,
          places: reloadPlaces(db, byHeading.places),
          at: Date.now(),
          versioned: history !== null,
        })
        // The windows hear what the writes changed, as for any write.
        notifyGraphChanged()
        return 'reloaded'
      }

      /** The files refused by heading: the index is built again from every file. */
      const rebuild = (reason: string): ReloadResult => {
        let conflicts = 0
        console.error(`[org] the reload by heading refused the files (${reason}); the index is built again`)
        // Built again from every file: what Aleph last wrote and the files as
        // found, whole, and the merge with an unsaved edit, whole.
        const base = last.readAll(records.keys())
        let whole: Map<string, string | null>
        try {
          whole = textsOf(changed)
        } catch (err) {
          if (err instanceof Stale) return 'wait'
          throw err
        }
        const theirs = withChanges(base, whole)
        const baseText = joinFolder(base).text
        let content = joinFolder(theirs).text
        // A rename's holders still behind take the index's name through the
        // merge, as an unsaved edit does: the files keep the old one (EA15b part 2c).
        if (pending || holdersBehind) {
          const merged = mergeOrg(baseText, joinFolder(renderFolder(db).files).text, content, { newId: () => newBlockId(), conflictNote: conflictNote(new Date()) })
          content = merged.text
          conflicts = merged.conflicts.length
        }
        const sections = changedSections(scanSections(baseText), scanSections(joinFolder(theirs).text))

        // The index is built again from the files, beside the old one, which
        // must be closed first; files that won't load leave it as it was.
        releaseIndex()
        const opened = openWorkspaceIndex(dir, folder, { load, loadVersion: LOAD_STAMP, zone, rebuild: true, trash, ...(pending ? { content } : {}) })
        if (!opened.ok) {
          console.error('[org] the files changed outside Aleph and would not load; the index stays as it was:', opened.error)
          try {
            takeIndex(openDatabase(dir))
          } catch (err) {
            console.error('[org] the index failed to reopen; nothing more is written this session:', err)
            stopped = true
            return 'failed'
          }
          startWatching()
          armMidnight()
          // The edit Aleph held is still in the index; a save waits for the
          // next change to the files, and quit merges it then.
          return 'failed'
        }
        takeIndex(opened.db)
        applyLibraryView(opened.db, settingsFromIndex(opened.db).library, Date.now())
        // What the load wrote back, as the files now hold it, named for the others (EA13b).
        const rebuilt = readOrgFileRecords(db)
        role.wrote(new Map([...changed.keys()].map(path => [path, rebuilt.get(path)?.blob ?? null])), trashRecord(db)?.sha256 ?? null)
        // Built by this build's load: nothing is left to rebuild behind.
        indexLoad = LOAD_STAMP
        dirty = false
        cutAtSave = false
        // What the load wrote back: the merge, the ids it gave new headings.
        history?.catchUp(recordedBlobs(db), path => last.fileOf(path))
        historyOwed = false
        semantic?.reopened()
        searchRuns?.reopened()
        snapshotBuilds.reopened()
        placesTexts.reopened()
        startWatching()
        armMidnight()
        scheduleIdleCheck()
        console.log(
          `[org] reloaded from the files in ${Math.round(performance.now() - start)} ms` +
            ` (${sections.blocks.size} headings changed outside${pending ? `, merged with an unsaved edit, ${conflicts} conflicts` : ''})`,
        )
        onReload({ changed: [...sections.blocks], headings: sections.blocks.size, conflicts, places: [], at: Date.now(), versioned: history !== null })
        // The index was built whole: its change set names everything.
        sendEverything()
        // The phone's snapshot follows the files, as it follows a save (M2).
        snapshots.saved()
        return 'reloaded'
      }

      const refused = (err: unknown) => (err instanceof Error ? (err.stack ?? err.message) : String(err))
      let byHeading: FilesReloaded
      try {
        byHeading = reloadByFiles(db, reload, { syncTagTemplate: loadBroadcast, ...(wait ? {} : { long: LONG_ROWS }) })
      } catch (err) {
        // A file the jobs process read is another by now: no try wrote anything, and the next read takes it.
        if (err instanceof Stale) return 'wait'
        return rebuild(refused(err))
      }
      if (byHeading.ok) return landReload(byHeading, false)
      if (byHeading.long === undefined) return rebuild(byHeading.reason)

      // In turns (EA15b part 4b, step 7): the line is held from here to the
      // landing, since a try's plan stands only while the index is as it
      // read it. A try of many headings is a large write on the line, of
      // kind `outside`, under the reservation's id: the window's line goes
      // from reading to its count in place.
      const on = db
      const held = line.reserve('outside')
      /** The try the line runs: its plan, and what its steps returned once they had. */
      let attempt: { plan: FilesPlan; result: Reloaded | null } | null = null
      let landed = false
      const sliced = {
        ended: (committed: boolean) => {
          const tried = attempt
          if (tried === null) return
          attempt = null
          // On again before anything else writes: a call that waited, a save, the next try.
          on.pragma('foreign_keys = ON')
          if (!committed || tried.result === null || !tried.result.ok) return
          landed = true
          const { plan } = tried
          landReload({ ...tried.result, conflicts: plan.conflicts, read: plan.read, whole: plan.whole, tries: plan.tries }, true)
        },
      }
      slicing = sliced
      live = () => slicing === sliced && !stopped && db === on && on.open
      /** Whether it was given up; otherwise it is over, and what follows is its caller's. */
      const over = (): boolean => {
        if (slicing !== sliced) return true
        slicing = null
        return stopped || db !== on || !on.open
      }
      return reloadByFilesLong(
        on,
        reload,
        { syncTagTemplate: loadBroadcast, long: LONG_ROWS },
        plan => {
          if (!live()) return Promise.reject(new Abandoned())
          const tried: { plan: FilesPlan; result: Reloaded | null } = { plan, result: null }
          const steps = (function* (): Generator<number, Reloaded, void> {
            tried.result = yield* plan.steps
            return tried.result
          })()
          attempt = tried
          // Off for the try's own transaction: a heading read anew is deleted and inserted (`reloadByHeading`).
          on.pragma('foreign_keys = OFF')
          return line.long(on, { kind: 'outside', total: plan.size, steps, id: held.id }, fn => fn())
        },
        // A turn: the task ends here. Given up meanwhile, the reload ends with it and reads nothing more.
        () =>
          held.pause().then(() => {
            if (!live()) throw new Abandoned()
          }),
      ).then(
        result => {
          held.release()
          if (over()) return null
          // In turns, the files were read a while ago: it lands as a reload in slices does, its plan long or short.
          const did = result.ok ? (landed ? 'reloaded' : landReload(result, true)) : rebuild(result.reason)
          // A save or a catch-up that waited follows, whatever the reload's end was.
          afterReading(false)
          return did
        },
        err => {
          held.release()
          if (over() || err instanceof Abandoned) return null
          const did = err instanceof Stale ? 'wait' : rebuild(refused(err))
          afterReading(false)
          return did
        },
      )
    }

    /** A reload that holds the process: a save that lands on return, a catch-up's landing, History opening. It runs in one go. */
    const reloadFromFile = (final: boolean, listing?: ReturnType<typeof listOrgFiles>): ReloadResult => {
      const result = reloadFiles(final, listing, true)
      if (result instanceof Promise) throw new Error('a reload that holds the process ran in slices')
      return result
    }

    /**
     * Whether a file of `files` is no longer as it was read: its size or
     * time moved, it went, or one found gone is back.
     */
    const movedSince = (files: ReadonlyMap<string, Found | null>): boolean => {
      const now = stampsOf(folder, [...files.keys()])
      for (const [path, file] of files) {
        const stamp = now.get(path)
        if (file === null ? stamp !== undefined : stamp === undefined || stamp.size !== file.record.size || stamp.mtimeMs !== file.record.mtimeMs) return true
      }
      return false
    }

    /**
     * The hash of the trash file the last reload took in from the folder, for
     * its landing to record (`landReload`): null when it loaded its own.
     */
    let trashTaken: string | null = null

    /**
     * The trash file a reload loads (EA4): the session's own when a save is
     * on its way (`ours`, what its full render wrote), joined to another
     * writer's file; otherwise the folder's, joined so.
     */
    const trashForReload = (ours: Carried | null, written: () => Carried = () => new FilesCarry(db, new Map())): string => {
      const found = readTrashFile(folder)
      const record = trashRecord(db)
      const own = () => renderTrash(db, ours ?? written())
      if (ours !== null && trashFileStands(record, found)) {
        trashTaken = null
        return own().text
      }
      // The folder's file, or this Mac's entries joined to it: the reload
      // takes it in, and its landing records it (`trashTaken`).
      trashTaken = found.kind === 'text' ? found.sha256 : null
      return trashToLoad(found, record, own)
    }

    /** Let go of the index: its timers, triggers, copies' writes and connection. */
    const releaseIndex = () => {
      try {
        settle()
      } catch (err) {
        console.error('[org] a save could not land before the index was let go:', err)
      }
      cancel()
      // The document takes what the old index's writes left it.
      document?.flush()
      writer.uninstall()
      changes.uninstall()
      trashHeld.uninstall()
      // Positions and widths still waiting reach their files.
      copies.close()
      db.close()
    }

    /**
     * Take `next` as the index: the session's triggers, keepers and copies on
     * it. `intoIndex`: built from files that may lack this computer's edits,
     * it takes them from the document (EA13b).
     */
    const takeIndex = (next: Database, intoIndex = false) => {
      db = next
      // A take mid-apply when the index was rebuilt: its record stays for
      // the next open; nothing of it reaches this fresh index (part 8c).
      taking = false
      // Built again: the first save renders the folder whole.
      writer = new OrgWriter(db, 'the index was built again', renderedBase)
      writer.install()
      changes = new ChangeSets(db, changesLog)
      changes.install()
      setChangeSource(keeping(changes))
      clearKept()
      copies = new WorkspaceCopies(db, folder, copiesRole, placesOf(db))
      copies.install()
      trashFile = new TrashFile(db, folder)
      trashHeld = new TrashHeldWatch(db)
      trashHeld.install()
      // The document reads the new index whole: it was built from the files.
      document?.reopened(db, intoIndex)
      if (current !== null) current.ctx = { ...current.ctx, db }
    }

    /**
     * Another version of the load built the index (EA11, §2): it serves, and
     * a worker builds a fresh one from the files as they read now. Once it is
     * done, `swapBehind` brings it up to the files and swaps it in.
     */
    let behind: RebuildBehind | null = null
    /** The swap of the index built behind the window, tried again after a large write (EA15b part 3). */
    let swapTimer: NodeJS.Timeout | null = null
    const rebuildBehind = () => {
      if (startRebuild === undefined || stopped) return
      // The files keep a renamed node's old name in its holders until the
      // catch-up writes them: a load would read it as a label of your own (EA15b part 2c).
      if (writer.labelsBehind()) {
        rebuildOwed = true
        return
      }
      const files = { text: lastText(), trash: heldTrash(), zone: readIndexZone(db) }
      const started = performance.now()
      console.log(`[startup] the index was built by ${indexLoad}; building it again behind the window for ${LOAD_STAMP}`)
      const job = startRebuild({ dir, name: `${DB_FILENAME}.behind`, ...files, behind: [...behindNote(db)] })
      behind = job
      void job.done.then(result => {
        if (behind !== job) return
        behind = null
        if (stopped || indexLoad === LOAD_STAMP) return removeIndex(dir, `${DB_FILENAME}.behind`)
        if (!result.ok) {
          console.error('[org] the rebuild behind the window failed; the index serves as it is, and the next open tries again:', result.error)
          return removeIndex(dir, `${DB_FILENAME}.behind`)
        }
        auditScope('rebuild-behind', () => swapBehind(files, started))
      })
    }

    /**
     * The fresh index takes what the session wrote while it was built, by
     * heading, each place keeping the id the kept index gave it, and what a
     * load can't rebuild that changed meanwhile; then it takes the kept
     * one's place, and every window reads everything again.
     */
    const swapBehind = (files: WorkspaceTexts, started: number) => {
      const name = `${DB_FILENAME}.behind`
      // A take landing in ticks (part 8c): the built index would miss it.
      // It goes, and the next open rebuilds behind again.
      if (taking) {
        console.log('[org] the index built behind the window met a take landing; it goes, and the next open tries again')
        return removeIndex(dir, name)
      }
      // A large write of your own in slices (EA15b part 3), changed files
      // being read in the jobs process (part 4) or a reload in turns (part
      // 4b): the swap waits for its end.
      if (writing || reloading()) {
        swapTimer = setTimeout(() => {
          swapTimer = null
          if (!stopped && db.open) auditScope('rebuild-behind', () => swapBehind(files, started))
        }, SWAP_RETRY_MS)
        return
      }
      // What the session holds reaches the files first.
      settle()
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
        saveOrMerge()
      } else if (dirty) {
        saveOrMerge()
      }
      if (stopped) return removeIndex(dir, name)
      const swapStart = performance.now()
      let fresh: Database
      try {
        fresh = openDatabase(dir, name)
      } catch (err) {
        console.error('[org] the index built behind the window would not open; the index serves as it is:', err)
        return removeIndex(dir, name)
      }
      try {
        const liveId = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck()
        const caught = reloadByHeading(fresh, files, { text: lastText(), trash: heldTrash() }, {
          syncTagTemplate: loadBroadcast,
          placementId: (blockId, parentId) => liveId.get(blockId, parentId) as string | undefined,
        })
        if (!caught.ok) throw new Error(caught.reason)
        carryLocalState(fresh, db)
        fresh.close()
      } catch (err) {
        try {
          fresh.close()
        } catch {
          // Already closed.
        }
        console.error('[org] the index built behind the window could not catch up; the index serves as it is:', err)
        return removeIndex(dir, name)
      }
      // Built from what the folder's files hold: without the role, or with
      // files held back, they lack edits the document holds (EA13b).
      const intoIndex = !role.writing || holdsBack(db)
      releaseIndex()
      replaceIndex(dir, name)
      try {
        takeIndex(openDatabase(dir), intoIndex)
      } catch (err) {
        console.error('[org] the index failed to open after the swap; nothing more is written this session:', err)
        stopped = true
        return
      }
      indexLoad = LOAD_STAMP
      // What the new load's passes changed reaches the files, and the record
      // names this load from here.
      save()
      if (!versionWaits()) history?.commitPending()
      semantic?.reopened()
      searchRuns?.reopened()
      snapshotBuilds.reopened()
      placesTexts.reopened()
      startWatching()
      armMidnight()
      scheduleIdleCheck()
      console.log(
        `[org] the index built behind the window took over: ${Math.round(swapStart - started)} ms to build, ` +
          `${Math.round(performance.now() - swapStart)} ms to catch up and swap`,
      )
      sendEverything()
      snapshots.saved()
    }

    /**
     * The trash file's text the index holds: the folder's, when it is the one
     * this Mac last wrote, or a render of the index's.
     */
    const heldTrash = (written: () => Carried = () => new FilesCarry(db, new Map())): string => {
      const found = readTrashFile(folder)
      if (found.kind === 'text' && trashFileStands(trashRecord(db), found)) return found.text
      return renderTrash(db, written()).text
    }

    /** What Aleph last wrote to the files, as the one text a load reads. */
    const lastText = (): string => joinFolder(last.readAll(readOrgFileRecords(db).keys())).text

    /**
     * The e2e harness's check (`ALEPH_VERIFY_RELOAD`): after a reload by
     * heading and its save, a fresh index of the files holds what the session's
     * does. A difference is written down where it can be found.
     */
    const verifyReload = () => {
      const scratch = join(dir, 'reload-check')
      try {
        rmSync(scratch, { recursive: true, force: true })
        const fresh = openDatabase(scratch)
        try {
          const found = readTrashFile(folder)
          const files = readOrgTexts(folder, [...listOrgFiles(folder).keys()].filter(namedByLayout))
          loadFiles(fresh, joinFolder(files).text, { zone: readIndexZone(db), trash: found.kind === 'text' ? found.text : '' })
          const ours = renderWorkspace(db)
          const theirs = renderWorkspace(fresh)
          const oursTrash = renderTrash(db, ours.written).text
          const theirsTrash = renderTrash(fresh, theirs.written).text
          if (ours.text !== theirs.text || oursTrash !== theirsTrash) {
            const a = ours.text.split('\n')
            const b = theirs.text.split('\n')
            const at = a.findIndex((line, i) => line !== b[i])
            const report =
              `${new Date().toISOString()} a reload by heading differs from a load of the files` +
              (at === -1 ? ' in the trash\n' : ` at line ${at + 1}\n  reloaded: ${a.slice(Math.max(0, at - 2), at + 3).join('\n            ')}\n  loaded:   ${b.slice(Math.max(0, at - 2), at + 3).join('\n            ')}\n`)
            console.error(`[org] ${report}`)
            appendFileSync(join(dir, 'reload-divergence.log'), report)
          }
        } finally {
          fresh.close()
        }
      } catch (err) {
        console.error('[org] the reload check failed:', err)
      } finally {
        rmSync(scratch, { recursive: true, force: true })
      }
    }

    /**
     * A save, or the reload that takes its edit when the file changed
     * outside Aleph; landed on return unless `wait` is false, the debounced
     * save's, whose bytes may go through the thread pool. The debounced
     * save's reload runs as the watch's does (EA15b part 4b, E59): one that
     * writes `LONG_ROWS` headings or more goes through the write line in
     * slices, and its landing arms the save that takes the edit this one
     * was for (`landReload`). `listing`: the folder as its caller listed it.
     */
    const saveOrMerge = (wait = true, listing?: ReturnType<typeof listOrgFiles>) => {
      const result = wait ? reloadFromFile(false) : reloadFiles(false, listing, false)
      if (result instanceof Promise) {
        void result.then(
          did => {
            // A file that changed again before a try read it: the save is asked for again.
            if (did === 'wait') requestOrgSync()
          },
          err => console.error('[org] the reload from the file failed:', err),
        )
        return
      }
      if (result === 'unchanged' || result === 'missing') {
        // A file that is gone gets Aleph's version: nothing outside to keep.
        if (dirty && !stopped) save('aleph', wait)
        return
      }
      // A write still in progress: the save tries again after it.
      if (result === 'wait') requestOrgSync()
    }

    /**
     * File the phone's captures (M2, docs/plans/m2-snapshot-and-captures.md).
     * A file changed outside Aleph loads first, and the reload starts the
     * intake again. What Aleph holds is saved and committed, then the filing
     * is saved at once: a version of its own, writer `phone`.
     */
    const fileFromPhone = (file: (ctx: Ctx) => number): boolean => {
      const ctx = current?.ctx
      if (stopped || ctx === undefined || ctx.db !== db || !db.open) return false
      // The computer that writes the files files them (EA13b); a take's
      // landing goes first (part 8c), and so does a large write of your own
      // with every call that waits behind it (EA15b part 3), and changed
      // files being read in the jobs process (part 4) or a reload in turns
      // (part 4b): a later pass files them.
      if (!role.writing || taking || writing || reloading() || line.busy) return false
      // In the line, as a window's call is: nothing waits, so it runs now.
      const filed = line.turn(() => {
        settle()
        if (outside().size > 0) return false
        if (timer !== null) clearTimeout(timer)
        timer = null
        if (dirty) save()
        if (!versionWaits()) history?.commitPending()
        if (file(ctx) === 0) return true
        // The filing asked for the debounced save: it is made now.
        if (timer !== null) clearTimeout(timer)
        timer = null
        save('phone')
        return true
      })
      return filed === true
    }

    /**
     * Another device's writes, from its log in the folder (EA13b,
     * docs/plans/ea13-devices-in-sync.md, §5): the document takes them and
     * writes into the index what they changed, which the save and the
     * windows then hear as any write's. A large change goes through the
     * jobs process and lands in ticks (EA15b part 8c).
     */
    const takeFromDevices = (): void => {
      const ctx = current?.ctx
      if (stopped || document === null || ctx === undefined || ctx.db !== db || !db.open) return
      // One take at a time, and none while a large write of your own runs (EA15b part 3), changed files are
      // read in the jobs process (part 4) or a reload runs in turns (part 4b), whose landing reloads the index: the next poll takes it.
      if (taking || writing || reloading()) return
      // A take the jobs process imported that nobody applied (a crash, a
      // quit mid-landing): applied now, in ticks.
      if (document.pendingTake()) return applyTake()
      // A writer handing the role over takes no other device's log meanwhile: its last writes land, then the role passes (E103).
      if (role.handingOver) return
      if (jobs !== undefined && document.takeBytesWaiting() >= takeJobBytes) return startTakeJob()
      // A one-pass take first reads into the document everything this device
      // wrote and the translator has yet to read, in its own task: behind
      // many records it follows the translator's ticks, as a save does (part 7).
      if (document.backlog() > DOCUMENT_BACKLOG) return document.whenCaughtUp(takeFromDevices)
      const start = performance.now()
      let applied: ReturnType<WorkspaceDocument['take']>
      try {
        applied = document.take()
      } catch (err) {
        console.error("[document] another device's writes could not be taken:", err)
        return
      }
      // A run of the whole graph's places reach this computer by the files alone (EA14d, part 5).
      const placed = copies.checkPlaces()
      if (placed.length > 0) {
        console.log(`[places] took ${placed.length} ${placed.length === 1 ? 'group' : 'groups'} of the Graph's places from the folder`)
        asDevice(requestOrgSync)
      }
      if (applied === null || (applied.blocks.length === 0 && applied.lists === 0 && applied.settings === 0)) return
      console.log(
        `[document] took another device's writes in ${Math.round(performance.now() - start)} ms` +
          ` (${applied.blocks.length} blocks, ${applied.lists} lists and ${applied.settings} settings written${applied.waiting.length > 0 ? `, ${applied.waiting.length} lists waiting` : ''})`,
      )
      // The windows hear it as another device's (EA13b): a row being typed in follows it as a reload's.
      asDevice(requestOrgSync)
      // And the settings it brought (EA13c).
      if (applied.tables.includes('workspace_settings')) settingsTaken(folder)
    }

    /** Another device's large change, as the windows' quiet line hears it (EA15d part 5): it never blocks the window. A take that ends without landing lets go of the document, and the line ends as `outcome` says. */
    const takeLine = new TakeLine(sendLongWrite, () => line.nextId())
    const endTake = (outcome: LongWriteOutcome): void => {
      takeLine.end(outcome)
      taking = false
      document?.unpark()
      afterTaking()
    }

    /**
     * A large change's import, handed to the jobs process (part 8c): the session parks its
     * document work (one process writes `document.db` at a time) and the saves wait, the index keeping every edit.
     */
    const startTakeJob = (): void => {
      if (jobs === undefined || document === null) return
      taking = true
      document.park()
      const ask = document.takeImportAsk()
      takeLine.reading(ask.from)
      console.log("[document] another device's large change is imported in the jobs process")
      const run = jobs.run({ kind: 'take', dir, folder, deviceId: ask.deviceId, waiting: ask.waiting })
      takeRun = run
      void run.done.then(result => {
        if (takeRun !== run) return
        takeRun = null
        if (stopped || current?.ctx.db !== db || !db.open) return
        if (!result.ok || result.take?.imported !== true) {
          const failed = result.ok === false && result.error !== 'stopped'
          if (failed) console.error("[document] another device's large change could not be imported:", result.error)
          endTake(failed ? 'failed' : 'cancelled')
          return
        }
        console.log(`[document] the jobs process imported another device's change (${result.take.records} records, ${result.take.bytes} bytes); the index takes it in ticks`)
        applyTake()
      })
    }

    /** The imported take applied into the index, a slice a tick, the window answering between them. */
    const applyTake = (): void => {
      if (document === null) return
      taking = true
      document.park()
      const started = performance.now()
      if (!document.beginTakeApply()) {
        endTake('cancelled')
        return
      }
      const tick = (): void => {
        // A switch or a quit mid-apply: the record stays, and the next open applies the rest.
        if (stopped || current?.ctx.db !== db || !db.open) return
        auditScope('take-apply', () => {
          let step: ReturnType<WorkspaceDocument['takeStep']>
          try {
            step = document!.takeStep(undefined, TAKE_STEP_MS)
          } catch (err) {
            console.error("[document] another device's large change could not be applied; the next open takes it up:", err)
            endTake('failed')
            return
          }
          // What the step wrote, told to the semantic index now: the change set of a call of yours made
          // while the take lands then names that call's rows alone, the landing's own one step's (part 7).
          const body = changes.drain()
          if (body !== null) semantic?.changed(body)
          takeLine.counting(document!.takeProgress())
          if (!step.done) return void afterTakeStep(tick)
          landTake(step.applied, started)
        })
      }
      setImmediate(tick)
    }

    /**
     * The take's landing: the kept views read everything again, as after a
     * swap, and the windows hear one whole change (your answer of
     * 2026-11-15: the end lands everything).
     */
    const landTake = (applied: Applied | null, started: number): void => {
      const body = changes.drain()
      if (body !== null) semantic?.changed(body)
      clearKept()
      takeLine.end('done')
      taking = false
      document?.unpark()
      copies.checkPlaces()
      if (applied !== null) {
        console.log(
          `[document] took another device's large change in ticks in ${Math.round(performance.now() - started)} ms` +
            ` (${applied.blocks.length} blocks, ${applied.lists} lists and ${applied.settings} settings written${applied.waiting.length > 0 ? `, ${applied.waiting.length} lists waiting` : ''})`,
        )
        if (applied.tables.includes('workspace_settings')) settingsTaken(folder)
      }
      asDevice(requestOrgSync)
      sendEverything()
      afterTaking()
    }

    /**
     * The saves held back for a take, a large write or the document follow:
     * after a large write that waited for the take, and once the translator
     * has read what a save waited for (`DOCUMENT_BACKLOG`).
     */
    const afterTaking = (): void => {
      if (stopped || taking || writing) return
      line.resume()
      if (writing) return
      if (saveOwed && flight === null && timer === null) {
        saveOwed = false
        armSave(0)
      }
    }

    const cancel = () => {
      // A take's import in the jobs process goes with the session's timers;
      // one transaction means it leaves nothing half-written (part 8c). The
      // idle check's job reads only (part 8d).
      takeRun?.stop()
      takeRun = null
      takeLine.end('cancelled')
      checkRun?.stop()
      checkRun = null
      // The read of changed files there goes too: whoever holds the process reads them here (EA15b part 4).
      stopReading()
      // And a reload in turns ends at its next turn, followed by no further try: the line finished its write, or rolled it back.
      slicing = null
      if (timer !== null) clearTimeout(timer)
      timer = null
      if (catchTimer !== null) clearTimeout(catchTimer)
      catchTimer = null
      if (logTimer !== null) clearTimeout(logTimer)
      logTimer = null
      if (idleTimer !== null) clearTimeout(idleTimer)
      idleTimer = null
      if (watchTimer !== null) clearTimeout(watchTimer)
      watchTimer = null
      if (watchPoll !== null) clearInterval(watchPoll)
      watchPoll = null
      if (devicesTimer !== null) clearTimeout(devicesTimer)
      devicesTimer = null
      watcher?.close()
      watcher = null
      captures.stop()
      if (laterTimer !== null) clearTimeout(laterTimer)
      laterTimer = null
      later = new Set()
      if (midnightTimer !== null) clearTimeout(midnightTimer)
      midnightTimer = null
      // A build behind the window, made moot by a rebuild, a switch or a quit.
      behind?.stop()
      behind = null
      if (swapTimer !== null) clearTimeout(swapTimer)
      swapTimer = null
      // The save thread goes with them; a save that flies after starts it again.
      saveBytes?.stop()
      saveBytes = null
    }

    // The folder, and the layout's folders in it, since a sync service or an
    // editor often replaces a file by a rename, which a watch on the file
    // itself loses. Aleph's own saves fire it too, and find the files as
    // they left them.
    const startWatching = () => {
      if (watcher !== null || watchPoll !== null || stopped) return
      // And the phone's captures' folder, whose waiting captures file now (M2).
      captures.start()
      try {
        watcher = watch(folder, { recursive: true }, (_event, file) => {
          // Another device's log or file: its writes, and the role, taken
          // as they land rather than at the poll (EA13b).
          if (file !== null && DEVICE_PATH.test(file)) {
            devicesSoon()
            return
          }
          // A file the layout doesn't name is read for its name alone: the
          // window hears of one the load leaves out.
          if (file !== null && !namedByLayout(file) && !listedByFolder(file)) return
          watchSoon(0)
        })
        watcher.on('error', err => console.error('[org] the watch on the workspace folder failed:', err))
      } catch (err) {
        console.error('[org] the workspace folder can’t be watched; edits made outside Aleph load at the next check:', err)
      }
      watchPoll = setInterval(() => auditScope('watch-poll', () => {
        // The poll reads the captures' folder too, and the other devices' logs
        // and files, which may pass the role (EA13b).
        captures.poll()
        takeFromDevices()
        // The role waits for a save in flight, a take, a large write or a reload in turns (`slicing`) to land: the
        // next poll steps. A reload whose files the jobs process reads lets it pass: its landing asks the role first.
        if (flight === null && !taking && !writing && slicing === null) role.tick()
        // The writer's versions, as its bundles land (EA13c).
        if (!role.writing && !role.handingOver) history?.takeBundles()
        if (watchTimer !== null || stopped || !db.open || flight !== null || reloading()) return
        const records = readOrgFileRecords(db)
        const found = listOrgFiles(folder)
        noticeLeftOut(leftOutBut(found))
        const listing = [...found].filter(([path]) => namedByLayout(path))
        const moved = listing.length !== records.size || listing.some(([path, stamp]) => records.get(path)?.size !== stamp.size || records.get(path)?.mtimeMs !== stamp.mtimeMs)
        if (moved) watchSoon(0)
      }), WATCH_POLL_MS)
      watchPoll.unref()
    }
    const devicesSoon = () => {
      if (devicesTimer !== null) clearTimeout(devicesTimer)
      devicesTimer = setTimeout(() => auditScope('devices', () => {
        devicesTimer = null
        if (stopped || current?.ctx.db !== db) return
        takeFromDevices()
        if (flight === null && !taking && !writing && slicing === null) role.tick()
      }), DEVICES_SETTLE_MS)
    }
    const watchSoon = (waited: number) => {
      if (watchTimer !== null) clearTimeout(watchTimer)
      watchTimer = setTimeout(() => auditScope('watch-reload', () => {
        watchTimer = null
        if (current?.ctx.db !== db || stopped) return
        // Changed files are being read in the jobs process (EA15b part 4): a change since follows their landing.
        if (reading !== null) {
          reading.again = true
          return
        }
        // A save still landing, a take (part 8c), a large write of your own (EA15b part 3) or a reload in turns
        // (part 4b), whose tries read the files as they were found: the reload waits for it.
        if (flight !== null || taking || writing || slicing !== null) return watchSoon(waited)
        try {
          const listing = listOrgFiles(folder)
          noticeLeftOut(leftOutBut(listing))
          // Large files are read in the jobs process, by the computer that
          // writes the files (EA15b part 4); one whose read failed there is read here.
          const here = readHere
          readHere = false
          if (jobs !== undefined && role.writing && !here) {
            const moved = movedIn(listing)
            if (moved.paths.length > 0 && moved.bytes >= foundJobBytes) return readAway(listing, moved.paths, waited)
          }
          const result = reloadFiles(waited >= WATCH_WAITS, listing, false)
          // A write still in progress outside, or a file between a delete and its write: read again shortly.
          const after = (did: ReloadResult | null) => {
            if (did === 'wait' || (did === 'missing' && waited < WATCH_WAITS)) watchSoon(waited + 1)
          }
          // Many headings land in slices (EA15b part 4, step 7): what follows waits for the last.
          if (result instanceof Promise) void result.then(after, err => console.error('[org] the reload from the file failed:', err))
          else after(result)
        } catch (err) {
          console.error('[org] the reload from the file failed:', err)
        }
      }), WATCH_SETTLE_MS)
    }

    /**
     * The files of `listing` whose size or time is not the one recorded,
     * with the recorded ones it lacks, as `changedFiles` picks the files it
     * reads, and their sizes together.
     */
    const movedIn = (listing: ReadonlyMap<string, OrgFileStamp>): { paths: string[]; bytes: number } => {
      const records = readOrgFileRecords(db)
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
    const dropFound = (label: string) => {
      try {
        for (const name of readdirSync(staging)) if (isFoundCopy(label, name)) rmSync(join(staging, name), { force: true })
      } catch {
        // No staging folder yet: nothing was staged.
      }
    }

    /**
     * The read of changed files in the jobs process, stopped: a caller that
     * holds the process (a quit, a switch, History opening, a catch-up's
     * landing) reads them itself (EA15b part 4, decision 16).
     */
    function stopReading(): void {
      if (reading === null) return
      const { run, label } = reading
      reading = null
      run.stop()
      dropFound(label)
      // A save that waited for it is due now, where its caller's own save doesn't take it first.
      if (saveOwed && !stopped) {
        saveOwed = false
        if (timer === null) armSave(0)
      }
    }

    /**
     * Large files changed outside Aleph, read in the jobs process (EA15b
     * part 4, docs/plans/ea15-the-budgets.md, decisions 14 to 18,
     * `found-job.ts`): it hashes each of `moved`, answers one only touched
     * with its record, cuts a changed one against Aleph's copy, stages its
     * bytes as the next copy and stores them in History's repository. No
     * text crosses, and the reload lands here from the parts, in its turn
     * on the write line. Until then the session is `reading`. An answer
     * from before another save is dropped with what it staged, and the
     * watch reads again; a job that fails leaves the next read to this
     * process.
     */
    const readAway = (listing: ReturnType<typeof listOrgFiles>, moved: readonly string[], waited: number): void => {
      if (jobs === undefined) return
      // A save still landing lands first: the files, their record and Aleph's copies hold it.
      settle()
      const start = performance.now()
      const on = db
      const records = readOrgFileRecords(db)
      const label = `f${++flights}`
      const files = moved.map(path => ({ path, blob: records.get(path)?.blob ?? null, inPart: records.has(path) && !NEVER_IN_PART.has(path) }))
      const run = jobs.run({
        kind: 'found',
        folder,
        copies: lastWrittenDir(dir),
        staging,
        label,
        files,
        // The computer that commits the versions has the file as found stored for the next one.
        history: history === null || gitPath === null ? null : { gitPath, repo: join(dir, HISTORY_REPO) },
      })
      const mine = { run, again: false, gen: saveGen, label }
      reading = mine
      const many = `${files.length} changed ${files.length === 1 ? 'file' : 'files'}`
      const gone = () => stopped || !on.open || db !== on || current?.ctx.db !== on
      /** Nothing of the answer is taken: what it staged goes, and the watch reads again. */
      const drop = (here: boolean) => {
        reading = null
        dropFound(label)
        if (gone()) return
        readHere = here
        watchSoon(0)
        afterReading(false)
      }
      void run.done.then(result => {
        if (reading !== mine) return
        if (gone()) return drop(false)
        const found = result.ok ? result.found : undefined
        if (found === undefined) {
          console.error(`[org] the read of ${many} in the jobs process failed; they are read here:`, result.ok ? 'no answer' : result.error)
          return drop(true)
        }
        const ms = performance.now() - start
        /** The reload from what the job read, in its turn: behind a large write of your own, when one runs. */
        const land = () =>
          auditScope('watch-reload', () => {
            // Stopped while it waited its turn: whoever stopped it read the files.
            if (reading !== mine) return
            if (gone()) return drop(false)
            // A save landed since the job started: the records and the copies it read are older ones.
            if (saveGen !== mine.gen) {
              console.log(`[org] a save landed while the jobs process read ${many}; its answer is dropped, and they are read again`)
              return drop(false)
            }
            reading = null
            // A save that came due meanwhile is the reload's own, which takes every write so far (`afterReading`, with none).
            saveOwed = false
            /** What follows the reload: at once, or after its last slice when it writes many headings (step 7). */
            const after = (did: ReloadResult | null) => {
              // A copy no reload placed (a file left to the next read, a reload that waits, failed or was given up).
              dropFound(label)
              // Given up at a quit, a switch or a rebuild: whoever took it over goes on from there.
              if (did === null) return
              if (did === 'wait' || (did === 'missing' && waited < WATCH_WAITS)) watchSoon(waited + 1)
              afterReading(mine.again)
            }
            let result: ReloadResult | Promise<ReloadResult | null>
            try {
              result = reloadFiles(waited >= WATCH_WAITS, listing, false, { files: found, ms })
            } catch (err) {
              console.error('[org] the reload from the file failed:', err)
              result = 'failed'
            }
            if (result instanceof Promise) {
              void result.then(after, err => {
                console.error('[org] the reload from the file failed:', err)
                after('failed')
              })
            } else after(result)
          })
        void line.turn(land)
      })
    }

    /**
     * What waited for a read in the jobs process, or for a reload in turns,
     * follows it: a save owed, or with none a rename's catch-up, and the
     * idle check; with `again`, a change the watch found meanwhile is read.
     */
    const afterReading = (again: boolean): void => {
      if (stopped || reloading()) return
      // The reload's own save took every write so far, and its landing is
      // followed as any (`afterFlight`). With none, or none flying, a write
      // still to save is saved now.
      if (flight === null && timer === null) {
        saveOwed = false
        if (dirty || writer.changed()) armSave(0)
        else armCatchUp()
      }
      scheduleIdleCheck()
      if (again) watchSoon(0)
    }

    // The first change after a write marks the index, so an open after a
    // crash knows it holds an edit the file lacks. Inside a transaction the
    // mark waits for it to end: a rollback would take the mark with it while
    // `dirty` kept it, and the next change would not mark again.
    const markDirty = () => {
      if (dirty) return
      dirty = true
      const persist = () => {
        // A save since then, as a filing of the phone's captures makes at
        // once, wrote the change: nothing is left to mark.
        if (!db.open || !dirty) return
        try {
          markIndexDirty(db)
        } catch (err) {
          console.error('[org] failed to mark the index changed:', err)
        }
      }
      if (db.inTransaction) setImmediate(persist)
      else persist()
    }

    // Debounced: write commands return as soon as SQLite is updated and only
    // signal here, so file I/O never sits on the keystroke path.
    function requestOrgSync(): void {
      if (stopped) return
      // A write from a window is your gesture: the role follows it here (EA13b).
      if (inWindow()) role.gesture()
      // A write that changed what the trash holds: its held rows first, so
      // every read after it leaves them out (EA4).
      trashHeld.settle()
      // A write that changed nothing the file holds leaves no trace: no mark,
      // no save and no window told (E5, docs/efficiency-audit.md). An edit
      // still waiting for its save keeps it asked for. One the document keeps
      // beside the files (a graph node placed, an image resized: EA13c)
      // reaches its log once the writes pause.
      if (!dirty && !writer.changed()) {
        if (document?.pending() === true && !taking && !writing) {
          if (logTimer !== null) clearTimeout(logTimer)
          logTimer = setTimeout(() => {
            logTimer = null
            // Behind many records the log follows the translator's ticks, as
            // a save does (EA15b part 4b, E58): `saved()` reads whatever is
            // left in its caller's task.
            const log = (): void => {
              if (stopped || taking || writing || document === null) return
              if (document.backlog() > DOCUMENT_BACKLOG) return document.whenCaughtUp(log)
              document.saved()
            }
            log()
          }, ORG_FLUSH_DEBOUNCE_MS)
        }
        // One the kept graph took alone, a node's place, reaches the
        // windows' copies of it (EA14b).
        if (current !== null && graphOwed(current.ctx.db)) notifyGraphChanged()
        // A rename's edit that ended writing nothing more: its holders' files
        // follow once the writes pause (EA15b part 2c).
        if (writer.labelsDue()) armCatchUp(ORG_FLUSH_DEBOUNCE_MS)
        return
      }
      markDirty()
      armSave(ORG_FLUSH_DEBOUNCE_MS)
      // A write that stales the org file changed the graph: the window hears
      // it too, so a search node on screen runs again.
      notifyGraphChanged()
    }

    /**
     * The debounced save, `ms` from now. One that comes due while a save
     * flies follows its landing, and one that comes due behind the
     * document's records follows its translator (`DOCUMENT_BACKLOG`). It
     * lists the folder first, once, for the reload that goes before it
     * (LR1): files of `FOUND_JOB_BYTES` or more changed outside Aleph go to
     * the jobs process (`readAway`), and the rest are read here.
     */
    function armSave(ms: number): void {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => auditScope('org-save', () => {
        timer = null
        if (stopped) return
        // Changed files being read in the jobs process (EA15b part 4), or a reload in turns (part 4b): the save follows their landing.
        if (flight !== null || taking || writing || reloading()) {
          saveOwed = true
          return
        }
        // The document's records first, read by its ticks: the tick that
        // empties its queue calls the save back, with no timer (E25).
        if (document !== null && document.backlog() > DOCUMENT_BACKLOG) {
          saveOwed = true
          document.whenCaughtUp(afterTaking)
          return
        }
        try {
          // Large files changed outside Aleph are read in the jobs process,
          // as the watch reads them (EA15b part 4b, E59): the reload that
          // lands them takes the edit this save was for.
          const listing = listOrgFiles(folder)
          if (jobs !== undefined && role.writing && !readHere) {
            const moved = movedIn(listing)
            if (moved.paths.length > 0 && moved.bytes >= foundJobBytes) return readAway(listing, moved.paths, 0)
          }
          saveOrMerge(false, listing)
        } catch (err) {
          console.error('[org] background sync failed:', err)
        }
      }), ms)
    }

    /**
     * At quit and at a switch: write what is pending, and check. A file
     * changed outside Aleph takes the pending edit through the merge, and
     * the next open loads the result, which the index lacks.
     */
    const flush = () => {
      // A large write of your own, and the calls that wait behind it, first,
      // holding the process (EA15b part 3): the save below holds them all.
      line.finish()
      try {
        settle()
      } catch (err) {
        // Its edits are the save's below.
        console.error('[org] a save could not land:', err)
      }
      cancel()
      if (stopped) return
      // Widths and settings still waiting on their second (V2), and the
      // Graph's places, their texts made here while this computer still
      // writes the files (EA14d, part 5).
      copies.flushLayout()
      copies.flushPlacesNow()
      // Another computer writes the files (EA13b): this one's log takes what it holds.
      if (!role.writing) {
        if (dirty || writer.changed() || writer.ahead()) save()
        return
      }
      const changed = dirty ? outside() : new Map<string, string | null>()
      if (changed.size > 0) {
        // The files changed outside Aleph with an edit pending: the two merge
        // by heading, the merge is written, and the next open rebuilds from it.
        const base = last.readAll(readOrgFileRecords(db).keys())
        const theirs = withChanges(base, changed)
        const full = renderFolder(db)
        const merged = mergeOrg(joinFolder(base).text, joinFolder(full.files).text, joinFolder(theirs).text, {
          newId: () => newBlockId(),
          conflictNote: conflictNote(new Date()),
        })
        const files = splitText(merged.text, readIndexZone(db))
        const changes = new Map<string, string | null>()
        for (const [path, text] of files) if (theirs.get(path) !== text) changes.set(path, text)
        for (const path of theirs.keys()) if (!files.has(path)) changes.set(path, null)
        if (history !== null) {
          // Saves half caught up after a rename go uncommitted: the next
          // open, built from the merge, takes every file (EA15b part 2c).
          if (versionWaits()) history.dropPending()
          history.flushSync()
          history.recordSync(changed, 'outside')
        }
        // The trash file follows the merge, for that rebuild to load.
        trashFile.write(trashFile.render(full.written, { blocks: [], parents: [], globals: true }))
        last.unmark(changes.keys())
        writeOrgFiles(folder, staging, changes)
        history?.recordSync(changes, 'aleph')
        // The record goes, so the next open rebuilds from the files.
        forgetOrgFiles(db)
        dirty = false
        return
      }
      // A write path that forgot to signal still left its rows in the
      // writer's record: the save takes them, or finds nothing to write.
      if (dirty || writer.changed()) save()
      // What a rename's catch-up rendered lands too (EA15b part 2e). With a
      // file changed outside Aleph, the next launch's catch-up writes them.
      else if (writer.ahead() && outside().size === 0) save()
      // And the files the saves wrote are checked, as the idle check does.
      // Left alone when they agree, so a quit does not touch the files, and
      // when a file changed outside Aleph with nothing pending: the next
      // open loads it. And while a rename's holders are behind, which the
      // next launch writes (EA15b part 2c).
      if (outside().size > 0 || writer.labelsBehind()) return
      checkSaved()
    }

    // The workspace's settings are the index's while the session is open
    // (EA13c): a window reads and writes them there, and its focus has the
    // writer read an edit made in the file by hand.
    keepSettingsIn(folder, {
      read: () => settingsFromIndex(db),
      write: next => {
        if (writeSettingsToIndex(db, next, Date.now())) requestOrgSync()
      },
      // Checking writes the index: a large write of your own in slices goes first, and the next ask checks (EA15b part 3).
      check: () => {
        if (!writing) copies.checkSettings()
      },
    })

    current = {
      ctx: {
        db,
        requestOrgSync,
        line,
        cutVersion,
        settleVersion,
        ...(semantic === null ? {} : { semantic }),
        searches,
        lists,
        holders,
        unlinked,
        days,
        filters,
        workspace: workspaceKey(folder),
        indexDir: dir,
        folder,
        ...(activity === null ? {} : { activity }),
        ...(document === null
          ? {}
          : {
              devices: {
                name: document.identity.name,
                textFrom: (id: string) => document!.textFrom(id),
                list: () => ({ thisComputer: thisComputerWord(), devices: listDevices(role, document!.folder, document!.identity.name, Date.now()) }),
              },
            }),
        ...(history === null
          ? {}
          : {
              history,
              // A past version's graph is left to a read that needs it (EA14b).
              versions: new VersionIndexes(history, (db, content) => loadFiles(db, content, { zone, graph: false, days: false }), workspaceKey(folder)),
            }),
      },
      homePath,
      release: lock.release,
      cancel,
      flush,
      catchUp: deadline => catchUpNow(deadline, Infinity, true),
      versionWaits,
      writer: () => writer,
      changes: () => changes,
      copies: () => copies,
      trashHeld: () => trashHeld,
      document,
      role,
      snapshots,
      semantic,
      searchRuns,
      snapshotBuilds,
      placesTexts,
      history,
      windowMisses: verifying ? join(dir, 'window-change-misses.log') : null,
    }
    // What the other devices wrote since this one last ran, then the role,
    // before the first save (EA13b).
    takeFromDevices()
    role.tick()
    roleDecided = true
    // The note of a rename's catch-up, as the index lists it, once the role is known (EA15b part 2d).
    syncLabelsNote()
    startWatching()
    armMidnight()
    if (indexLoad !== LOAD_STAMP) rebuildBehind()
    // A rename's holders an earlier session left behind (a quit or a crash
    // mid-catch-up) follow once the launch's writes pause (EA15b part 2c).
    armCatchUp(ORG_FLUSH_DEBOUNCE_MS)
    // A snapshot of another file than the one the index holds (an edit made
    // while Aleph was closed) is written again.
    void snapshots.opened()
    // A window open across the switch reads everything; one that loads reads it anyway.
    sendEverything()
  }

  function finalSave(): void {
    if (current === null) return
    try {
      // A large write of your own in slices ends first, holding the process
      // (EA15b part 3): a quit, a switch and a close write it whole.
      current.ctx.line?.finish()
      // A rename still being typed relabels before the final save
      // (docs/plans/other-names.md).
      settleAllLabels(current.ctx)
      current.flush()
    } catch (err) {
      console.error('[org] final sync failed:', err)
    }
  }

  function flush(): void {
    if (current === null) return
    finalSave()
    // The phone's snapshot, after the final save.
    current.snapshots.flush()
  }

  async function quit(ms: number): Promise<void> {
    const quitting = current
    if (quitting === null) return
    const started = performance.now()
    finalSave()
    // A rename's holders, as far as half the hold allows; the rest at the
    // next launch (EA15b part 2c).
    try {
      quitting.catchUp(started + ms / 2)
    } catch (err) {
      console.error('[org] the catch-up at quit failed:', err)
    }
    // The phone's snapshot runs its searches again for that save (M2).
    await quitting.snapshots.finish(Math.max(0, ms - (performance.now() - started)))
    // Unless a switch closed it meanwhile.
    if (current === quitting) close()
  }

  function close(): void {
    // An open still building in the jobs process: the job goes, and the next
    // open starts over (`index.db.new` left behind is removed then).
    if (opening !== null) {
      const o = opening
      opening = null
      o.run.stop()
      o.lock.release()
    }
    if (current === null) return
    flush()
    const { ctx, release, semantic, searchRuns, snapshotBuilds, placesTexts, history, versionWaits } = current
    const writer = current.writer()
    const changes = current.changes()
    const copies = current.copies()
    const trashHeld = current.trashHeld()
    const document = current.document
    const role = current.role
    // The settings are the folder's file's again (EA13c).
    if (ctx.folder !== undefined) keepSettingsIn(ctx.folder, null)
    // The final save scheduled an idle check; the index it would read is
    // about to close.
    current.cancel()
    // And the phone's snapshot writes nothing more.
    current.snapshots.close()
    current = null
    // The last version, committed while the process waits, then the
    // folder's copy of the history, before the index and the lock go; the
    // versions open for reading go with the session. Saves half caught up
    // after a rename go uncommitted: the next launch's catch-up ends in a
    // version of every file (EA15b part 2c).
    ctx.versions?.closeAll()
    if (versionWaits()) history?.dropPending()
    history?.close()
    // The role given up, after History's last bundle and before the document closes (EA13b).
    role.close()
    semantic?.stop()
    searchRuns?.stop()
    snapshotBuilds.stop()
    // The places' last texts are made here, at the copies' close below.
    placesTexts.stop()
    ctx.activity?.close()
    try {
      // The folder's copies, last, while the index is still open, and the
      // document, whose log takes what it holds.
      copies.close()
      document?.close()
      writer.uninstall()
      setChangeSource(null)
      changes.uninstall()
      trashHeld.uninstall()
      ctx.db.close()
    } catch (err) {
      console.error('[org] failed to close the index:', err)
    }
    release()
  }

  return {
    getCtx: () => current?.ctx ?? null,
    getStatus: statusNow,
    getOrgPath: () => current?.homePath ?? '',
    open,
    flush,
    close,
    quit,
    reportWindowMiss: (text: string) => {
      const log = current?.windowMisses ?? null
      if (log !== null) appendFileSync(log, text.endsWith('\n') ? text : `${text}\n`)
    },
    takeLeftOut: () => {
      const files = pendingLeftOut
      pendingLeftOut = []
      return files
    },
    writesFiles: () => current?.role.writing ?? false,
  }
}
