#!/usr/bin/env -S npx tsx
// A workspace grown from another, for the efficiency audit's sizes
// (docs/plans/efficiency-audit.md, EA1, section C).
//
//   pnpm grow-workspace --from ~/Documents/showoff --blocks 25000 --out <dir>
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
// The folder gets the org file, a copy of `assets/` (a clone, on APFS),
// and the source's `.aleph/` settings, trash list, graph positions and
// image widths; no snapshot and no history, which the first open makes.
// The source is only read.

import { createHash } from 'node:crypto'
import { constants, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
function arg(name: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
const from = resolve((arg('from') ?? '~/Documents/showoff').replace(/^~/, homedir()))
const target = Number(arg('blocks'))
const out = arg('out')
if (!Number.isFinite(target) || target <= 0 || out === undefined) {
  console.error('usage: pnpm grow-workspace --from <workspace folder> --blocks <n> --out <folder>')
  process.exit(1)
}
const outDir = resolve(out)
if (existsSync(outDir) && readdirSync(outDir).length > 0) {
  console.error(`${outDir} is not empty`)
  process.exit(1)
}

const orgName = readdirSync(from).find(f => f.endsWith('.org'))
if (orgName === undefined) {
  console.error(`no .org file in ${from}`)
  process.exit(1)
}
const lines = readFileSync(join(from, orgName), 'utf8').split('\n')

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
const level = (line: string): number => /^(\*+) /.exec(line)?.[1]!.length ?? 0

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

const blocks = (text: string[]) => text.filter(l => l.startsWith(':ID: ')).length
const base = blocks(lines)
const perCopy = blocks(libraryRows) + blocks(yearRows)
const copies = Math.max(0, Math.ceil((target - base) / perCopy))

/** The ids the copied rows define: each copy gives them ids of its own. */
const defined = new Set([...libraryRows, ...yearRows].filter(l => l.startsWith(':ID: ')).map(l => l.slice(5).trim()))

function copyId(copy: number, id: string): string {
  const h = createHash('sha1').update(`${copy}:${id}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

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
    for (let c = copies; c >= 1; c--) grown.push(...copyRows(yearRows, c, true))
  }
  if (i === libraryEnd) {
    for (let c = 1; c <= copies; c++) grown.push(...copyRows(libraryRows, c, false))
  }
  grown.push(lines[i]!)
}

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, orgName), grown.join('\n'))
if (existsSync(join(from, 'assets'))) {
  cpSync(join(from, 'assets'), join(outDir, 'assets'), { recursive: true, mode: constants.COPYFILE_FICLONE })
}
const kept = ['settings.json', 'trash.json', 'graph-positions.json', 'image-widths.json']
mkdirSync(join(outDir, '.aleph'), { recursive: true })
for (const f of kept) {
  if (existsSync(join(from, '.aleph', f))) cpSync(join(from, '.aleph', f), join(outDir, '.aleph', f))
}

console.log(
  `${orgName}: ${base} blocks, ${perCopy} a copy (the Library's ${blocks(libraryRows)}, ${year}'s ${blocks(yearRows)}); ` +
    `${copies} copies, ${year - copies} to ${year - 1}: ${blocks(grown)} blocks in ${outDir}`,
)
