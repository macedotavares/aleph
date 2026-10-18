// The open workspace: its index, its org file, and the writer between them.
//
// One at a time. A switch writes what is pending, closes the current one and
// opens the other through the path a launch takes, so returning to a recent
// workspace opens the index it kept (docs/plans/p1-index-outlives-launch.md).
//
// A save renders only what changed (P2, docs/plans/p2-saves-write-what-changed.md,
// `OrgWriter`), and first checks that the file still holds what Aleph last
// wrote: an edit made outside Aleph is never written over, or loaded,
// without asking (`outside-edit.ts`).

import type { Database } from 'better-sqlite3'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { WorkspaceStatus } from '@aleph/shared'
import { DB_FILENAME } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { OrgWriter } from './org-sync/org-writer.js'
import { renderWorkspace, writeOrgText } from './org-sync/sync.js'
import { syncTagTemplate } from './services/blocks.js'
import type { Ctx } from './services/context.js'
import type { SemanticIndex } from './services/semantic-search.js'
import { notifyGraphChanged } from './ipc/graph-changed.js'
import { acquireWorkspaceLock } from './workspace-lock.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { hashText, markIndexDirty, readOrgFileState, recordOrgFile } from './org-file-state.js'
import {
  answerWithoutAsking,
  changedOutside,
  keepVersion,
  recoveryFiles,
  stampOf,
  type AskOutsideEdit,
  type FileStamp,
  type OutsideEditAnswer,
  type OutsideEditQuestion,
} from './outside-edit.js'
import { workspaceIndexDir, workspaceKey } from './workspace-index.js'
import { settleAllLabels } from './services/labels.js'
import { openWalkLog, type WalkLog } from './services/walk-log.js'
import type { PreferenceStore } from './preferences.js'
import { adoptMovedHistory, WorkspaceHistory, type HistoryWriter } from './history/workspace-history.js'
import { VersionIndexes } from './history/version-indexes.js'

/** How long the flusher waits for quiet before writing the org file. */
const ORG_FLUSH_DEBOUNCE_MS = 1000

/** How long after a save, with no write since, a full render checks it. */
const IDLE_CHECK_MS = 30_000

/**
 * Unbroken editing is committed this often (H1, docs/plans/history.md), so an
 * hour of typing isn't one version. Otherwise a version waits for the quiet
 * stretch the idle check takes.
 */
const HISTORY_MAX_WAIT_MS = 10 * 60_000

export interface OpenRequest {
  /** Build the index again from the file, whatever its record says. */
  rebuild?: boolean
}

/**
 * Starts a workspace's semantic index from its folder's files, or returns
 * null (no model, tests). Given by the app, which knows where the worker and
 * the model are.
 */
export type StartSemanticIndex = (files: { indexPath: string; vectorsPath: string }) => SemanticIndex | null

/** How the session asks about an edit made outside Aleph. Given by the app. */
export interface OutsideEditPrompts {
  /** Asks and waits: at launch, at a switch, at quit. */
  ask: AskOutsideEdit
  /** Asks without holding the main process: at a save during the session. */
  askLater: (question: OutsideEditQuestion) => Promise<OutsideEditAnswer>
  /** The answer at a save was to load the file: reopen the workspace from it. */
  reload: () => void
}

/** No one to ask: background mode and tests. */
const UNASKED: OutsideEditPrompts = {
  ask: () => answerWithoutAsking(),
  askLater: () => Promise.resolve(answerWithoutAsking()),
  reload: () => {},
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
}

interface OpenWorkspace {
  ctx: Ctx
  orgPath: string
  release: () => void
  /** Cancel the debounced write and the idle check. */
  cancel: () => void
  /** Write what is pending, and check the file against a full render. */
  flush: () => void
  /** Drop what is pending without writing it: the file is being loaded. */
  discard: () => void
  writer: OrgWriter
  semantic: SemanticIndex | null
  history: WorkspaceHistory | null
}

export function createWorkspaceSession(
  appDataDir: string,
  build: string,
  startSemantic?: StartSemanticIndex,
  prompts: OutsideEditPrompts = UNASKED,
  /** The app's preferences, for the walk log; without them, as in tests, none is kept. */
  preferences?: PreferenceStore,
  /** The bundled git, for the history; without it no history is kept. */
  gitPath: string | null = null,
): WorkspaceSession {
  let status: WorkspaceStatus = { path: null, dir: null, status: 'not_configured' }
  let current: OpenWorkspace | null = null

  const load = (db: Database, content: string) =>
    loadWorkspace(db, content, {
      // The template broadcast runs inside the load, so signalling the
      // flusher from it would be redundant: the open writes the file
      // straight after.
      syncTagTemplate: (dd, tag, now) => syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, now),
    })

  function open(next: WorkspaceStatus, request: OpenRequest = {}): void {
    close()
    status = next
    if (next.status !== 'ready' || next.path === null) return
    const orgPath = next.path

    // One writer per org file: another copy of Aleph with its own data
    // directory may have this workspace open already (./workspace-lock.ts).
    const lock = acquireWorkspaceLock(orgPath)
    if (!lock.held) {
      status = { path: orgPath, dir: next.dir, status: 'in_use' }
      return
    }

    // `dir` here is the workspace's INDEX folder in app data; the
    // workspace folder itself is `next.dir` (docs/plans/workspace-vault.md).
    const dir = workspaceIndexDir(appDataDir, next.dir ?? orgPath, orgPath)
    // Every version of the file, in a repo beside the index (H1,
    // docs/plans/history.md). A workspace whose folder moved finds its
    // history by the file's content.
    let history: WorkspaceHistory | null = null
    if (gitPath !== null) {
      try {
        adoptMovedHistory(join(appDataDir, 'workspaces'), dir, () => readFileSync(orgPath, 'utf8'), gitPath)
      } catch (err) {
        console.error('[history] looking for a moved workspace’s history failed:', err)
      }
      history = WorkspaceHistory.open({ gitPath, dir, fileName: basename(orgPath), build })
    }
    const opened = openWorkspaceIndex(dir, orgPath, {
      load,
      build,
      rebuild: request.rebuild === true,
      askOutsideEdit: prompts.ask,
      ...(history === null ? {} : { history }),
    })
    if (!opened.ok) {
      history?.close()
      // Nothing is written: the file stays as it is (./open-workspace.ts).
      const detail = opened.error instanceof Error ? (opened.error.stack ?? opened.error.message) : String(opened.error)
      console.error('[org] the workspace could not be loaded:', detail)
      try {
        writeFileSync(join(appDataDir, 'startup-error.log'), `${detail}\n`)
      } catch {
        // Nothing further to try.
      }
      status = { path: orgPath, dir: next.dir, status: 'unreadable' }
      lock.release()
      return
    }
    // Written down as well as printed: a packaged app's output goes nowhere,
    // and this is how a launch on the user's machine says which path it took.
    console.log(`[startup] ${orgPath}: index ${opened.path} in ${opened.ms} ms`)
    try {
      writeFileSync(
        join(dir, 'last-open.json'),
        `${JSON.stringify({ path: opened.path, ms: opened.ms, at: new Date().toISOString() }, null, 2)}\n`,
      )
    } catch {
      // A diagnostic only.
    }

    const db = opened.db
    // What the open wrote (a new build's rewrite, a recovery) is a version
    // of its own, after the file as found.
    if (history !== null) {
      try {
        history.saved(readFileSync(orgPath, 'utf8'))
        history.commitPending()
      } catch (err) {
        console.error('[history] the opened file could not be read:', err)
      }
    }
    // Vectors beside the index, in a file no rebuild touches
    // (docs/plans/s2-semantic-index.md).
    const semantic = startSemantic?.({ indexPath: join(dir, DB_FILENAME), vectorsPath: join(dir, 'vectors.db') }) ?? null
    // The walk log, in a file of its own beside them (TR2, docs/plans/trails.md).
    let walks: WalkLog | null = null
    if (preferences !== undefined) {
      try {
        walks = openWalkLog(dir, { preferences })
      } catch (err) {
        console.error('[walks] the log failed to open; nothing is recorded:', err)
      }
    }
    // From here every write the session makes is recorded for the writer:
    // the open's own writes are in the file already.
    const writer = new OrgWriter(db)
    writer.install()
    // Every save checks every one; the e2e harness sets it.
    const verifyEverySave = process.env['ALEPH_VERIFY_ORG_WRITES'] === '1'
    let dirty = false
    let timer: NodeJS.Timeout | null = null
    let idleTimer: NodeJS.Timeout | null = null
    /** The file as Aleph last left it, to notice an edit made outside Aleph. */
    let stamp: FileStamp | null = stampOf(orgPath)
    /** An answer about an outside edit is pending: saves wait for it. */
    let asking = false
    /** The file is being loaded in place of the index: nothing more is written. */
    let discarded = false
    /** A row was left with its edit still to be saved: that save cuts a version. */
    let cutAtSave = false

    // A save that differs from a full render is a bug in the writer: it is
    // written down where it can be found, and the full render is written.
    const divergence = (saved: string, full: string) => {
      const a = saved.split('\n')
      const b = full.split('\n')
      const at = a.findIndex((line, i) => line !== b[i])
      const report =
        `${new Date().toISOString()} the save differs from a full render at line ${at + 1}\n` +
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

    // Every write records what it put in the file, in the same tick as the
    // render, so no write from the window lands between the two.
    const commit = (text: string, written: Set<string>, unwritten?: readonly string[]) => {
      writeOrgText(orgPath, text)
      recordOrgFile(db, text, written, build, Date.now(), unwritten)
      stamp = stampOf(orgPath)
      dirty = false
      // A save is the semantic index's cue: it embeds what changed.
      semantic?.changed()
      if (history !== null) {
        history.saved(text)
        if (cutAtSave || history.pendingFor() >= HISTORY_MAX_WAIT_MS) history.commitPending()
      }
      cutAtSave = false
      scheduleIdleCheck()
    }

    // Leaving a row cuts a version (your answer, 2026-10-18): its edit is in
    // the index already, the window sends its last save first. A save still
    // waiting takes the cut; with none, what the saves wrote is committed now.
    // A text the last version holds commits nothing.
    const cutVersion = () => {
      if (history === null || discarded) return
      if (dirty || timer !== null) {
        cutAtSave = true
        return
      }
      history.commitPending()
    }

    // History opening lists what you just wrote: a save still waiting goes
    // now (unless an outside edit waits on a question), and its version is
    // committed before the list is read.
    const settleVersion = async () => {
      if (history === null || discarded) return
      if (timer !== null && !asking && outsideQuestion() === null) {
        clearTimeout(timer)
        timer = null
        save()
      }
      history.commitPending()
      await history.settled()
    }

    /** Render what changed and write it. */
    const save = () => {
      const start = performance.now()
      let out
      try {
        out = writer.render()
      } catch (err) {
        writer.reset('a render failed')
        throw err
      }
      let { text, written } = out
      let unwritten: readonly string[] | undefined = out.unwritten
      if (verifyEverySave) {
        const full = renderWorkspace(db)
        if (full.text !== text) {
          divergence(text, full.text)
          text = full.text
          written = full.written
          unwritten = undefined
        }
      }
      try {
        commit(text, written, unwritten)
      } catch (err) {
        writer.reset('a write failed')
        throw err
      }
      const how =
        out.full === null
          ? `${out.read} blocks and ${out.lists} child lists read, ${out.rendered} placements rendered`
          : `everything rendered: ${out.full}`
      console.log(`[org] saved in ${Math.round(performance.now() - start)} ms (${how})`)
    }

    /** A full render, compared with what the file was last given. */
    const checkFull = () => {
      const full = renderWorkspace(db)
      const recorded = readOrgFileState(db)?.sha256
      if (hashText(full.text) === recorded) return
      let saved = ''
      try {
        saved = readFileSync(orgPath, 'utf8')
      } catch {
        // Compared against nothing, then.
      }
      divergence(saved, full.text)
      commit(full.text, full.written)
    }

    const scheduleIdleCheck = () => {
      if (idleTimer !== null) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        idleTimer = null
        if (!db.open) return
        // A save on its way, a question open, or an outside edit the next
        // save will ask about: the check waits for the next quiet stretch.
        if (dirty || asking || discarded || timer !== null) return
        if (changedOutside(orgPath, readOrgFileState(db)?.sha256, stamp)) return
        try {
          checkFull()
        } catch (err) {
          console.error('[org] the idle check failed:', err)
        }
        // A quiet stretch: what the saves wrote becomes a version.
        history?.commitPending()
      }, IDLE_CHECK_MS)
    }

    /** The question to ask when the file changed outside Aleph, or null. */
    const outsideQuestion = (): OutsideEditQuestion | null => {
      if (!changedOutside(orgPath, readOrgFileState(db)?.sha256, stamp)) return null
      return { orgPath, unsaved: dirty, keptAs: recoveryFiles(dir, Date.now()) }
    }

    /**
     * Act on the answer. Keep: the file's version goes aside and the save
     * goes ahead. Load: Aleph's version goes aside, nothing more is written,
     * and the caller reopens the workspace from the file.
     */
    const settle = (question: OutsideEditQuestion, answer: OutsideEditAnswer, waits: boolean): boolean => {
      let theirs = ''
      try {
        theirs = readFileSync(orgPath, 'utf8')
      } catch {
        // A file that is gone has nothing to keep.
      }
      // The history takes both versions, the one that loses first. At quit
      // the commits hold the process; at a save they run in the background.
      const keep = (text: string, writer: HistoryWriter) => {
        if (history === null) return
        if (waits) {
          history.flushSync()
          history.recordSync(text, writer)
        } else {
          history.commitPending()
          history.record(text, writer)
        }
      }
      if (answer === 'keep') {
        keepVersion(question.keptAs.file, theirs, 'the version of the file changed outside Aleph')
        if (theirs !== '') keep(theirs, 'outside')
        return true
      }
      const aleph = renderWorkspace(db).text
      keepVersion(question.keptAs.aleph, aleph, 'Aleph’s version, replaced by the file’s')
      keep(aleph, 'aleph')
      if (theirs !== '') keep(theirs, 'outside')
      discard()
      return false
    }

    const discard = () => {
      discarded = true
      dirty = false
      cancel()
    }

    const cancel = () => {
      if (timer !== null) clearTimeout(timer)
      timer = null
      if (idleTimer !== null) clearTimeout(idleTimer)
      idleTimer = null
    }

    // The first change after a write marks the index, so an open after a
    // crash knows it holds an edit the file lacks. Inside a transaction the
    // mark waits for it to end: a rollback would take the mark with it while
    // `dirty` kept it, and the next change would not mark again.
    const markDirty = () => {
      if (dirty) return
      dirty = true
      const persist = () => {
        if (!db.open) return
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
    const requestOrgSync = () => {
      if (discarded) return
      markDirty()
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        if (asking || discarded) return
        try {
          const question = outsideQuestion()
          if (question === null) {
            save()
            return
          }
          // The save waits for the answer; edits keep landing in the index.
          asking = true
          prompts
            .askLater(question)
            .catch(() => 'load' as const)
            .then(answer => {
              asking = false
              if (current?.ctx.db !== db || discarded) return
              if (settle(question, answer, false)) save()
              else prompts.reload()
            })
            .catch(err => console.error('[org] background sync failed:', err))
        } catch (err) {
          console.error('[org] background sync failed:', err)
        }
      }, ORG_FLUSH_DEBOUNCE_MS)
      // A write that stales the org file changed the graph: the window hears
      // it too, so a search node on screen runs again.
      notifyGraphChanged()
    }

    /** At quit and at a switch: ask and wait, write what is pending, check. */
    const flush = () => {
      cancel()
      if (discarded) return
      const question = dirty ? outsideQuestion() : null
      if (question !== null && !settle(question, prompts.ask(question), true)) {
        // Loaded at the next open, without asking again: the record goes,
        // so the open rebuilds from the file.
        db.prepare('DELETE FROM org_file_state').run()
        return
      }
      if (dirty) save()
      // Nothing marked, and still the index and the file are compared: a
      // write path that forgot to signal, or a save that missed a heading,
      // would otherwise stay out of the file. Left alone when they agree, so
      // a quit does not touch the file, and when the file changed outside
      // Aleph with nothing pending: the next open asks about it.
      if (changedOutside(orgPath, readOrgFileState(db)?.sha256, stamp)) return
      checkFull()
    }

    current = {
      ctx: {
        db,
        requestOrgSync,
        cutVersion,
        settleVersion,
        ...(semantic === null ? {} : { semantic }),
        serializeData: () => writer.currentData(),
        workspace: workspaceKey(next.dir ?? orgPath),
        indexDir: dir,
        ...(walks === null ? {} : { walks }),
        ...(history === null
          ? {}
          : { history, versions: new VersionIndexes(history, load, workspaceKey(next.dir ?? orgPath)) }),
      },
      orgPath,
      release: lock.release,
      cancel,
      flush,
      discard,
      writer,
      semantic,
      history,
    }
  }

  function flush(): void {
    if (current === null) return
    try {
      // A rename still being typed relabels before the final save
      // (docs/plans/other-names.md).
      settleAllLabels(current.ctx)
      current.flush()
    } catch (err) {
      console.error('[org] final sync failed:', err)
    }
  }

  function close(): void {
    if (current === null) return
    flush()
    const { ctx, release, semantic, writer, history } = current
    // The final save scheduled an idle check; the index it would read is
    // about to close.
    current.cancel()
    current = null
    // The last version, committed while the process waits; the versions open
    // for reading go with the session.
    ctx.versions?.closeAll()
    history?.close()
    semantic?.stop()
    ctx.walks?.close()
    try {
      writer.uninstall()
      ctx.db.close()
    } catch (err) {
      console.error('[org] failed to close the index:', err)
    }
    release()
  }

  return {
    getCtx: () => current?.ctx ?? null,
    getStatus: () => status,
    getOrgPath: () => current?.orgPath ?? '',
    open,
    flush,
    close,
  }
}
