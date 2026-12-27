#!/usr/bin/env -S npx tsx
// A workspace grown from another, for the efficiency audit's sizes
// (docs/plans/efficiency-audit.md, EA1, section C).
//
//   pnpm grow-workspace --from ~/Documents/evalspace --blocks 25000 --out <dir> [--history [N]] [--long-list <rows>]
//
// The grown workspace is the source with its content repeated: the
// Library's rows and the calendar's year are copied, each copy with ids of
// its own and its year one further back (2025, 2024, …), until the
// workspace holds about `--blocks` blocks. The year copied is the one
// holding the most blocks, and the copies start below the calendar's
// earliest year: a copy that took a year the source holds would give the
// Calendar two headings of one year, which no save can render a file at a
// time, so every save would render the folder whole (backlog #1633). A copy's links, clones, field
// values and day placements point into the same copy; what it points at
// outside them (Home, the tags, the fields and their options, the
// attachments) is the source's, shared. So the grown workspace has the
// source's proportions (days, tagged rows with fields and templates,
// clones, links, search nodes, attachments) at the size asked, with one
// schema, as a workspace that grows by writing more does.
//
// The workspace is a folder of org files (EA12a,
// docs/plans/ea12-the-folder-of-org-files.md): the source's files are read
// joined into the one text a load reads, grown, and cut into the folder's
// files again. The folder gets them, a copy of `assets/` (a clone, on APFS),
// and the source's `.aleph/` settings, trash file, graph positions and
// image widths; no snapshot, which the first open makes. The trash file's
// places name the source's own rows, which the grown files keep.
//
// `--history` grows the source's History too (EA3,
// docs/plans/efficiency-refactor.md): each of its versions, or the last `N`,
// grown as the files are, by the same number of copies, with its writer,
// its time and its message, the blocks and pages it names joined by their
// copies'. They go into one bundle in the folder's `.aleph/history/`, named
// for this month (EA12d), which the first open reads in, so History measures at the size with a past as long
// as the source's. Without it the folder has no history. One version is
// held at a time, and each of its texts is let go once written: a version
// of a million blocks grown and cut takes about 2 GB of the heap at its
// peak, and the grown folder, held through every version, ran node's 4 GB
// out after 50 of them (macedotavares/aleph-backlog#168).
//
// `--long-list <rows>` adds one page to the grown `home.org`, "A long list",
// holding that many plain rows in your order (EA15b part 5b,
// docs/plans/ea15-the-budgets.md): growing repeats the Library and the
// calendar and makes no long list of its own. The page's id is fixed, so
// `audit/long-lists.spec.ts` opens it by its link.
// The source is only read.

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { formatOrgTimestamp, HOME_FILE, joinFolder, namedByLayout, splitText } from '@aleph/org'
import { hostTimeZone, newBlockId, present } from '@aleph/shared'
import { historyBundles } from '../electron/main/history/bundle-record.js'
import { historyBundleDir, monthBundle } from '../electron/main/history/workspace-history.js'
import { listWholeFolder, readOrgTexts } from '../electron/main/workspace-folder.js'

/** The page `--long-list` adds: `audit/long-lists.spec.ts` opens it by this id. */
const LONG_LIST = '5b5b5b5b-0000-4000-8000-000000000001'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
const level = (line: string): number => (/^(\*+) /.exec(line)?.[1] ?? '').length
const blocks = (text: string[]) => text.filter(l => l.startsWith(':ID: ')).length

/** The id copy `copy` gives `id`: the same in every version, so History's copies name the folder's. */
export function copyId(copy: number, id: string): string {
  const h = createHash('sha1').update(`${copy}:${id}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

interface Grown {
  lines: string[]
  copies: number
  /** The ids the copied rows define: each copy gives them ids of its own. */
  defined: Set<string>
  base: number
  libraryBlocks: number
  yearBlocks: number
  /** The year copied: the calendar's year holding the most blocks. */
  year: number
  /** The calendar's earliest year: the copies take the years below it. */
  earliest: number
}

/** `lines` grown by `size.copies` copies, or by as many as reach `size.blocks`. */
export function grow(lines: string[], size: { copies: number } | { blocks: number }): Grown {
  /** The line of the first heading at `lvl` whose text is `text`, from `start`. */
  function headingAt(lvl: number, text: string, start = 0): number {
    const i = lines.findIndex((l, n) => n >= start && level(l) === lvl && l.slice(lvl + 1).trim() === text)
    if (i === -1) throw new Error(`no heading "${'*'.repeat(lvl)} ${text}"`)
    return i
  }

  /** Where a heading's subtree ends: the next heading at its level or above. */
  function subtreeEnd(at: number): number {
    const lvl = level(present(lines[at]))
    for (let i = at + 1; i < lines.length; i++) {
      const l = level(present(lines[i]))
      if (l > 0 && l <= lvl) return i
    }
    return lines.length
  }

  /** The first line after a heading's drawer and note: where its children start. */
  function childrenStart(at: number): number {
    let i = at + 1
    while (i < lines.length && level(present(lines[i])) === 0) i++
    return i
  }

  const library = headingAt(2, 'Library')
  const libraryRows = lines.slice(childrenStart(library), subtreeEnd(library))
  const calendar = headingAt(2, 'Calendar')
  const calendarEnd = subtreeEnd(calendar)
  const years = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l, i }) => i > calendar && i < calendarEnd && level(l) === 3)
  const yearOf = (at: number): number => {
    const y = Number(present(lines[at]).slice(4).trim())
    if (!Number.isInteger(y)) throw new Error(`a year of the calendar is not a year: ${String(lines[at])}`)
    return y
  }
  // The year holding the most blocks, the last of equals: the calendar's proportions.
  let yearAt = present(years[0]).i
  for (const { i } of years) if (blocks(lines.slice(i, subtreeEnd(i))) >= blocks(lines.slice(yearAt, subtreeEnd(yearAt)))) yearAt = i
  const year = yearOf(yearAt)
  const yearRows = lines.slice(yearAt, subtreeEnd(yearAt))
  // The copies go below every year the calendar holds, ahead of them all.
  const firstYearAt = present(years[0]).i
  const earliest = Math.min(...years.map(({ i }) => yearOf(i)))

  const base = blocks(lines)
  const perCopy = blocks(libraryRows) + blocks(yearRows)
  const n = 'copies' in size ? size.copies : Math.max(0, Math.ceil((size.blocks - base) / perCopy))
  const defined = new Set([...libraryRows, ...yearRows].filter(l => l.startsWith(':ID: ')).map(l => l.slice(5).trim()))

  function copyRows(rows: string[], copy: number, shiftYear: boolean): string[] {
    const to = earliest - copy
    return rows.map(line => {
      let next = line.replace(UUID, id => (defined.has(id) ? copyId(copy, id) : id))
      if (!shiftYear || level(line) === 0) return next
      // The year, its months and its days: `*** 2026`, `**** 2026-01 January`, `***** 2026-01-05 Monday`.
      const day = /^(\*+ )(\d{4})-(\d{2})-(\d{2}) \w+$/.exec(next)
      if (day !== null) {
        const weekday = WEEKDAYS[new Date(Date.UTC(to, Number(day[3]) - 1, Number(day[4]))).getUTCDay()]
        return `${String(day[1])}${to}-${String(day[3])}-${String(day[4])} ${String(weekday)}`
      }
      next = next.replace(new RegExp(`^(\\*+ )${year}(-\\d{2} \\w+)?$`), (_m, stars: string, month?: string) => `${stars}${to}${month ?? ''}`)
      return next
    })
  }

  const grown: string[] = []
  const libraryEnd = subtreeEnd(library)
  for (let i = 0; i < lines.length; i++) {
    if (i === firstYearAt) {
      // The older years first, as the calendar orders them.
      for (let c = n; c >= 1; c--) grown.push(...copyRows(yearRows, c, true))
    }
    if (i === libraryEnd) {
      for (let c = 1; c <= n; c++) grown.push(...copyRows(libraryRows, c, false))
    }
    grown.push(present(lines[i]))
  }
  return { lines: grown, copies: n, defined, base, libraryBlocks: blocks(libraryRows), yearBlocks: blocks(yearRows), year, earliest }
}

interface Options {
  from: string
  blocks: number
  out: string
  /** `--history`: every version; `--history N`: the last N; null, none. */
  history: number | null
  /** `--long-list N`: a page of N plain rows, in your order, added to the grown `home.org`. */
  longList: number | null
}

/**
 * The grown folder written into `opts.out`: its files, assets and kept
 * settings. It returns the copies alone, so the grown text and its files
 * are let go before History grows.
 */
function growFolder(opts: Options): number {
  const { from, out: outDir, longList } = opts
  /** The text a load of `files` reads, cut into them again once grown: the folder's files. */
  const sourceText = joinFolder(readOrgTexts(from, [...listWholeFolder(from).keys()].filter(namedByLayout))).text
  const grown = grow(sourceText.split('\n'), { blocks: opts.blocks })
  mkdirSync(outDir, { recursive: true })
  const grownFiles = splitText(grown.lines.join('\n'), hostTimeZone())
  for (const [path, text] of grownFiles) {
    mkdirSync(dirname(join(outDir, path)), { recursive: true })
    writeFileSync(join(outDir, path), text)
  }
  if (existsSync(join(from, 'assets'))) {
    cpSync(join(from, 'assets'), join(outDir, 'assets'), { recursive: true, mode: constants.COPYFILE_FICLONE })
  }
  if (longList !== null) {
    const home = join(outDir, HOME_FILE)
    const stamp = formatOrgTimestamp(Date.now(), hostTimeZone())
    const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
    let page = (grownFiles.get(HOME_FILE) ?? '').endsWith('\n') ? '' : '\n'
    page += `* A long list\n${drawer(LONG_LIST)}`
    for (let i = 1; i <= longList; i++) page += `** long row ${i}\n${drawer(newBlockId())}`
    appendFileSync(home, page)
  }
  const kept = ['settings.json', 'trash.org', 'graph-places', 'image-widths.json']
  mkdirSync(join(outDir, '.aleph'), { recursive: true })
  for (const f of kept) {
    if (existsSync(join(from, '.aleph', f))) cpSync(join(from, '.aleph', f), join(outDir, '.aleph', f), { recursive: true })
  }

  console.log(
    `${from}: ${grown.base} blocks, ${grown.libraryBlocks + grown.yearBlocks} a copy (the Library's ${grown.libraryBlocks}, ${grown.year}'s ${grown.yearBlocks}); ` +
      `${grown.copies} copies, ${grown.earliest - grown.copies} to ${grown.earliest - 1}: ${blocks(grown.lines)} blocks in ${grownFiles.size} files in ${outDir}` +
      (longList === null ? '' : `; and "A long list", a page of ${longList} rows in ${HOME_FILE}`),
  )
  return grown.copies
}

// --- the History ----------------------------------------------------------------

/** The git the app ships. */
const GIT = resolve(import.meta.dirname, '../node_modules/dugite/git/bin/git')

function git(gitDir: string, argv: string[]): string {
  const run = spawnSync(GIT, argv, { env: { ...process.env, GIT_DIR: gitDir }, encoding: 'utf8', maxBuffer: 1 << 30 })
  if (run.status !== 0) throw new Error(`git ${argv.join(' ')}: ${run.stderr}`)
  return run.stdout
}

/** A version's files, by their paths in the folder. */
function filesAt(gitDir: string, commit: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const entry of git(gitDir, ['ls-tree', '-r', '-z', commit]).split('\0')) {
    const m = /^\d+ blob ([0-9a-f]{40})\t(.+)$/su.exec(entry)
    if (m !== null) out.set(present(m[2]), git(gitDir, ['cat-file', 'blob', present(m[1])]))
  }
  return out
}

/** A message's lists joined by the copies of what they name, its summary's count with them. */
function grownMessage(message: string, defined: Set<string>, copies: number): string {
  const lines = message.split('\n')
  let blocksNamed: number | null = null
  for (let i = 0; i < lines.length; i++) {
    const m = /^(Blocks|Pages): (.*)$/.exec(present(lines[i]))
    if (m === null) continue
    const ids = present(m[2]).split(' ').filter(s => s !== '')
    const all = ids.flatMap(id => (defined.has(id) ? [id, ...Array.from({ length: copies }, (_, c) => copyId(c + 1, id))] : [id]))
    lines[i] = `${String(m[1])}: ${all.join(' ')}`
    if (m[1] === 'Blocks') blocksNamed = all.length
  }
  if (blocksNamed !== null) {
    const n = blocksNamed
    // The summary's count, in the words its version was written with: "blocks" before 2026-11-22, "nodes" since.
    lines[0] = present(lines[0]).replace(/[\d,]+ (block|node)s?\b/, (_all, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`)
  }
  return lines.join('\n')
}

/**
 * A version's files joined, grown and joined again: the text holds the
 * grown lines once, so they are let go before the text is cut. Null for a
 * version without the Library or a year, which stays as it was.
 */
function grownText(files: ReadonlyMap<string, string>, copies: number): { text: string; defined: Set<string> } | null {
  let g: Grown
  try {
    g = grow(joinFolder(files).text.split('\n'), { copies })
  } catch {
    // why: grow throws for a version that has no Library or no year yet; that version is kept as it was.
    return null
  }
  return { text: g.lines.join('\n'), defined: g.defined }
}

/** One of the source's versions, grown: its headers, its message, and its files by path. */
interface Version {
  author: string
  committer: string
  message: string
  files: Map<string, string>
  /** Kept as it was: it had no Library or no year. */
  unchanged: boolean
}

function grownVersion(gitDir: string, commit: string, copies: number): Version {
  const raw = git(gitDir, ['cat-file', 'commit', commit])
  const split = raw.indexOf('\n\n')
  const headers = raw.slice(0, split).split('\n')
  const message = raw.slice(split + 2)
  const header = (name: string): string => {
    const line = headers.find(h => h.startsWith(`${name} `))
    if (line === undefined) throw new Error(`version ${commit} has no ${name}`)
    return line.slice(name.length + 1)
  }
  const files = filesAt(gitDir, commit)
  const grown = grownText(files, copies)
  const base = { author: header('author'), committer: header('committer') }
  if (grown === null) return { ...base, message, files, unchanged: true }
  return { ...base, message: grownMessage(message, grown.defined, copies), files: splitText(grown.text, hostTimeZone()), unchanged: false }
}

/** The heap in use, MB: after a collection when node runs with `--expose-gc`, as it stands otherwise. */
function heapMb(): number {
  ;(globalThis as { gc?: () => void }).gc?.()
  return Math.round(process.memoryUsage().heapUsed / 1_048_576)
}

/**
 * The last `last` versions of `from`'s History, each grown by `copies`, into
 * one bundle in `out`'s `.aleph/history/`. Each version goes to
 * fast-import as it is grown, a file at a time, and each file is let go
 * once written, so the heap holds one version at most.
 */
export async function growHistory(opts: { from: string; out: string; last: number; copies: number }): Promise<void> {
  const { from, out: outDir, last, copies } = opts
  const bundles = historyBundles(historyBundleDir(from)).map(name => join(historyBundleDir(from), name))
  if (bundles.length === 0) throw new Error(`no history in ${from} (.aleph/history/)`)
  const scratch = mkdtempSync(join(tmpdir(), 'aleph-grow-history-'))
  try {
    const source = join(scratch, 'source.git')
    const grownRepo = join(scratch, 'grown.git')
    git(source, ['init', '--bare', '--quiet'])
    // The months in order, each after the one it needs.
    for (const bundle of bundles) git(source, ['fetch', '--quiet', '--no-tags', bundle, 'refs/heads/main:refs/heads/main'])
    git(grownRepo, ['init', '--bare', '--quiet', '--initial-branch=main'])
    const all = git(source, ['rev-list', '--reverse', 'refs/heads/main']).split('\n').filter(s => s !== '')
    const commits = all.slice(Math.max(0, all.length - last))

    // Every version through fast-import, which packs them as it goes, each
    // blob against the one before it.
    const importer = spawn(GIT, ['fast-import', '--quiet', '--done'], { env: { ...process.env, GIT_DIR: grownRepo }, stdio: ['pipe', 'inherit', 'inherit'] })
    const exited = new Promise<number | null>(r => importer.on('close', r))
    let broken: Error | null = null
    importer.stdin.on('error', err => {
      broken = err
    })
    const write = (chunk: string | Buffer) =>
      new Promise<void>((ok, fail) => {
        if (broken !== null) fail(broken)
        else if (importer.stdin.write(chunk)) ok()
        else importer.stdin.once('drain', ok)
      })
    const data = async (text: string) => {
      const bytes = Buffer.from(text, 'utf8')
      await write(`data ${bytes.length}\n`)
      await write(bytes)
      await write('\n')
    }
    let unchanged = 0
    let peak = 0
    for (const [n, commit] of commits.entries()) {
      const version = grownVersion(source, commit, copies)
      if (version.unchanged) unchanged++
      await write(`commit refs/heads/main\nauthor ${version.author}\ncommitter ${version.committer}\n`)
      await data(version.message)
      await write('deleteall\n')
      for (const [path, text] of version.files) {
        await write(`M 100644 inline ${path}\n`)
        await data(text)
        // Let go once written: the next file's text can take its room.
        version.files.delete(path)
      }
      peak = Math.max(peak, heapMb())
      if ((n + 1) % 10 === 0 || n + 1 === commits.length) {
        console.log(`  ${String(n + 1)} of ${String(commits.length)} versions (heap ${String(heapMb())} MB, ${String(peak)} MB at most)`)
      }
    }
    await write('done\n')
    importer.stdin.end()
    const code = await exited
    if (code !== 0) throw new Error(`git fast-import exited with ${String(code)}`)
    const grownBundle = monthBundle(Date.now(), hostTimeZone())
    mkdirSync(historyBundleDir(outDir), { recursive: true })
    git(grownRepo, ['bundle', 'create', '--quiet', join(historyBundleDir(outDir), grownBundle), 'refs/heads/main'])
    console.log(
      `History: ${commits.length} of ${all.length} versions grown into .aleph/history/${grownBundle}` +
        (unchanged > 0 ? `, ${unchanged} kept as they were (no Library or year)` : ''),
    )
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/** The command line, or the usage and exit 1. */
function optionsOf(args: string[]): Options {
  const arg = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`)
    return i === -1 ? undefined : args[i + 1]
  }
  const given = arg('from') ?? process.env['ALEPH_WORKSPACE']
  if (!given) {
    console.error('name the workspace to grow: --from <folder>, or set ALEPH_WORKSPACE')
    process.exit(1)
  }
  const from = resolve(given.replace(/^~/, homedir()))
  const target = Number(arg('blocks'))
  const out = arg('out')
  const history = args.includes('--history') ? (Number.isInteger(Number(arg('history'))) ? Number(arg('history')) : Infinity) : null
  const longList = arg('long-list') === undefined ? null : Number(arg('long-list'))
  if (!Number.isFinite(target) || target <= 0 || out === undefined || (longList !== null && (!Number.isInteger(longList) || longList <= 0))) {
    console.error('usage: pnpm grow-workspace --from <workspace folder> --blocks <n> --out <folder> [--history [N]] [--long-list <rows>]')
    process.exit(1)
  }
  const outDir = resolve(out)
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    console.error(`${outDir} is not empty`)
    process.exit(1)
  }
  if (!existsSync(join(from, HOME_FILE))) {
    console.error(`no ${HOME_FILE} in ${from}: not a workspace folder`)
    process.exit(1)
  }
  return { from, blocks: target, out: outDir, history, longList }
}

async function main(): Promise<void> {
  const opts = optionsOf(process.argv.slice(2))
  const copies = growFolder(opts)
  if (opts.history !== null) await growHistory({ from: opts.from, out: opts.out, last: opts.history, copies })
}

// Run as a command; a test imports `growHistory` alone.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
