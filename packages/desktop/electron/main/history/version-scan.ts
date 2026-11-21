// What a version changed, file by file (EA15b part 2e,
// docs/plans/ea15-the-budgets.md): each changed file's text before and after
// scanned by heading, and the blocks and pages that read differently. A
// commit names them in its message. The scan's cost is the files' size
// (182 ms at 56,000 blocks for the version after a rename's catch-up), so a
// large version's runs in the jobs process, which reads both texts from the
// repo itself; a small one's runs where the commit does.

import { LIBRARY_BLOCK_ID, LIBRARY_DIR, changedSections, scanFile } from '@aleph/org'
import { createGit } from './git.js'

/** A file a version changed: its blob before and after, null where the version has none. */
export interface ScanFile {
  path: string
  before: string | null
  after: string | null
}

export interface ScanJob {
  kind: 'scan'
  /** The bundled git, and the workspace's repo. */
  gitPath: string
  repo: string
  files: ScanFile[]
}

/** What a file's change changed: its node, the blocks that read differently, and the pages above them. */
export interface Scanned {
  path: string
  node: string
  blocks: string[]
  pages: string[]
}

/** The files a job reads in one call of git. */
const BATCH = 16

/** `cat-file --batch`'s answer as each blob's text, by its id: each header names its size in bytes. */
export function parseBatch(out: string): Map<string, string> {
  const bytes = Buffer.from(out, 'utf8')
  const texts = new Map<string, string>()
  let at = 0
  while (at < bytes.length) {
    const eol = bytes.indexOf(10, at)
    if (eol === -1) break
    const [id, type, size] = bytes.toString('utf8', at, eol).split(' ')
    at = eol + 1
    if (type !== 'blob' || size === undefined) continue
    const end = at + Number(size)
    texts.set(id!, bytes.toString('utf8', at, end))
    at = end + 1
  }
  return texts
}

/** Each of `files` scanned, its texts read from `texts` by blob. */
export function scanChanged(files: readonly ScanFile[], texts: ReadonlyMap<string, string>): Scanned[] {
  return files.map(file => {
    const parent = file.path.startsWith(`${LIBRARY_DIR}/`) ? LIBRARY_BLOCK_ID : ''
    const a = scanFile(file.before === null ? '' : (texts.get(file.before) ?? ''), parent)
    const b = scanFile(file.after === null ? '' : (texts.get(file.after) ?? ''), parent)
    const c = changedSections(a.sections, b.sections)
    return { path: file.path, node: b.node !== '' ? b.node : a.node, blocks: [...c.blocks], pages: [...c.pages] }
  })
}

/** The job: a few files a call of git, so it holds a few texts at a time. */
export function runVersionScan(job: ScanJob): Scanned[] {
  const git = createGit(job.gitPath, job.repo)
  const out: Scanned[] = []
  for (let at = 0; at < job.files.length; at += BATCH) {
    const files = job.files.slice(at, at + BATCH)
    const ids = [...new Set(files.flatMap(f => [f.before, f.after]).filter((id): id is string => id !== null))]
    const texts = ids.length === 0 ? new Map<string, string>() : parseBatch(git.runSync(['cat-file', '--batch'], `${ids.join('\n')}\n`))
    out.push(...scanChanged(files, texts))
  }
  return out
}
