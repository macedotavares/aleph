#!/usr/bin/env -S npx tsx
// A workspace of about N blocks that a phone can join (M6,
// docs/plans/m6-phone-peer.md, M6a step 9): a made-up source grown with the
// efficiency audit's generator (`grow-workspace.ts`), then loaded as a
// computer loads it, its document seeded and its base written into the folder.
//
//   pnpm phone:workspace <folder> --blocks <n>
//
// The source is invented: pages of 100 rows two levels deep under the Library,
// a tenth of the rows tagged, a twentieth linking a page, one year of days
// with rows. It is saved once by the writer before it is grown, so the grown
// folder names every heading, as a folder Aleph saved does. The folder gets
// the org files and the document; the computer's index and document are made
// in a temp folder and removed.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, joinFolder, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, splitText } from '@aleph/org'
import { formatOrgLink, hostTimeZone, TAGS_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { WorkspaceDocument } from '../electron/main/document/document.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import { renderWorkspace } from '../electron/main/org-sync/sync.js'
import { grow } from './grow-workspace.js'

/** How much the invented source holds before it is grown: about 6,000 blocks. */
const SOURCE = { pages: 40, months: 12 }
const DAY_ROWS = 4
const TAGS = 20
const YEAR = 2026
const STAMP = '[2026-09-30 Wed 12:00]'
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SYLLABLES = ['ka', 'lo', 'mi', 'ren', 'sta', 'vio', 'pan', 'dor', 'el', 'qui', 'zu', 'ter', 'ba', 'no', 'fes', 'gal']

const idOf = (n: number): string => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`
const heading = (level: number, text: string, id: string): string => `${'*'.repeat(level)} ${text}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const two = (n: number): string => String(n).padStart(2, '0')

/** The source as one text, the same at every run. */
function source(size: typeof SOURCE): string {
  let seed = 12345
  const random = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const syllable = (n: number): string => SYLLABLES[n % SYLLABLES.length] ?? ''
  const word = (): string => {
    const i = Math.floor(random() * random() * 5000)
    return syllable(i) + syllable(i >> 4) + syllable(i >> 8) + (i % 7 === 0 ? syllable(i >> 2) : '')
  }
  const words = (n: number): string => Array.from({ length: n }, word).join(' ')

  let next = 0x100000
  let rows = 0
  const pageIds = Array.from({ length: size.pages }, (_, p) => idOf(0x1000 + p))
  const row = (level: number): string => {
    const n = rows++
    let text = words(4 + Math.floor(random() * 10))
    if (n % 20 === 0) text += ` ${formatOrgLink(pageIds[(n * 7 + 3) % size.pages] ?? '', 'a page')}`
    if (n % 33 === 0) text = `*${text}*`
    const task = n % 15 === 0 ? (n % 30 === 0 ? 'DONE ' : 'TODO ') : ''
    const tag = n % 10 === 0 ? `  :topic${String(n % TAGS)}:` : ''
    return heading(level, `${task}${text}${tag}`, idOf(next++))
  }

  let out = heading(1, 'Root', ROOT_BLOCK_ID) + heading(2, 'Home', HOME_BLOCK_ID) + heading(2, 'Library', LIBRARY_BLOCK_ID)
  for (const id of pageIds) {
    out += heading(3, `Page ${words(3)}`, id)
    for (let r = 0; r < 9; r++) {
      out += row(4)
      for (let k = 0; k < 10; k++) out += row(5)
    }
  }
  out += heading(2, 'Tags', TAGS_BLOCK_ID)
  for (let t = 0; t < TAGS; t++) out += heading(3, `topic${String(t)}`, idOf(0x2000 + t))
  out += heading(2, 'Calendar', DAYS_BLOCK_ID) + heading(3, String(YEAR), idOf(0x3000))
  for (let month = 0; month < size.months; month++) {
    out += heading(4, `${String(YEAR)}-${two(month + 1)} ${MONTHS[month] ?? ''}`, idOf(0x3001 + month))
    const days = new Date(Date.UTC(YEAR, month + 1, 0)).getUTCDate()
    for (let day = 1; day <= days; day++) {
      const weekday = WEEKDAYS[new Date(Date.UTC(YEAR, month, day)).getUTCDay()] ?? ''
      out += heading(5, `${String(YEAR)}-${two(month + 1)}-${two(day)} ${weekday}`, idOf(0x4000 + month * 100 + day))
      for (let r = 0; r < DAY_ROWS; r++) out += row(6)
    }
  }
  return out
}

/** The source as Aleph saves it once loaded: every heading named, in the writer's shape. */
function saved(temp: string, zone: string, size: typeof SOURCE): string {
  const db = openDatabase(join(temp, 'source'))
  loadWorkspace(db, joinFolder(splitText(source(size), zone)).text, { zone })
  const text = renderWorkspace(db).text
  db.close()
  return joinFolder(splitText(text, zone)).text
}

/**
 * The workspace written into `folder`, which is empty or not there yet: its
 * files, then the document a computer seeds from them, with its base. It
 * returns how many blocks that computer's index holds.
 */
export function makePhoneWorkspace(folder: string, blocks: number, size = SOURCE): number {
  if (existsSync(folder) && readdirSync(folder).length > 0) throw new Error(`${folder} is not empty`)
  const zone = hostTimeZone()
  const temp = mkdtempSync(join(tmpdir(), 'aleph-phone-workspace-'))
  try {
    const grown = grow(saved(temp, zone, size).split('\n'), { blocks })
    const files = splitText(grown.lines.join('\n'), zone)
    for (const [path, text] of files) {
      mkdirSync(dirname(join(folder, path)), { recursive: true })
      writeFileSync(join(folder, path), text)
    }
    const data = join(temp, 'computer')
    const db = openDatabase(data)
    try {
      loadWorkspace(db, joinFolder(files).text, { zone })
      // A name of its own: the computer's would be written into the folder.
      const identity = { id: idOf(0x5000), name: 'A computer' }
      const doc = new WorkspaceDocument(db, { dir: data, folder, zone, later: () => {}, writes: () => true, identity })
      doc.open()
      doc.settle()
      doc.saved()
      doc.close()
      if (doc.folder.baseState().kind !== 'whole') throw new Error('the folder holds no whole base')
      return db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
    } finally {
      db.close()
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function main(): void {
  const [out, flag, value] = process.argv.slice(2)
  const blocks = Number(value)
  if (out === undefined || flag !== '--blocks' || !Number.isInteger(blocks) || blocks <= 0) {
    console.error('usage: pnpm phone:workspace <folder> --blocks <n>')
    process.exit(1)
  }
  const held = makePhoneWorkspace(resolve(out), blocks)
  console.log(`phone workspace: ${held.toLocaleString('en')} blocks, seeded with its base, in ${resolve(out)}`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
