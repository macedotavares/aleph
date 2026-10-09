// A workspace's history: every version of its org file, kept in a git repo
// of Aleph's own (H1, docs/plans/history.md).
//
//   <userData>/workspaces/<key>/history.git   bare, one branch, one file per tree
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

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { changedSections, scanSections, type Sections } from '@aleph/org'
import { createGit, type Git } from './git.js'

export const HISTORY_REPO = 'history.git'
const BRANCH = 'refs/heads/main'
const NO_COMMIT = '0'.repeat(40)

import type { HistoryWriter } from '@aleph/shared'
export type { HistoryWriter }

export interface HistoryOptions {
  /** The bundled git. */
  gitPath: string
  /** The workspace's index folder in app data; the repo is `history.git` in it. */
  dir: string
  /** The org file's name: the one file each version holds. */
  fileName: string
  /** This build (`buildStamp`), named in every commit. */
  build: string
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

/** Git's id for a blob holding `text`, computed here to compare without git. */
export function blobId(text: string): string {
  const bytes = Buffer.from(text, 'utf8')
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}

function message(writer: HistoryWriter, build: string, first: boolean, blocks: Set<string>, pages: Set<string>): string {
  const n = blocks.size
  const summary = first
    ? 'History starts'
    : writer === 'outside'
      ? `An edit outside Aleph: ${n} ${n === 1 ? 'block' : 'blocks'}`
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

/** Read a commit's message back into its writer and lists. */
export function parseEntry(commit: string, at: number, body: string): HistoryEntry {
  const field = (name: string) => {
    const line = body.split('\n').find(l => l.startsWith(`${name}: `))
    return line === undefined ? null : line.slice(name.length + 2)
  }
  const first = body.startsWith('History starts')
  const writer = field('Writer') === 'outside' ? 'outside' : 'aleph'
  const list = (name: string) => (field(name) ?? '').split(' ').filter(s => s !== '')
  return { commit, at, writer, blocks: first ? null : list('Blocks'), pages: first ? [] : list('Pages') }
}

export class WorkspaceHistory {
  private readonly git: Git
  /** Upkeep's own runner: close stops a repack, never a commit. */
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

  private constructor(git: Git, opts: HistoryOptions) {
    this.git = git
    this.upkeepGit = createGit(opts.gitPath, join(opts.dir, HISTORY_REPO))
    this.opts = opts
    this.now = opts.now ?? Date.now
  }

  /** Open the workspace's history, made if it is new; null when git can't run. */
  static open(opts: HistoryOptions): WorkspaceHistory | null {
    const repo = join(opts.dir, HISTORY_REPO)
    const git = createGit(opts.gitPath, repo)
    try {
      if (!existsSync(join(repo, 'HEAD'))) {
        git.runSync(['init', '--bare', '--quiet', '--template=', '--initial-branch=main'])
        // Aleph packs the repo itself, off the main process.
        git.runSync(['config', 'gc.auto', '0'])
      }
      return new WorkspaceHistory(git, opts)
    } catch (err) {
      console.error('[history] git did not start; no history is kept this session:', err)
      return null
    }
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
      .then(async () => {
        if (this.closed || item.done) return
        try {
          const made = await this.drive(this.plan(text, writer, item.at))
          if (made) await this.upkeep()
        } finally {
          item.done = true
          this.waiting = this.waiting.filter(w => w !== item)
        }
      })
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
        this.driveSync(this.plan(text, writer, at))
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

  /** Flush and stop: no more commits, and a repack in progress is stopped. */
  close(): void {
    if (this.closed) return
    this.upkeepGit.stopAll()
    this.flushSync()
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
   */
  private *plan(text: string, writer: HistoryWriter, at: number): Generator<GitCall, Committed | null, string> {
    const blob = (yield { args: ['hash-object', '-w', '--stdin'], input: text }).trim()
    const head = (yield { args: ['for-each-ref', '--format=%(objectname)', BRANCH] }).trim()
    let before: Sections | null = null
    if (head !== '') {
      if (this.head?.commit === head) {
        if (this.head.blob === blob) return null
        before = this.head.scan
      } else {
        const listing = yield { args: ['ls-tree', head] }
        const headBlob = /blob ([0-9a-f]{40})\t/.exec(listing)?.[1]
        if (headBlob === blob) {
          this.head = { commit: head, blob, scan: scanSections(text) }
          return null
        }
        before = scanSections(headBlob === undefined ? '' : yield { args: ['cat-file', 'blob', headBlob] })
      }
    }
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

  private async drive(plan: Generator<GitCall, Committed | null, string>): Promise<boolean> {
    let step = plan.next()
    while (!step.done) {
      const out = await this.git.run(step.value.args, step.value.input, step.value.date)
      step = plan.next(out)
    }
    return step.value !== null
  }

  private driveSync(plan: Generator<GitCall, Committed | null, string>): boolean {
    let step = plan.next()
    while (!step.done) {
      const out = this.git.runSync(step.value.args, step.value.input, step.value.date)
      step = plan.next(out)
    }
    return step.value !== null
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

/**
 * A history a workspace left behind when its folder moved: its folder is
 * gone, and its last version is this file's text. Moved into `dir`, as
 * `migrateIndexDir` moves an index at adoption. A folder moved and edited
 * outside Aleph before its next open finds none, and starts a new history.
 */
export function adoptMovedHistory(
  workspacesRoot: string,
  dir: string,
  readText: () => string,
  gitPath: string,
): boolean {
  if (existsSync(join(dir, HISTORY_REPO))) return false
  if (!existsSync(workspacesRoot)) return false
  const blob = blobId(readText())
  for (const name of readdirSync(workspacesRoot)) {
    const other = join(workspacesRoot, name)
    if (other === dir) continue
    const repo = join(other, HISTORY_REPO)
    if (!existsSync(join(repo, 'HEAD'))) continue
    try {
      const note = JSON.parse(readFileSync(join(other, 'workspace.json'), 'utf8')) as { dir?: string }
      if (note.dir !== undefined && existsSync(note.dir)) continue
      const listing = createGit(gitPath, repo).runSync(['ls-tree', BRANCH])
      if (/blob ([0-9a-f]{40})\t/.exec(listing)?.[1] !== blob) continue
      renameSync(repo, join(dir, HISTORY_REPO))
      console.log(`[history] the history of a moved workspace came along from ${name}`)
      return true
    } catch {
      // Not this one.
    }
  }
  return false
}
