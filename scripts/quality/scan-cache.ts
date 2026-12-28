// The scan's facts for many files at once, kept between runs. Parsing every
// TypeScript file of the repository took 7.4 of the ratchet's 7.6 s on a busy
// Mac (3,056 files, 2026-12-28), past the 8 s the session's scoreboard waits for.
// A file's facts depend only on its record (path, package, kind), its text, the
// scanner's own code and TypeScript's version, so they are kept under a hash of
// the first two, in a cache that the last two name: a change to either scanner
// file or to TypeScript empties it. Only the files whose text changed are parsed
// again. A cache that can't be read is ignored, and one that can't be written
// is skipped: the facts are the same either way, only slower.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { readSource, type RepoFile } from './files'
import { scanFile, type FileFacts } from './scan'

/** Where a checkout keeps it, beside the other tools' caches. */
export const CACHE = 'node_modules/.cache/aleph-scan.json'

interface Cache {
  scanner: string
  facts: Record<string, FileFacts>
}

/** What every file's facts depend on beyond the file: this folder's scanner and classifier, and TypeScript. */
export function scannerKey(): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const h = createHash('sha1')
  for (const f of ['scan.ts', 'files.ts']) h.update(fs.readFileSync(path.join(here, f)))
  return h.update(ts.version).digest('hex')
}

export interface ScanOptions {
  /** The cache file; `CACHE` under `root` when left out. */
  cache?: string
  /** The scanner's key; `scannerKey()` when left out. */
  scanner?: string
  /** The scan of one file; `scanFile` when left out. */
  scan?: (root: string, file: RepoFile) => FileFacts
}

/** The facts of each file under `root`, in order: from the cache when its text is unchanged, else scanned. */
export function scanFiles(root: string, files: RepoFile[], options: ScanOptions = {}): FileFacts[] {
  const cacheFile = options.cache ?? path.join(root, CACHE)
  const scanner = options.scanner ?? scannerKey()
  const scan = options.scan ?? scanFile
  let held: Record<string, FileFacts> = {}
  try {
    const read = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Cache
    if (read.scanner === scanner && typeof read.facts === 'object') held = read.facts
  } catch {
    // why: no cache yet, or one cut short: every file is scanned
  }
  const kept: Record<string, FileFacts> = {}
  let changed = false
  const out = files.map((file) => {
    const id = createHash('sha1').update(JSON.stringify(file)).update('\0').update(readSource(root, file.path)).digest('hex')
    let facts = held[id]
    if (facts === undefined) {
      facts = scan(root, file)
      changed = true
    }
    kept[id] = facts
    return facts
  })
  if (changed || Object.keys(held).length !== Object.keys(kept).length) {
    // why: written beside it and renamed, so a run reading it meanwhile sees the old cache or the new one whole
    const temp = `${cacheFile}.${process.pid}`
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
      fs.writeFileSync(temp, JSON.stringify({ scanner, facts: kept } satisfies Cache))
      fs.renameSync(temp, cacheFile)
    } catch {
      // why: a read-only checkout keeps no cache; the next run scans again
      fs.rmSync(temp, { force: true })
    }
  }
  return out
}
