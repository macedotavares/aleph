// A workspace's files changed from outside the app that has them open: the
// folder read, loaded into a throwaway index, and what a change made of it
// written back as Aleph writes it. The scripts work through it
// (`scripts/backlog.ts`, `scripts/import-tana.ts`), and so does an import
// (`import-workspace.ts`). The rules it keeps: docs/engine.md, Writing the
// workspace from outside.

import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { joinFolder, namedByLayout, splitWrittenMark, writtenMarkLine } from '@aleph/org'
import { openMemoryDatabase } from './db/index.js'
import { readIndexZone } from './org-file-state.js'
import { loadFiles } from './org-sync/load-files.js'
import { renderFolder } from './org-sync/sync.js'
import { renderTrash } from './org-sync/trash-render.js'
import type { Ctx } from './services/context.js'
import { listWholeFolder, writeOrgFiles } from './workspace-folder.js'
import { homeTimeZone } from './workspace-settings.js'
import { TRASH_FILE } from './workspace-trash.js'

type Db = Ctx['db']

/**
 * The folder's org files, by their paths in it, and the trash file's text, as
 * the workspace holds them; with the home zone their times read in
 * (docs/plans/home-time-zone.md).
 */
export interface Files {
  org: ReadonlyMap<string, string>
  trash: string
  zone: string
}

/** The files as the folder holds them: each text without its written mark, and the mark of each file that had one. */
export interface FolderRead extends Files {
  marks: ReadonlyMap<string, string>
}

const load = (db: Db, files: Files) => {
  loadFiles(db, joinFolder(files.org).text, { zone: files.zone, trash: files.trash })
}

/** The files as Aleph writes the index. */
export function render(db: Db): Files {
  const { files, written } = renderFolder(db)
  return { org: files, trash: renderTrash(db, written).text, zone: readIndexZone(db) }
}

/** The org files whose text `b` changed from `a`: a text for each written, null for each gone. */
function changes(a: Files, b: Files): Map<string, string | null> {
  const out = new Map<string, string | null>()
  for (const [path, text] of b.org) if (a.org.get(path) !== text) out.set(path, text)
  for (const path of a.org.keys()) if (!b.org.has(path)) out.set(path, null)
  return out
}

export const same = (a: Files, b: Files) => a.trash === b.trash && changes(a, b).size === 0

/** The workspace in `folder`: the org files a load reads, and the trash file. */
export function readFiles(folder: string): FolderRead {
  const org = new Map<string, string>()
  const marks = new Map<string, string>()
  for (const path of [...listWholeFolder(folder).keys()].filter(namedByLayout)) {
    const { body, mark } = splitWrittenMark(readFileSync(join(folder, path), 'utf8'))
    org.set(path, body)
    if (mark !== null) marks.set(path, mark)
  }
  return { org, marks, trash: readTrash(folder), zone: homeTimeZone(folder) }
}

/** A throwaway index of the two files, held in memory and handed to `job`: no file exists to leave behind. */
export function withIndex<T>(files: Files, job: (ctx: Ctx) => T): T {
  const db = openMemoryDatabase()
  try {
    load(db, files)
    return job({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
  }
}

/**
 * Remove the staging folders of a write that was killed before its `finally`: a
 * `pnpm backlog apply` stopped partway leaves its `aleph-backlog-write-*` folder, and
 * nothing else would. One older than an hour is no run's still going.
 */
export function sweepStaging(root: string = tmpdir(), now: number = Date.now()): void {
  for (const name of readdirSync(root)) {
    if (!name.startsWith('aleph-backlog-')) continue
    try {
      const path = join(root, name)
      if (now - statSync(path).mtimeMs > 60 * 60 * 1000) rmSync(path, { recursive: true, force: true })
    } catch {
      // why: gone already, or not ours to remove; the sweep is a courtesy
    }
  }
}

/** The trash file in `folder`, empty when there is none. */
function readTrash(folder: string): string {
  try {
    return readFileSync(join(folder, '.aleph', TRASH_FILE), 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw e
  }
}

/** Write `text` to `path` by a rename, as Aleph writes its files. */
function writeByRename(path: string, text: string): void {
  const tmp = `${path}.backlog-${randomUUID()}`
  writeFileSync(tmp, text)
  renameSync(tmp, path)
}

/**
 * Write into `folder` what `files` changed from `before`, the files as read,
 * and say which org files those are.
 * Each org file ends with the mark it was read with, as an editor's buffer
 * keeps it: the version the change started from.
 */
export function writeFiles(folder: string, before: FolderRead, files: Files): string[] {
  // The trash file first: a running Aleph reloads at the org files'
  // write, and finds the rows there to list.
  if (files.trash !== before.trash) {
    mkdirSync(join(folder, '.aleph'), { recursive: true })
    writeByRename(join(folder, '.aleph', TRASH_FILE), files.trash)
  }
  // The org files it changed, each by a rename, several behind a list.
  sweepStaging()
  const staging = mkdtempSync(join(tmpdir(), 'aleph-backlog-write-'))
  try {
    const written = changes(before, files)
    for (const [path, text] of written) {
      const mark = before.marks.get(path)
      if (text !== null && mark !== undefined) written.set(path, text + writtenMarkLine(mark))
    }
    writeOrgFiles(folder, staging, written)
    return [...written.keys()]
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
