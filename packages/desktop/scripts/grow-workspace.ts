#!/usr/bin/env -S npx tsx
// A workspace grown from another, for the efficiency audit's sizes
// (docs/plans/efficiency-audit.md, EA1, section C).
//
//   pnpm grow-workspace --from ~/Documents/showoff --blocks 25000 --out <dir> [--history [N]] [--long-list <rows>]
//
// The grown workspace is the source with its content repeated: the
// Library's rows and the calendar's year are copied, each copy with ids of
// its own and its year one further back (2025, 2024, …), until the
// workspace holds about `--blocks` blocks. A copy's links, clones, field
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
// as the source's. Without it the folder has no history.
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
import { formatOrgTimestamp, HOME_FILE, joinFolder, namedByLayout, splitText } from '@aleph/org'
import { hostTimeZone, newBlockId } from '@aleph/shared'
import { historyBundleDir, historyBundles, monthBundle } from '../electron/main/history/workspace-history.js'
import { listOrgFiles, readOrgTexts } from '../electron/main/workspace-folder.js'

const args = process.argv.slice(2)
function arg(name: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
const from = resolve((arg('from') ?? '~/Documents/showoff').replace(/^~/, homedir()))
const target = Number(arg('blocks'))
const out = arg('out')
/** `--history`: every version; `--history N`: the last N. */
const history = args.includes('--history') ? (Number.isInteger(Number(arg('history'))) ? Number(arg('history')) : Infinity) : null
/** `--long-list N`: a page of N plain rows, in your order, added to the grown `home.org`. */
const longList = arg('long-list') === undefined ? null : Number(arg('long-list'))
/** The page `--long-list` adds: `audit/long-lists.spec.ts` opens it by this id. */
const LONG_LIST = '5b5b5b5b-0000-4000-8000-000000000001'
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

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
const level = (line: string): number => /^(\*+) /.exec(line)?.[1]!.length ?? 0
const blocks = (text: string[]) => text.filter(l => l.startsWith(':ID: ')).length

function copyId(copy: number, id: string): string {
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
  year: number
}

/** `lines` grown by `copies` copies, or by as many as reach the target. */
function grow(lines: string[], copies?: number): Grown {
  /** The line of the first heading at `lvl` whose text is `text`, from `start`. */
  function headingAt(lvl: number, text: string, start = 0): number {
    const i = lines.findIndex((l, n) => n >= start && level(l) === lvl && l.slice(lvl + 1).trim() === text)
    if (i === -1) throw new Error(`no heading "${'*'.repeat(lvl)} ${text}"`)
    return i
  }

  /** Where a heading's subtree ends: the next heading at its level or above. */
  function subtreeEnd(at: number): number {
    const lvl = level(lines[at]!)
    for (let i = at + 1; i < lines.length; i++) {
      const l = level(lines[i]!)
      if (l > 0 && l <= lvl) return i
    }
    return lines.length
  }

  /** The first line after a heading's drawer and note: where its children start. */
  function childrenStart(at: number): number {
    let i = at + 1
    while (i < lines.length && level(lines[i]!) === 0) i++
    return i
  }

  const library = headingAt(2, 'Library')
  const libraryRows = lines.slice(childrenStart(library), subtreeEnd(library))
  const calendar = headingAt(2, 'Calendar')
  const calendarEnd = subtreeEnd(calendar)
  const years = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l, i }) => i > calendar && i < calendarEnd && level(l) === 3)
  const yearAt = years.at(-1)!.i
  const year = Number(lines[yearAt]!.slice(4).trim())
  if (!Number.isInteger(year)) throw new Error(`the calendar's last year is not a year: ${lines[yearAt]}`)
  const yearRows = lines.slice(yearAt, subtreeEnd(yearAt))

  const base = blocks(lines)
  const perCopy = blocks(libraryRows) + blocks(yearRows)
  const n = copies ?? Math.max(0, Math.ceil((target - base) / perCopy))
  const defined = new Set([...libraryRows, ...yearRows].filter(l => l.startsWith(':ID: ')).map(l => l.slice(5).trim()))

  function copyRows(rows: string[], copy: number, shiftYear: boolean): string[] {
    const to = year - copy
    return rows.map(line => {
      let next = line.replace(UUID, id => (defined.has(id) ? copyId(copy, id) : id))
      if (!shiftYear || level(line) === 0) return next
      // The year, its months and its days: `*** 2026`, `**** 2026-01 January`, `***** 2026-01-05 Monday`.
      const day = /^(\*+ )(\d{4})-(\d{2})-(\d{2}) \w+$/.exec(next)
      if (day !== null) {
        const weekday = WEEKDAYS[new Date(Date.UTC(to, Number(day[3]) - 1, Number(day[4]))).getUTCDay()]
        return `${day[1]}${to}-${day[3]}-${day[4]} ${weekday}`
      }
      next = next.replace(new RegExp(`^(\\*+ )${year}(-\\d{2} \\w+)?$`), (_m, stars: string, month?: string) => `${stars}${to}${month ?? ''}`)
      return next
    })
  }

  const grown: string[] = []
  const libraryEnd = subtreeEnd(library)
  for (let i = 0; i < lines.length; i++) {
    if (i === yearAt) {
      // The older years first, as the calendar orders them.
      for (let c = n; c >= 1; c--) grown.push(...copyRows(yearRows, c, true))
    }
    if (i === libraryEnd) {
      for (let c = 1; c <= n; c++) grown.push(...copyRows(libraryRows, c, false))
    }
    grown.push(lines[i]!)
  }
  return { lines: grown, copies: n, defined, base, libraryBlocks: blocks(libraryRows), yearBlocks: blocks(yearRows), year }
}

/** The text a load of `files` reads, cut into them again once grown: the folder's files. */
const sourceText = joinFolder(readOrgTexts(from, [...listOrgFiles(from).keys()].filter(namedByLayout))).text
const grown = grow(sourceText.split('\n'))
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
    `${grown.copies} copies, ${grown.year - grown.copies} to ${grown.year - 1}: ${blocks(grown.lines)} blocks in ${grownFiles.size} files in ${outDir}` +
    (longList === null ? '' : `; and "A long list", a page of ${longList} rows in ${HOME_FILE}`),
)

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
    if (m !== null) out.set(m[2]!, git(gitDir, ['cat-file', 'blob', m[1]!]))
  }
  return out
}

/** A message's lists joined by the copies of what they name, its summary's count with them. */
function grownMessage(message: string, defined: Set<string>, copies: number): string {
  const lines = message.split('\n')
  let blocksNamed: number | null = null
  for (let i = 0; i < lines.length; i++) {
    const m = /^(Blocks|Pages): (.*)$/.exec(lines[i]!)
    if (m === null) continue
    const ids = m[2]!.split(' ').filter(s => s !== '')
    const all = ids.flatMap(id => (defined.has(id) ? [id, ...Array.from({ length: copies }, (_, c) => copyId(c + 1, id))] : [id]))
    lines[i] = `${m[1]}: ${all.join(' ')}`
    if (m[1] === 'Blocks') blocksNamed = all.length
  }
  if (blocksNamed !== null) {
    const n = blocksNamed
    // The summary's count, in the words its version was written with: "blocks" before 2026-11-22, "nodes" since.
    lines[0] = lines[0]!.replace(/[\d,]+ (block|node)s?\b/, (_all, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`)
  }
  return lines.join('\n')
}

async function growHistory(last: number, copies: number): Promise<void> {
  const bundles = historyBundles(historyBundleDir(from)).map(name => join(historyBundleDir(from), name))
  if (bundles.length === 0) {
    console.error(`no history in ${from} (.aleph/history/)`)
    process.exit(1)
  }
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
    for (const [n, commit] of commits.entries()) {
      const raw = git(source, ['cat-file', 'commit', commit])
      const split = raw.indexOf('\n\n')
      const headers = raw.slice(0, split).split('\n')
      const message = raw.slice(split + 2)
      const author = headers.find(h => h.startsWith('author '))!.slice('author '.length)
      const committer = headers.find(h => h.startsWith('committer '))!.slice('committer '.length)
      const files = filesAt(source, commit)
      let grownFiles: ReadonlyMap<string, string> = files
      let grownMsg = message
      try {
        const g = grow(joinFolder(files).text.split('\n'), copies)
        grownFiles = splitText(g.lines.join('\n'), hostTimeZone())
        grownMsg = grownMessage(message, g.defined, copies)
      } catch {
        // A version without the Library or a year stays as it was.
        unchanged++
      }
      await write(`commit refs/heads/main\nauthor ${author}\ncommitter ${committer}\n`)
      await data(grownMsg)
      await write('deleteall\n')
      for (const [path, text] of grownFiles) {
        await write(`M 100644 inline ${path}\n`)
        await data(text)
      }
      if ((n + 1) % 50 === 0) console.log(`  ${n + 1} of ${commits.length} versions`)
    }
    await write('done\n')
    importer.stdin.end()
    const code = await exited
    if (code !== 0) throw new Error(`git fast-import exited with ${code}`)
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

if (history !== null) await growHistory(history, grown.copies)
