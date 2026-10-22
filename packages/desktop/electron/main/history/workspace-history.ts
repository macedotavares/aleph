// A workspace's history: every version of its org file, kept in a git repo
// of Aleph's own (H1, docs/plans/history.md), with a copy the workspace
// folder carries (V2, docs/plans/v2-self-contained-workspace.md).
//
//   <userData>/workspaces/<key>/history.git   bare, one branch, one file per tree
//   <folder>/.aleph/history.bundle            a git bundle of every ref in it
//
// Aleph commits the text it holds in memory through git's plumbing
// (`hash-object`, `mktree`, `commit-tree`, `update-ref`), so git never reads
// or writes the workspace folder. A text whose blob is HEAD's makes no
// commit. Each commit's message names its writer, the build, the blocks
// whose own lines or child list changed (`Blocks:`) and every page above
// them (`Pages:`), so a node's versions are one `git log --grep`.
//
// Commits during the session run in child processes, one at a time, in the
// order they were asked for; at quit and at a switch every one still waiting
// runs while the process waits, in the same order. Each ends in a
// compare-and-swap of the branch, so a commit that lost a race to a newer
// one is dropped, never written over it.
// History never holds up a save: a failure is logged, and the next commit
// point tries again.
//
// The bundle is how the versions move with the folder: to a new Mac, to a
// moved folder's new key, into a zip. The open reads it in before anything
// is committed, and a repo that lacks its versions fetches them: the branch
// moves forward when the bundle's descends from it, and a line that has
// diverged is kept under a ref of its own, which every later bundle
// carries. It is written at close, after the last commit, and on the
// session's timer, built in app data and renamed in, since `git bundle
// create` takes a lock beside its output. A write is skipped when the refs
// are the ones last bundled, and while the folder's bundle holds versions
// the repo couldn't read in: writing over it would lose them.

import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { auditScope } from '../audit.js'
import { dirname, join } from 'node:path'
import { changedSections, scanSections, type Sections } from '@aleph/org'
import { SETTINGS_DIR } from '../workspace-settings.js'
import { createGit, type Git } from './git.js'

export const HISTORY_REPO = 'history.git'
const BRANCH = 'refs/heads/main'
const NO_COMMIT = '0'.repeat(40)
/** A line of versions from the bundle that diverged from the branch: one ref each, named by its last commit. */
const KEPT = 'refs/kept/'
/**
 * Where a bundle is built in app data. Close builds under a name of its
 * own: a background write it stops may still hold its lock for a moment.
 */
const BUILD = { background: 'history-background.bundle', close: 'history-close.bundle' }
/**
 * Where a commit's text waits for `hash-object`, in app data, one a driver
 * as the bundle's builds: a background commit still running when close
 * commits reads its own text.
 */
const TEXT = { background: 'history-background.org', close: 'history-close.org' }

import type { HistoryWriter } from '@aleph/shared'
export type { HistoryWriter }

/** The workspace folder's copy of its history. */
export function historyBundlePath(workspaceDir: string): string {
  return join(workspaceDir, SETTINGS_DIR, 'history.bundle')
}

export interface HistoryOptions {
  /** The bundled git. */
  gitPath: string
  /** The workspace's index folder in app data; the repo is `history.git` in it. */
  dir: string
  /** The org file's name: the one file each version holds. */
  fileName: string
  /** This build (`buildStamp`), named in every commit. */
  build: string
  /**
   * The workspace folder's copy of the history (`historyBundlePath`): read
   * in at open, written at close and by `bundle()`. None is kept without it.
   */
  bundle?: string
  now?: () => number
}

/** A version, as the log reads it back. */
export interface HistoryEntry {
  commit: string
  /** When it was committed, in ms. */
  at: number
  writer: HistoryWriter
  /** Blocks whose own lines or child list changed; null for the first version. */
  blocks: string[] | null
  /** Pages above them. */
  pages: string[]
}

/** Past this many loose objects (three a commit), the repo is packed. */
const LOOSE_OBJECTS = 60
/** Or past this many KiB of them: a large file's versions are big until packed. */
const LOOSE_KIB = 32 * 1024

/** The commit as the generator asks for it: a git command and its input. */
interface GitCall {
  args: string[]
  input?: string
  /** The commit's date, in ms: when its text was saved. */
  date?: number
}

interface Committed {
  commit: string
  blob: string
  scan: Sections
}

/** A commit asked for and not done yet. */
interface Waiting {
  text: string
  writer: HistoryWriter
  at: number
  done: boolean
}

/** The folder's bundle as this session last read it in or wrote it. */
interface Bundled {
  /** Its refs, a `<commit> <ref>` line each, sorted. */
  refs: string
  /** Its file's size and time, null when there was none: another Mac's write changes it. */
  stamp: string | null
}

function message(writer: HistoryWriter, build: string, first: boolean, blocks: Set<string>, pages: Set<string>): string {
  const n = blocks.size
  const summary = first
    ? 'History starts'
    : writer === 'outside'
      ? `An edit outside Aleph: ${n} ${n === 1 ? 'block' : 'blocks'}`
      : writer === 'phone'
        ? `Captured on the phone: ${n} ${n === 1 ? 'block' : 'blocks'}`
        : n === 0
          ? 'The file changed'
          : `${n} ${n === 1 ? 'block' : 'blocks'} changed`
  const lines = [summary, '', `Writer: ${writer}`, `Build: ${build}`]
  if (!first) {
    if (n > 0) lines.push(`Blocks: ${[...blocks].join(' ')}`)
    if (pages.size > 0) lines.push(`Pages: ${[...pages].join(' ')}`)
  }
  return `${lines.join('\n')}\n`
}

/** A text's blob id, as `git hash-object` names it in the repo's SHA-1. */
function blobId(text: string): string {
  return createHash('sha1').update(`blob ${Buffer.byteLength(text, 'utf8')}\0`).update(text, 'utf8').digest('hex')
}

/** Read a commit's message back into its writer and lists. */
export function parseEntry(commit: string, at: number, body: string): HistoryEntry {
  const field = (name: string) => {
    const line = body.split('\n').find(l => l.startsWith(`${name}: `))
    return line === undefined ? null : line.slice(name.length + 2)
  }
  const first = body.startsWith('History starts')
  const named = field('Writer')
  const writer: HistoryWriter = named === 'outside' || named === 'phone' ? named : 'aleph'
  const list = (name: string) => (field(name) ?? '').split(' ').filter(s => s !== '')
  return { commit, at, writer, blocks: first ? null : list('Blocks'), pages: first ? [] : list('Pages') }
}

export class WorkspaceHistory {
  private readonly git: Git
  /** Upkeep's own runner, and the background bundle's: close stops them, never a commit. */
  private readonly upkeepGit: Git
  private readonly opts: HistoryOptions
  private readonly now: () => number
  /** HEAD as this session last committed it, with the scan of its text. */
  private head: Committed | null = null
  /** The commits asked for, run one after another. */
  private chain: Promise<void> = Promise.resolve()
  /** Those not done yet, which close commits while the process waits. */
  private waiting: Waiting[] = []
  /** The last text a save wrote, not committed yet. */
  private pending: string | null = null
  private pendingSince: number | null = null
  private closed = false
  /** The folder's bundle as last read in or written; null until its versions are read in. */
  private bundled: Bundled | null = null
  private bundleTimer: NodeJS.Timeout | null = null
  /**
   * The open moved the branch to the folder's bundle's (a new Mac, a moved
   * folder, another Mac's versions): the last version was written
   * elsewhere, so a file that differs from it changed outside Aleph.
   */
  fromBundle = false

  private constructor(git: Git, opts: HistoryOptions) {
    this.git = git
    this.upkeepGit = createGit(opts.gitPath, join(opts.dir, HISTORY_REPO))
    this.opts = opts
    this.now = opts.now ?? Date.now
  }

  /**
   * Open the workspace's history, made if it is new, with the folder's
   * bundle read in; null when git can't run.
   */
  static open(opts: HistoryOptions): WorkspaceHistory | null {
    const repo = join(opts.dir, HISTORY_REPO)
    const git = createGit(opts.gitPath, repo)
    try {
      if (!existsSync(join(repo, 'HEAD'))) {
        git.runSync(['init', '--bare', '--quiet', '--template=', '--initial-branch=main'])
        // Aleph packs the repo itself, off the main process.
        git.runSync(['config', 'gc.auto', '0'])
      }
    } catch (err) {
      console.error('[history] git did not start; no history is kept this session:', err)
      return null
    }
    const history = new WorkspaceHistory(git, opts)
    if (opts.bundle !== undefined) {
      try {
        history.fromBundle = history.driveSync(history.readBundle(opts.bundle))
      } catch (err) {
        console.error('[history] the folder’s copy of the history could not be read in; it is not written over:', err)
      }
    }
    return history
  }

  /** The text a save wrote. It is committed at the next commit point. */
  saved(text: string): void {
    this.pending = text
    this.pendingSince ??= this.now()
  }

  /** How long the pending text has waited, in ms; 0 when there is none. */
  pendingFor(): number {
    return this.pendingSince === null ? 0 : this.now() - this.pendingSince
  }

  /** Commit the pending text, in the background. */
  commitPending(): void {
    const text = this.takePending()
    if (text !== null) this.record(text, 'aleph')
  }

  /** Commit `text` as `writer`, in the background, after what was asked before. */
  record(text: string, writer: HistoryWriter): void {
    if (this.closed) return
    const item: Waiting = { text, writer, at: this.now(), done: false }
    this.waiting.push(item)
    this.chain = this.chain
      .then(() => auditScope('history-commit', async () => {
        if (this.closed || item.done) return
        try {
          const made = await this.drive(this.plan(text, writer, item.at, join(this.opts.dir, TEXT.background)))
          if (made !== null) await this.upkeep()
        } finally {
          item.done = true
          this.waiting = this.waiting.filter(w => w !== item)
        }
      }))
      .catch(err => {
        // A commit close made while this one ran wins the race: no loss.
        if (!this.closed) console.error('[history] a version was not kept:', err)
      })
  }

  /**
   * Commit `text` as `writer` now, holding the process: at quit and at a
   * switch, and for an outside edit settled then. A background commit still
   * running is left to lose its race.
   */
  recordSync(text: string, writer: HistoryWriter, at = this.now()): void {
    if (this.closed) return
    // What was asked before goes first.
    this.drainSync()
    this.commitSync(text, writer, at)
  }

  private commitSync(text: string, writer: HistoryWriter, at: number): void {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        this.driveSync(this.plan(text, writer, at, join(this.opts.dir, TEXT.close)))
        return
      } catch (err) {
        // A background commit moved the branch first: plan again from it.
        this.head = null
        if (attempt === 1) console.error('[history] a version was not kept:', err)
      }
    }
  }

  /** Commit what is waiting and what is pending now, holding the process. */
  flushSync(): void {
    if (this.closed) return
    this.drainSync()
    const text = this.takePending()
    if (text !== null) this.commitSync(text, 'aleph', this.now())
  }

  /** Write the folder's bundle in the background, after the commits asked for so far. */
  bundle(): void {
    const path = this.opts.bundle
    if (this.closed || path === undefined) return
    this.chain = this.chain
      .then(() => this.drive(this.writeBundle(path, join(this.opts.dir, BUILD.background)), this.upkeepGit))
      .catch(err => {
        if (!this.closed) console.error('[history] the folder’s copy of the history was not written:', err)
      })
  }

  /** Write the folder's bundle every `ms`, in the background, until close. */
  bundleEvery(ms: number): void {
    if (this.closed || this.opts.bundle === undefined) return
    if (this.bundleTimer !== null) clearInterval(this.bundleTimer)
    this.bundleTimer = setInterval(() => auditScope('history-bundle', () => this.bundle()), ms)
    this.bundleTimer.unref()
  }

  /**
   * Flush, write the folder's bundle, and stop: no more commits, and a
   * repack or a background bundle in progress is stopped.
   */
  close(): void {
    if (this.closed) return
    if (this.bundleTimer !== null) clearInterval(this.bundleTimer)
    this.bundleTimer = null
    this.upkeepGit.stopAll()
    this.flushSync()
    // After the last commit, while the process waits.
    if (this.opts.bundle !== undefined) {
      try {
        this.driveSync(this.writeBundle(this.opts.bundle, join(this.opts.dir, BUILD.close)))
      } catch (err) {
        console.error('[history] the folder’s copy of the history was not written:', err)
      }
    }
    this.closed = true
  }

  /** The background commits not done yet, made now, in their order. */
  private drainSync(): void {
    const waiting = this.waiting
    this.waiting = []
    for (const item of waiting) {
      if (item.done) continue
      item.done = true
      this.commitSync(item.text, item.writer, item.at)
    }
  }

  /** Every commit that names `blockId`, newest first, and the first version. */
  async versionsOf(blockId: string): Promise<HistoryEntry[]> {
    return (await this.versionsOfMany([blockId])).get(blockId) ?? []
  }

  /**
   * Each block's versions, as `versionsOf` gives them, in one read of the
   * log for all of them: the Trash asks for every block it holds at once
   * (review, 2026-10-09; a log per block took seconds on a long list).
   */
  async versionsOfMany(blockIds: readonly string[]): Promise<Map<string, HistoryEntry[]>> {
    const out = new Map<string, HistoryEntry[]>()
    if (blockIds.length === 0) return out
    await this.chain
    // Several --grep patterns match any of them.
    const log = await this.git.run([
      'log',
      '--format=%H%x1f%ct%x1f%B%x1e',
      '--fixed-strings',
      ...blockIds.map(id => `--grep=${id}`),
      BRANCH,
    ])
    const entries = parseLog(log)
    const root = await this.rootEntries()
    for (const id of blockIds) {
      // What the one-id grep matched: the message names the block, or a
      // page above it.
      const own = entries.filter(e => e.blocks === null || e.blocks.includes(id) || e.pages.includes(id))
      for (const r of root) if (!own.some(e => e.commit === r.commit)) own.push(r)
      out.set(id, own)
    }
    return out
  }

  /** The first version, which every block's versions end with. Read once. */
  private rootPromise: Promise<HistoryEntry[]> | null = null
  private rootEntries(): Promise<HistoryEntry[]> {
    this.rootPromise ??= this.git
      .run(['log', '--format=%H%x1f%ct%x1f%B%x1e', '--max-parents=0', BRANCH])
      .then(parseLog)
    return this.rootPromise
  }

  /** The file's text at `commit`. */
  async textAt(commit: string): Promise<string> {
    return this.git.run(['cat-file', 'blob', `${commit}:${this.opts.fileName}`]).catch(async () => {
      // A version from before the file was renamed holds it under its old name.
      const tree = await this.git.run(['ls-tree', commit])
      const blob = /blob ([0-9a-f]{40})\t/.exec(tree)?.[1]
      if (blob === undefined) throw new Error(`no file in ${commit}`)
      return this.git.run(['cat-file', 'blob', blob])
    })
  }

  /** The version before `commit`, or null for the first. */
  async parentOf(commit: string): Promise<string | null> {
    const out = await this.git.run(['rev-list', '--parents', '-n', '1', commit])
    return out.trim().split(' ')[1] ?? null
  }

  /** Wait for the commits asked for so far: tests, and H2's reads. */
  settled(): Promise<void> {
    return this.chain
  }

  private takePending(): string | null {
    const text = this.pending
    this.pending = null
    this.pendingSince = null
    return text
  }

  /**
   * One commit, as the git commands it takes. Driven in the background or
   * holding the process; the answers are git's output. Returns null when the
   * text is HEAD's already.
   *
   * git reads the text from `textFile`. Fed through a pipe, it waited on the
   * event loop for each chunk, behind the snapshot's queries: 147 s at
   * 100,000 blocks for git's 0.4 s (E1, docs/efficiency-audit.md).
   */
  private *plan(text: string, writer: HistoryWriter, at: number, textFile: string): Generator<GitCall, Committed | null, string> {
    // The blob's id, worked out here: a text HEAD holds already, as at every
    // open, is neither written nor handed to git.
    const id = blobId(text)
    const head = (yield { args: ['for-each-ref', '--format=%(objectname)', BRANCH] }).trim()
    let before: Sections | null = null
    let headBlob: string | undefined
    if (head !== '') {
      if (this.head?.commit === head) {
        headBlob = this.head.blob
        if (headBlob === id) return null
        before = this.head.scan
      } else {
        const listing = yield { args: ['ls-tree', head] }
        headBlob = /blob ([0-9a-f]{40})\t/.exec(listing)?.[1]
        if (headBlob === id) {
          this.head = { commit: head, blob: id, scan: scanSections(text) }
          return null
        }
        before = scanSections(headBlob === undefined ? '' : yield { args: ['cat-file', 'blob', headBlob] })
      }
    }
    writeFileSync(textFile, text)
    let blob: string
    try {
      blob = (yield { args: ['hash-object', '-w', '--no-filters', '--', textFile] }).trim()
    } finally {
      rmSync(textFile, { force: true })
    }
    if (blob === headBlob) return null
    const after = scanSections(text)
    const changes = before === null ? { blocks: new Set<string>(), pages: new Set<string>() } : changedSections(before, after)
    const tree = (yield { args: ['mktree'], input: `100644 blob ${blob}\t${this.opts.fileName}\n` }).trim()
    const msg = message(writer, this.opts.build, head === '', changes.blocks, changes.pages)
    const commit = (
      yield { args: ['commit-tree', tree, ...(head === '' ? [] : ['-p', head]), '-F', '-'], input: msg, date: at }
    ).trim()
    yield { args: ['update-ref', BRANCH, commit, head === '' ? NO_COMMIT : head] }
    const done = { commit, blob, scan: after }
    this.head = done
    return done
  }

  /**
   * Read in the versions the folder's bundle holds and the repo lacks: the
   * branch moves forward to the bundle's when it descends from it, and a
   * line that has diverged is kept under a ref of its own. Returns whether
   * the branch moved.
   */
  private *readBundle(path: string): Generator<GitCall, boolean, string> {
    const stamp = stampOf(path)
    if (stamp === null) {
      this.bundled = { refs: '', stamp: null }
      return false
    }
    const refs = refLines(yield { args: ['bundle', 'list-heads', path] })
    const heads = refs.map(line => line.split(' ') as [commit: string, ref: string])
    // The branch first, so the other lines are measured against where it lands.
    heads.sort(([, a], [, b]) => Number(b === BRANCH) - Number(a === BRANCH))
    let moved = false
    if (heads.length > 0 && !(yield* this.reaches(heads.map(([commit]) => commit)))) {
      // The objects alone: each line's ref is placed below.
      const quietly = ['--quiet', '--no-tags', '--no-write-fetch-head', '--no-auto-maintenance']
      yield { args: ['fetch', ...quietly, path, ...heads.map(([, ref]) => ref)] }
      let main = (yield { args: ['for-each-ref', '--format=%(objectname)', BRANCH] }).trim()
      for (const [commit, ref] of heads) {
        if (main !== '' && (yield* this.holds(main, commit))) continue
        if (ref === BRANCH && (main === '' || (yield* this.holds(commit, main)))) {
          yield { args: ['update-ref', BRANCH, commit, main === '' ? NO_COMMIT : main] }
          main = commit
          moved = true
          continue
        }
        yield { args: ['update-ref', `${KEPT}${commit}`, commit] }
        console.log(`[history] a line in the folder’s copy diverged from this history; kept as ${KEPT}${commit}`)
      }
      if (moved) console.log('[history] the versions in the folder’s copy of the history came in')
    }
    this.bundled = { refs: refs.join('\n'), stamp }
    return moved
  }

  /** Whether the repo's refs reach every one of `commits`; not when it lacks one. */
  private *reaches(commits: readonly string[]): Generator<GitCall, boolean, string> {
    try {
      return (yield { args: ['rev-list', '-n', '1', ...commits, '--not', '--all'] }).trim() === ''
    } catch {
      // A commit the repo has never had.
      return false
    }
  }

  /** Whether `commit` is `tip` or one of its ancestors. */
  private *holds(tip: string, commit: string): Generator<GitCall, boolean, string> {
    return (yield { args: ['rev-list', '-n', '1', commit, '--not', tip] }).trim() === ''
  }

  /**
   * Write the folder's bundle: built at `build`, in app data, then renamed
   * in. A bundle another Mac wrote since is read in first; the write is
   * skipped when the refs are the ones last bundled.
   */
  private *writeBundle(path: string, build: string): Generator<GitCall, void, string> {
    if (this.bundled === null || stampOf(path) !== this.bundled.stamp) {
      try {
        yield* this.readBundle(path)
      } catch (err) {
        console.error('[history] the folder’s copy of the history could not be read in; it is not written over:', err)
        return
      }
    }
    const refs = refLines(yield { args: ['for-each-ref', '--format=%(objectname) %(refname)'] }).join('\n')
    if (refs === this.bundled?.refs) return
    // Left by a write that was stopped before it could let it go.
    rmSync(`${build}.lock`, { force: true })
    yield { args: ['bundle', 'create', '--quiet', build, '--all'] }
    try {
      // A background write close overtook leaves close's in place.
      if (!this.closed) moveInto(build, path)
    } finally {
      rmSync(build, { force: true })
    }
    this.bundled = { refs, stamp: stampOf(path) }
  }

  /**
   * Run `plan`'s git calls in the background. A failed call is thrown into
   * the plan, which may expect it; after close, the plan stops.
   */
  private async drive<T>(plan: Generator<GitCall, T, string>, git: Git = this.git): Promise<T> {
    let step = plan.next()
    while (!step.done) {
      if (this.closed) throw new Error('the history was closed')
      const { args, input, date } = step.value
      let out: string
      try {
        out = await git.run(args, input, date)
      } catch (err) {
        step = plan.throw(err)
        continue
      }
      step = plan.next(out)
    }
    return step.value
  }

  /** The same, holding the process: at open, at a switch and at quit. */
  private driveSync<T>(plan: Generator<GitCall, T, string>): T {
    let step = plan.next()
    while (!step.done) {
      const { args, input, date } = step.value
      let out: string
      try {
        out = this.git.runSync(args, input, date)
      } catch (err) {
        step = plan.throw(err)
        continue
      }
      step = plan.next(out)
    }
    return step.value
  }

  /** Pack the loose versions once they pass the thresholds. */
  private async upkeep(): Promise<void> {
    const counts = await this.git.run(['count-objects', '-v'])
    const read = (name: string) => Number(new RegExp(`^${name}: (\\d+)`, 'm').exec(counts)?.[1] ?? 0)
    if (read('count') < LOOSE_OBJECTS && read('size') < LOOSE_KIB) return
    const start = this.now()
    await this.upkeepGit.run(['repack', '-a', '-d', '-q'])
    await this.upkeepGit.run(['prune', '--expire=now'])
    console.log(`[history] packed in ${this.now() - start} ms`)
  }
}

function parseLog(out: string): HistoryEntry[] {
  return out
    .split('\x1e')
    .map(r => r.replace(/^\n/, ''))
    .filter(r => r !== '')
    .map(r => {
      const [commit, ct, body] = r.split('\x1f')
      return parseEntry(commit!, Number(ct) * 1000, body ?? '')
    })
}

/** Refs as `bundle list-heads` and `for-each-ref` print them, `<commit> <ref>` a line: HEAD left out, sorted. */
function refLines(out: string): string[] {
  return out
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '' && !line.endsWith(' HEAD'))
    .sort()
}

/** A file's size and time, to notice it changed; null when there is none. */
function stampOf(path: string): string | null {
  const stat = statSync(path, { throwIfNoEntry: false })
  return stat === undefined ? null : `${stat.size}:${stat.mtimeMs}`
}

/**
 * Rename `from` over `to`, making `to`'s folder when it is new, though
 * never the workspace folder above it. Across two volumes, a copy beside
 * `to` is renamed over it.
 */
function moveInto(from: string, to: string): void {
  if (!existsSync(dirname(to))) mkdirSync(dirname(to))
  try {
    renameSync(from, to)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err
    const copy = `${to}.tmp`
    try {
      copyFileSync(from, copy)
      renameSync(copy, to)
    } finally {
      rmSync(copy, { force: true })
    }
  }
}
