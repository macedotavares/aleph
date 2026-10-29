#!/usr/bin/env -S npx tsx
// A workspace of one org file made a folder of org files, once (EA12a,
// docs/plans/ea12-the-folder-of-org-files.md, The conversion).
//
//   pnpm convert-to-folder [--workspace <folder>] [--apply] [--backup <dir>] [--app-data <dir>] [--preview <dir>]
//
// Without --apply it reads, converts in a scratch folder and checks, and
// leaves the workspace as it is; `--preview` writes the files it would
// write to another folder, to look at. With --apply, Aleph quit first:
//
//   1. The workspace folder is copied whole to the backup (default
//      ~/Documents/Aleph backups/<name> <time>), outside the synced folder.
//   2. The one `.org` loads, with the trash file, into a throwaway index, and
//      the index is written as the folder's files (`serializeFolder`): the
//      files Aleph itself would write. A load of those files must render as
//      the one text they join into (every block, field, place, id and order
//      the files hold; a whole-line value's block takes a fresh id at every
//      load, as ever) and write the same files again; otherwise nothing is
//      written.
//   3. History converts with it: each version of the one file is cut into the
//      folder's files (`splitText`), checked to hold every line it held but
//      Root's, and committed again with its date and its message
//      (`git fast-import`), so History reads as if the folder had always been.
//      A row a version held straight under Root beside the anchors (before
//      2026-10-14, Schema with Tags and Properties in it) has no file of its
//      own: it goes under Home, each of its lines kept, a level deeper.
//      The old repo stays beside the new one in app data
//      (`history.git.one-file-<time>`) until it is let go, and the folder's
//      `.aleph/history.bundle` is written again from the new one.
//   4. The files land in the folder, and the one `.org` leaves it for the
//      backup.
//
// The index needs nothing: it is keyed by the folder, and the next open
// rebuilds it from the files (the load's version rose with EA12a).

import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { HOME_FILE, ROOT_BLOCK_ID, joinFolder, splitText } from '@aleph/org'
import { openDatabase } from '../electron/main/db/index.js'
import { loadFiles } from '../electron/main/org-sync/load-files.js'
import { renderFolder, serializeWorkspace } from '../electron/main/org-sync/sync.js'
import { workspaceKey } from '../electron/main/workspace-index.js'
import { acquireWorkspaceLock } from '../electron/main/workspace-lock.js'
import { TRASH_FILE } from '../electron/main/workspace-trash.js'

const args = process.argv.slice(2)
const arg = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
const home = (p: string) => resolve(p.replace(/^~/, homedir()))
const folder = home(arg('workspace') ?? '~/Library/Mobile Documents/com~apple~CloudDocs/showoff')
const apply = args.includes('--apply')
const appData = home(arg('app-data') ?? '~/Library/Application Support/Aleph')
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
const backup = home(arg('backup') ?? join('~/Documents/Aleph backups', `${basename(folder)} ${stamp}`))

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

// --- what is there ---------------------------------------------------------------

if (existsSync(join(folder, HOME_FILE))) fail(`${folder} holds ${HOME_FILE} already: it is a folder of org files`)
const orgs = readdirSync(folder).filter(f => f.toLowerCase().endsWith('.org'))
if (orgs.length !== 1) fail(`${folder} holds ${orgs.length} .org files at its root; the conversion takes one`)
const orgName = orgs[0]!
// The workspace open in an Aleph, this build's, which keys its lock by the
// folder, or the one before, which keys it by the file: quit it first. Held
// to the end, so none opens it meanwhile; an Aleph with another workspace
// open is no matter.
if (apply) {
  for (const key of [join(folder, orgName), folder]) {
    const lock = acquireWorkspaceLock(key)
    if (!lock.held) fail(`Aleph has ${basename(folder)} open (process ${lock.ownerPid}): quit it first`)
    process.on('exit', lock.release)
  }
}
const text = readFileSync(join(folder, orgName), 'utf8')
const trash = existsSync(join(folder, '.aleph', TRASH_FILE)) ? readFileSync(join(folder, '.aleph', TRASH_FILE), 'utf8') : ''

// --- the files, checked ----------------------------------------------------------

const scratch = mkdtempSync(join(tmpdir(), 'aleph-convert-'))
let files: Map<string, string>
try {
  const one = openDatabase(join(scratch, 'one'))
  const two = openDatabase(join(scratch, 'two'))
  try {
    loadFiles(one, text, trash)
    files = renderFolder(one).files
    const joined = joinFolder(files).text
    loadFiles(two, joined, trash)
    const whole = serializeWorkspace(two)
    if (whole !== joined) {
      const a = whole.split('\n')
      const b = joined.split('\n')
      const at = a.findIndex((l, i) => l !== b[i])
      fail(`a load of the folder renders otherwise, at line ${at + 1}:\n  loaded: ${a.slice(at, at + 3).join('\n          ')}\n  files:  ${b.slice(at, at + 3).join('\n          ')}`)
    }
    const again = renderFolder(two).files
    const apart = [...new Set([...files.keys(), ...again.keys()])].filter(p => files.get(p) !== again.get(p))
    if (apart.length > 0) fail(`a load of the folder writes other files again: ${apart.join(', ')}`)
  } finally {
    one.close()
    two.close()
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
const bytes = [...files.values()].reduce((n, t) => n + Buffer.byteLength(t), 0)
console.log(`${orgName}: ${Buffer.byteLength(text)} bytes → ${files.size} files, ${bytes} bytes; a load of them renders them again`)
for (const path of [...files.keys()].sort()) console.log(`  ${path} ${Buffer.byteLength(files.get(path)!)}`)

// --- History ---------------------------------------------------------------------

const GIT = resolve(import.meta.dirname, '../node_modules/dugite/git/bin/git')
const repo = join(appData, 'workspaces', workspaceKey(folder), 'history.git')

function git(gitDir: string, argv: string[]): string {
  const run = spawnSync(GIT, argv, { env: { ...process.env, GIT_DIR: gitDir }, encoding: 'utf8', maxBuffer: 1 << 30 })
  if (run.status !== 0) throw new Error(`git ${argv.join(' ')}: ${run.stderr}`)
  return run.stdout
}

/**
 * A text's lines, Root's heading and drawer left out, sorted: what a version
 * must keep through the cut. `level: false` reads a heading without its
 * stars, for a row that went under Home a level deeper.
 */
function lines(t: string, level = true): string[] {
  const all = t.split('\n').filter(l => l !== '')
  const root = all.indexOf(`:ID: ${ROOT_BLOCK_ID}`)
  const end = root === -1 ? -1 : all.indexOf(':END:', root)
  const kept = root === -1 ? all : all.filter((_, i) => i < root - 2 || i > end)
  return kept.filter(l => l !== '* Root').map(l => (level ? l : l.replace(/^\*+ /u, '* '))).sort()
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((l, i) => l === b[i])

/**
 * Convert History into `into`: each version's one file cut into the
 * folder's. Returns how many versions, the ones whose rows under Root went
 * under Home, and the ones that lost a line.
 */
async function convertHistory(into: string): Promise<{ versions: number; deeper: string[]; apart: string[] }> {
  git(into, ['init', '--bare', '--quiet', '--initial-branch=main'])
  git(into, ['config', 'gc.auto', '0'])
  const commits = git(repo, ['rev-list', '--reverse', 'refs/heads/main']).split('\n').filter(s => s !== '')
  const importer = spawn(GIT, ['fast-import', '--quiet', '--done'], { env: { ...process.env, GIT_DIR: into }, stdio: ['pipe', 'inherit', 'inherit'] })
  const exited = new Promise<number | null>(r => importer.on('close', r))
  let broken: Error | null = null
  importer.stdin.on('error', err => {
    broken = err
  })
  const write = (chunk: string | Buffer) =>
    new Promise<void>((ok, no) => {
      if (broken !== null) no(broken)
      else if (importer.stdin.write(chunk)) ok()
      else importer.stdin.once('drain', ok)
    })
  const data = async (t: string) => {
    const b = Buffer.from(t, 'utf8')
    await write(`data ${b.length}\n`)
    await write(b)
    await write('\n')
  }
  const apart: string[] = []
  const deeper: string[] = []
  for (const [n, commit] of commits.entries()) {
    const raw = git(repo, ['cat-file', 'commit', commit])
    const split = raw.indexOf('\n\n')
    const headers = raw.slice(0, split).split('\n')
    const message = raw.slice(split + 2)
    const author = headers.find(h => h.startsWith('author '))!.slice('author '.length)
    const committer = headers.find(h => h.startsWith('committer '))!.slice('committer '.length)
    const blobs = git(repo, ['ls-tree', '-r', commit]).split('\n').filter(l => l !== '')
    if (blobs.length !== 1) throw new Error(`${commit} holds ${blobs.length} files: not a version of one file`)
    const old = git(repo, ['cat-file', 'blob', /blob ([0-9a-f]{40})\t/.exec(blobs[0]!)![1]!])
    const cut = splitText(old, Number(/ (\d+) [+-]\d{4}$/.exec(committer)?.[1] ?? 0) * 1000)
    const joined = joinFolder(cut).text
    if (!sameLines(lines(old), lines(joined))) (sameLines(lines(old, false), lines(joined, false)) ? deeper : apart).push(commit)
    await write(`commit refs/heads/main\nauthor ${author}\ncommitter ${committer}\n`)
    await data(message)
    await write('deleteall\n')
    for (const [path, t] of cut) {
      await write(`M 100644 inline ${path}\n`)
      await data(t)
    }
    if ((n + 1) % 200 === 0) console.log(`  ${n + 1} of ${commits.length} versions`)
  }
  await write('done\n')
  importer.stdin.end()
  const code = await exited
  if (code !== 0) throw new Error(`git fast-import exited with ${code}`)
  git(into, ['repack', '-a', '-d', '-q'])
  return { versions: commits.length, deeper, apart }
}

// Converted in a scratch folder: a dry run leaves app data as it was.
const historyScratch = mkdtempSync(join(tmpdir(), 'aleph-convert-history-'))
process.on('exit', () => rmSync(historyScratch, { recursive: true, force: true }))
let history: { versions: number; deeper: string[]; apart: string[]; at: string } | null = null
if (existsSync(join(repo, 'HEAD'))) {
  const into = join(historyScratch, 'history.git')
  const converted = await convertHistory(into)
  history = { ...converted, at: into }
  console.log(
    `History: ${converted.versions} versions cut into files, every line kept` +
      (converted.deeper.length > 0 ? `; in ${converted.deeper.length}, rows Root held beside its anchors went under Home, a level deeper` : '') +
      (converted.apart.length > 0 ? `; ${converted.apart.length} LOST a line: ${converted.apart.slice(0, 5).join(', ')}` : ''),
  )
  const kept = git(repo, ['for-each-ref', '--format=%(refname)']).split('\n').filter(r => r !== '' && r !== 'refs/heads/main')
  if (kept.length > 0) console.log(`  left in the old repo, not converted: ${kept.join(', ')}`)
} else {
  console.log(`History: no repo at ${repo}`)
}

if (!apply) {
  // The files as the conversion would write them, to look at first.
  const preview = arg('preview')
  if (preview !== undefined) {
    for (const [path, t] of files) {
      mkdirSync(dirname(join(home(preview), path)), { recursive: true })
      writeFileSync(join(home(preview), path), t, 'utf8')
    }
    console.log(`the files written to ${home(preview)}, to look at`)
  }
  console.log('dry run: the workspace left as it is (--apply converts)')
  process.exit(0)
}
if (history !== null && history.apart.length > 0) fail('a version lost a line in the cut: nothing written')

// --- written ---------------------------------------------------------------------

mkdirSync(dirname(backup), { recursive: true })
cpSync(folder, backup, { recursive: true })
if (readFileSync(join(backup, orgName), 'utf8') !== text) fail(`the backup at ${backup} doesn't hold ${orgName} as it is: nothing written`)
console.log(`backed up to ${backup}`)

if (history !== null) {
  const old = join(dirname(repo), `history.git.one-file-${stamp}`)
  renameSync(repo, old)
  cpSync(history.at, repo, { recursive: true })
  // Built outside the synced folder, then copied in: `git bundle` takes a lock beside its output.
  const built = join(historyScratch, 'history.bundle')
  git(repo, ['bundle', 'create', '--quiet', built, '--all'])
  mkdirSync(join(folder, '.aleph'), { recursive: true })
  cpSync(built, join(folder, '.aleph', 'history.bundle'))
  console.log(`History converted; the old repo kept at ${old}`)
}
for (const [path, t] of files) {
  mkdirSync(dirname(join(folder, path)), { recursive: true })
  writeFileSync(join(folder, path), t, 'utf8')
}
rmSync(join(folder, orgName))
console.log(`${folder}: ${files.size} files written; ${orgName} is in the backup`)
