// The first open, run as a job (EA15b part 8a, docs/plans/ea15-the-budgets.md):
// a workspace whose index can only be rebuilt (`rebuildNeeded`) is built here,
// in the jobs process, while the session answers the window. The job reads
// everything from the disk itself — the org files, the old index (read-only,
// for what a load can't rebuild), History's bundles, the device files for
// what the role allows — and runs the same open the session would
// (`openWorkspaceIndex`), History's record of the files as found included.
// The session then opens the result through its normal path, which finds a
// kept index.

import { mkdirSync } from 'node:fs'
import type { OpeningProgress } from '@aleph/shared'
import { deviceIdentity } from './document/device.js'
import { DocumentFolder } from './document/folder.js'
import { WriterRole, type RoleHooks } from './document/role.js'
import { WorkspaceHistory, historyBundleDir } from './history/workspace-history.js'
import { openWorkspaceIndex, type LaunchPath } from './open-workspace.js'
import { loadFiles } from './org-sync/load-files.js'
import { LOAD_STAMP } from './org-sync/load-version.js'
import { readOrgFileRecords } from './org-file-state.js'
import { LastWritten, lastWrittenDir } from './workspace-folder.js'

/** The open to run: the workspace, and what the session knows that the disk doesn't. */
export interface OpenJob {
  kind: 'open'
  /** The workspace's index folder in app data. */
  dir: string
  /** The workspace folder. */
  folder: string
  /** The home zone the files' times read in. */
  zone: string
  /** This build (`buildStamp`), which History names in each version. */
  build: string
  /** The bundled git; null keeps no history, as in the session. */
  gitPath: string | null
  /** Build the index again whatever the record says (Rebuild Index). */
  rebuild: boolean
}

/** What the job's open found, for the session's continuation. */
export interface OpenedByJob {
  path: LaunchPath
  ms: number
  /** The files the layout doesn't name, which the load left out. */
  leftOut: string[]
  /** The rebuild replaced an index that held files back (EA13b). */
  heldBack: boolean
}

/** The role's hooks never run here: the job holds no tenure and never ticks. */
const NO_ROLE: RoleHooks = {
  flush: () => {},
  ready: () => true,
  took: () => {},
  left: () => {},
  heard: () => ({}),
  held: () => null,
}

export function runOpenJob(job: OpenJob, progress: (p: OpeningProgress) => void): OpenedByJob {
  mkdirSync(job.dir, { recursive: true })
  // What the role allows, read from the device files through the same rules
  // as the session's open; the job writes nothing of the role's.
  const identity = deviceIdentity(job.dir)
  const role = new WriterRole(new DocumentFolder(job.folder, identity.id), identity.name, NO_ROLE)
  const anotherWrites = role.anotherWrites()
  progress({ phase: 'history' })
  // The job owns history.git until the handover: its bundles read in, the
  // files as found recorded, and the open's write caught up, exactly as the
  // session's open does. The session's own history opens after, finds the
  // bundles read and HEAD current, and goes on from there.
  const history =
    job.gitPath === null
      ? null
      : WorkspaceHistory.open({
          gitPath: job.gitPath,
          dir: job.dir,
          build: job.build,
          bundles: historyBundleDir(job.folder),
          zone: job.zone,
          writes: () => !anotherWrites,
        })
  try {
    progress({ phase: 'load' })
    const opened = openWorkspaceIndex(job.dir, job.folder, {
      load: (db, content, trash) => loadFiles(db, content, { zone: job.zone, trash }),
      loadVersion: LOAD_STAMP,
      zone: job.zone,
      rebuild: job.rebuild,
      ...(history === null ? {} : { history }),
      named: {
        file: (path, blob) => role.named(path, blob),
        trash: hash => role.namedTrash(hash),
        copy: (name, hash) => role.namedCopy(name, hash),
        leave: anotherWrites,
      },
    })
    if (!opened.ok) {
      throw opened.error instanceof Error ? opened.error : new Error(String(opened.error))
    }
    // What the open wrote (the rebuild's rewrite) is a version of its own,
    // after the files as found.
    const last = new LastWritten(lastWrittenDir(job.dir))
    history?.catchUp(new Map([...readOrgFileRecords(opened.db)].map(([path, r]) => [path, r.blob])), paths => last.readAll(paths))
    const { path, ms, leftOut, heldBack } = opened
    opened.db.close()
    return { path, ms, leftOut, heldBack: heldBack === true }
  } finally {
    history?.close()
  }
}
