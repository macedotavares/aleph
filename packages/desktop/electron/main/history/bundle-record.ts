// What a session knows of each month's bundle in the folder's copy of the
// history (V2, EA12d, `./workspace-history.ts`), and where the bundle stands
// while a sync service keeps it online only (#1421,
// docs/plans/files-kept-online-only.md).
//
// git reads a bundle in a process of its own. One kept online only would be
// downloaded by that read, for as long as it takes, so it is asked for and
// left out until it is down. Meanwhile:
//
// - this month's is written neither over nor beside it (`bundleMayBeWritten`);
// - an earlier month's this computer never read in holds this month's back,
//   which would repeat every version that month holds;
// - one read in already, and only gone online since, holds nothing back and
//   is not asked for: the repo has its versions, and nothing writes it again.
//
// A bundle a service Aleph can't ask keeps (Nextcloud, ownCloud) may never
// come, so an earlier month's holds nothing back.
//
// The bundles read in or written are listed in the repo they went into, with
// each one's refs, size and time (#1423), so a new session runs no git for
// those as listed, and one gone online only since is as this session's own.
// The list is derived: without one that reads, every bundle is read in once.
// It says nothing of a bundle that changed since, here or online only.

import { readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ONLINE_ONLY_CODE, placeholderByCode, placeholderOfEntry, wallTime } from '@aleph/shared'
import { askAway, whereFileIs, type OrgFileStamp } from '../workspace-folder.js'
import { SETTINGS_DIR } from '../workspace-settings.js'

/** The workspace folder's copy of its history: a bundle a month. */
export function historyBundleDir(workspaceDir: string): string {
  return join(workspaceDir, SETTINGS_DIR, 'history')
}

/** The bundle a write at `ms` builds: its month's, in `zone`. */
export function monthBundle(ms: number, zone: string): string {
  const { y, m } = wallTime(ms, zone)
  return `${y}-${String(m).padStart(2, '0')}.bundle`
}

/** A month's bundle as this computer last read it in or wrote it. */
interface Bundled {
  /** Its refs, a `<commit> <ref>` line each, sorted. */
  refs: string
  /** Its file's size and time: another Mac's write changes it. Null for one never looked into. */
  stamp: OrgFileStamp | null
  /** Whether the repo holds its versions: a bundle read in or written. */
  read: boolean
  /** Kept online only and asked for: what needs it goes on once it is down. */
  waits?: true
}

/** The bundles by name. */
export type BundleRecord = Map<string, Bundled>

const BUNDLE_NAME = /^\d{4}-\d{2}\.bundle$/u

/** The month bundles in `dir` (`historyBundleDir`), by name, in the order they are read: one a sync service's placeholder stands for among them. */
export function historyBundles(dir: string): string[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch (err) {
    // why: a folder with no history copy yet has no bundles; any other failure is printed, since the versions it holds go unread.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[history] the folder’s copy of the history could not be listed:', err)
    return []
  }
  return [...new Set(names.map((name) => placeholderOfEntry(name)?.name ?? name))].filter((name) => BUNDLE_NAME.test(name)).sort()
}

/** The list's name in the repo, beside git's own files, none of which is called so. */
const BUNDLE_LIST = 'aleph-bundles.json'

/** A bundle as the list holds it: its refs a line each, as `Bundled`'s, and its file's size and time. */
interface Listed {
  refs: string
  size: number
  mtimeMs: number
}

function isListed(raw: unknown): raw is Listed {
  const b = raw as Partial<Listed> | null
  return typeof b === 'object' && b !== null && typeof b.refs === 'string' && typeof b.size === 'number' && typeof b.mtimeMs === 'number'
}

/**
 * The bundles of `dir` that the repo at `repo` lists as read in and that
 * nothing says have changed: at the size and time listed, or under a
 * placeholder, which tells neither. Any other is as one never seen.
 */
export function listedBundles(repo: string, dir: string): BundleRecord {
  const record: BundleRecord = new Map()
  try {
    for (const [name, listed] of Object.entries(JSON.parse(readFileSync(join(repo, BUNDLE_LIST), 'utf8')) as Record<string, unknown>)) {
      if (!BUNDLE_NAME.test(name) || !isListed(listed)) continue
      const stamp = { size: listed.size, mtimeMs: listed.mtimeMs }
      const place = whereFileIs(join(dir, name), stamp)
      if (place.kind === 'here' ? place.asRecorded === true : place.kind === 'away' && place.stamp === null)
        record.set(name, { refs: listed.refs, stamp, read: true })
    }
  } catch {
    // why: a repo from before the list has none, and one that doesn't read vouches for nothing: every bundle is read in, once.
    record.clear()
  }
  return record
}

/** Keep the list of the bundles in `record` whose versions the repo at `repo` holds, over the last one. */
export function keepBundleList(repo: string, record: BundleRecord): void {
  const list: Record<string, Listed> = {}
  for (const [name, { refs, stamp, read }] of record) if (read && stamp !== null) list[name] = { refs, size: stamp.size, mtimeMs: stamp.mtimeMs }
  const file = join(repo, BUNDLE_LIST)
  try {
    writeFileSync(`${file}.tmp`, `${JSON.stringify(list)}\n`)
    renameSync(`${file}.tmp`, file)
  } catch (err) {
    console.error('[history] the list of the folder’s bundles was not kept; the next session reads them in again:', err)
  }
}

/** The commits the refs of the bundles in `record` name. */
export function bundleCommits(record: BundleRecord): string[] {
  return [...record.values()].flatMap(({ refs }) => (refs === '' ? [] : refs.split('\n').map((line) => line.slice(0, line.indexOf(' ')))))
}

/** The size and time of the bundle built at `file`, which a rename into the folder keeps: read off the folder after it, they could be another computer's bundle's. */
export function builtStamp(file: string): OrgFileStamp {
  const { size, mtimeMs } = statSync(file)
  return { size, mtimeMs }
}

/** Whether two looks found the same file. */
export const sameStamp = (a: OrgFileStamp | null | undefined, b: OrgFileStamp): boolean => a?.size === b.size && a.mtimeMs === b.mtimeMs

/** `name` kept online only with `code`, asked for, and waited for where its service can be asked. */
function awaited(record: BundleRecord, file: string, name: string, code: string): void {
  askAway(file, code)
  const was = record.get(name) ?? { refs: '', stamp: null, read: false }
  const comes = code === ONLINE_ONLY_CODE || placeholderByCode(code)?.asks === true
  record.set(name, comes ? { ...was, waits: true } : was)
}

/**
 * A look at the bundles of `dir`: each one here that is new to `record` or
 * not as it says, with its stamp, in name order. Those gone leave the
 * record, and those kept online only are asked for, unless this session read
 * them in and nothing says they changed.
 */
export function newBundles(dir: string, record: BundleRecord): Array<{ name: string; stamp: OrgFileStamp }> {
  const names = historyBundles(dir)
  for (const name of record.keys()) if (!names.includes(name)) record.delete(name)
  return names.flatMap((name) => {
    const stamp = newStamp(join(dir, name), name, record)
    return stamp === null ? [] : [{ name, stamp }]
  })
}

/** The stamp of the bundle `name` when it is here and not as `record` says; else null, with what keeps it from being read noted. */
function newStamp(file: string, name: string, record: BundleRecord): OrgFileStamp | null {
  const was = record.get(name)
  const place = whereFileIs(file, was?.read === true ? was.stamp : null)
  if (place.kind === 'here') return place.asRecorded === true ? null : place.stamp
  if (place.kind === 'away' && (was?.read !== true || place.stamp !== null)) awaited(record, file, name, place.code)
  if (place.kind === 'unreadable' && was?.read !== false) {
    record.set(name, { refs: '', stamp: null, read: false })
    console.error(`[history] ${name} in the folder’s copy of the history could not be read in; it is not written over:`, place.error)
  }
  return null
}

/** Whether a bundle never read in is on its way, one before the month `name` where it is given. */
export function bundlesWait(record: BundleRecord | null, name?: string): boolean {
  return [...(record ?? [])].some(([other, b]) => b.waits === true && !b.read && (name === undefined || other < name))
}

/** Whether the bundle `name` may be written now: not while it is kept online only itself, when it is asked for, or while an earlier month's that was never read in is on its way. */
export function bundleMayBeWritten(dir: string, record: BundleRecord, name: string): boolean {
  if (record.get(name)?.read === false || bundlesWait(record, name)) return false
  const file = join(dir, name)
  const place = whereFileIs(file)
  if (place.kind !== 'away') return true
  awaited(record, file, name, place.code)
  return false
}

/** Whether a bundle that was waited for is down. One that isn't is asked for again, as often as any file is. */
export function bundlesArrived(dir: string, record: BundleRecord | null): boolean {
  let arrived = false
  for (const [name, b] of record ?? []) {
    if (b.waits !== true) continue
    const file = join(dir, name)
    const place = whereFileIs(file)
    if (place.kind === 'away') askAway(file, place.code)
    else {
      delete b.waits
      arrived = true
    }
  }
  return arrived
}
