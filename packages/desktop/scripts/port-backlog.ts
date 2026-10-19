#!/usr/bin/env -S npx tsx
// The backlog's move from TASKS.md into the workspace, once
// (docs/plans/backlog-in-aleph.md, The port). It reads TASKS.md and the
// workspace's org file, loads the file into a throwaway index, builds under
// 🔘 Aleph › ✅ Tasks what the plan's model holds, through Aleph's own
// services, and renders the file with Aleph's own serializer, so every
// heading and drawer is written as Aleph writes it. Then it checks the
// result: loaded again, it holds every open item, and a save of it writes
// it back unchanged.
//
//   pnpm port-backlog --org ~/Documents/showoff/showoff.org --out /tmp/ported.org
//       builds and checks, and writes the result to --out; the file is untouched
//   pnpm port-backlog --org ~/Documents/showoff/showoff.org --write
//       the same, then the workspace's file itself: a copy of it goes to
//       Aleph's app data first (backups/), and the new text replaces it
//       by a rename. A running Aleph with live reload (LR1) loads it.
//
// It refuses a workspace whose ✅ Tasks already holds items: the port runs
// once. Goes with the port, once it has run (CLAUDE.md, No orphaned code).

import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import type { FilterNode } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import { renderWorkspace } from '../electron/main/org-sync/sync.js'
import type { Ctx } from '../electron/main/services/context.js'
import {
  addPropertyValue,
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  getOrCreateTagBlock,
  getPropertyDefinitions,
  removeTag,
  setBlockNote,
  syncTagTemplate,
  updatePropertyDefinition,
} from '../electron/main/services/blocks.js'
import { getOptionsContainer } from '../electron/main/services/blocks.js'
import { positionAfterLast } from '../electron/main/services/positions.js'
import { fieldRowId } from '../electron/main/services/tag-fields.js'
import { setTagColor } from '../electron/main/services/tag-colors.js'
import { setTagExtends } from '../electron/main/services/tag-extends.js'
import { setBlockKind, setSearchQuery } from '../electron/main/services/search.js'
import { setBlockView } from '../electron/main/services/views.js'

// ✅ Tasks and its lists, as made in the workspace on 2026-10-19.
const TASKS = '9a99e57e-be58-443d-833d-34a8e7797c65'
const INBOX = 'a746a7ed-07b6-4df3-82f1-7330e0503689'
const NEXT_UP = '7383dff7-27b6-416d-b6d2-a0b520145638'
const OPEN = 'ce02497f-6d82-4483-ab15-6e1b57cae8c4'
const PARKED = 'f4604e28-39ce-41b2-9426-eb8443443f26'
const DONE = '5ac5c530-957b-4655-b05a-fae7f93f658f'

// The two rows the workspace had tagged #bug before the port, "For you, any
// time before S1: …" and "Homem de Tal": they lose the tag, which becomes
// the backlog's, at your word (2026-10-19).
const OLD_BUGS = ['703bdd94-4aed-4af0-8b35-ecfa57910a6a', '21bf4581-ad7e-4e21-aec1-17059b6c8ab0']

/** The type tags, each extending #backlog, with their colours. */
const TYPES = {
  BUG: { tag: 'bug', color: 'red' },
  IMPROVEMENT: { tag: 'improvement', color: 'blue' },
  FEATURE: { tag: 'feature', color: 'purple' },
  QUESTION: { tag: 'question', color: 'yellow' },
  CHORE: { tag: 'chore', color: 'neutral' },
} as const
type TypeKey = keyof typeof TYPES

interface Item {
  type: TypeKey
  flags: string[]
  /** The outcome sentence: the row's text. */
  outcome: string
  /** The Filed line with your words: the row's note. */
  filed: string | null
  /** Each note line under the item: one row each. */
  notes: string[]
}

interface Backlog {
  areas: Array<{ name: string; items: Item[] }>
  parked: Item[]
  /** The queue's numbered lines still open, as written. */
  nextUp: string[]
  /** Open items counted straight off the file, to check the port against. */
  openCount: number
}

// --- reading TASKS.md --------------------------------------------------------

const ITEM = /^- \[( |x)\] ((?:\[[A-Z ]+\] ?)+)(.*)$/
const FILED_AT = /\s(?=(?:Filed (?:as parked )?|Found |Parked )20\d\d-\d\d-\d\d)/

function parseItem(head: RegExpExecArray, notes: string[]): Item | null {
  const labels = [...head[2]!.matchAll(/\[([A-Z ]+)\]/g)].map((m) => m[1]!)
  const type = labels.find((l): l is TypeKey => l in TYPES)
  if (type === undefined) return null
  const flags = labels.filter((l) => l === 'CRITICAL' || l === 'ASK FIRST').map((l) => (l === 'CRITICAL' ? 'Critical' : 'Ask first'))
  const text = head[3]!.trim()
  const at = text.search(FILED_AT)
  return {
    type,
    flags,
    outcome: at === -1 ? text : text.slice(0, at).trim(),
    filed: at === -1 ? null : text.slice(at).trim(),
    notes,
  }
}

export function parseTasks(md: string): Backlog {
  const lines = md.split('\n')
  const out: Backlog = { areas: [], parked: [], nextUp: [], openCount: 0 }
  let section = ''
  let area: { name: string; items: Item[] } | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('## ')) {
      section = line.slice(3).trim()
      area = null
      continue
    }
    if (section === 'Open' && line.startsWith('### ')) {
      area = { name: line.slice(4).trim(), items: [] }
      out.areas.push(area)
      continue
    }
    if (section === 'Next up' && /^\d+\. /.test(line)) {
      // A stage is open until its line says it shipped whole.
      if (!/^\d+\. \*\*[^*]+\*\* ✅ shipped/.test(line)) out.nextUp.push(line)
      continue
    }
    const head = ITEM.exec(line)
    if (head === null || (section !== 'Open' && section !== 'Parked')) continue
    const notes: string[] = []
    while (i + 1 < lines.length && lines[i + 1]!.startsWith('  ')) notes.push(lines[++i]!.trim())
    if (head[1] === 'x') continue
    out.openCount++
    const item = parseItem(head, notes)
    if (item === null) throw new Error(`no type on an item: ${line.slice(0, 80)}`)
    if (section === 'Parked') out.parked.push(item)
    else if (area !== null) area.items.push(item)
  }
  return out
}

// --- Markdown to org ------------------------------------------------------------

/** The plans a text names. */
const planPaths = (s: string) => [...s.matchAll(/\]\(((?:\.\/)?docs\/plans\/[^)]+\.md)\)|`(docs\/plans\/[^`]+\.md)`/g)].map((m) => (m[1] ?? m[2])!.replace(/^\.\//, ''))

/**
 * Backticks as inline code (C2), bold as Org's bold (E1), a link to a file
 * in the repo as its path, in code, a web link as Org's. A heading or a
 * note keeps one line.
 */
export function orgText(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '[[$2][$1]]')
    .replace(/\[`?([^\]`]+)`?\]\(((?:\.\/)?[^)]+)\)/g, (_, _label: string, path: string) => `~${path.replace(/^\.\//, '')}~`)
    .replace(/`([^`]+)`/g, '~$1~')
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A row's text never ends as a heading's tags would (`:a:b:`). */
const safeHeading = (s: string) => (/:[\w@#%:]+:\s*$/.test(s) ? `${s}.` : s)

/** The later phase an item waits for, from its latest answer that names one. */
function waitsFor(item: Item): number | null {
  let phase: number | null = null
  for (const n of item.notes) {
    const m = /waits for phase (\d)/i.exec(n)
    if (m) phase = Number(m[1])
    if (/joins phase 1|comes forward into phase 1|out of Parked, joins phase 1/i.test(n)) phase = null
  }
  return phase
}

/** What brings a parked item back, from its notes. */
function bringsItBack(item: Item): string | null {
  for (const n of [...item.notes].reverse()) {
    const m = /Brings it back: (.+)$/.exec(n)
    if (m) return orgText(m[1]!)
  }
  return null
}

/** A Filed line's date, for the item's `:CREATED:`. */
function filedAt(item: Item): number | null {
  const m = /(20\d\d)-(\d\d)-(\d\d)/.exec(item.filed ?? item.notes.join(' '))
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 9, 0).getTime() : null
}

// --- building the subtree ---------------------------------------------------------

interface Fields {
  flags: string
  plan: string
  commit: string
  bringsBack: string
  waitsFor: string
  options: Map<string, string>
}

function definition(ctx: Ctx, name: string, type: string, multi: boolean): string {
  const found = getPropertyDefinitions(ctx).find((d) => d.name === name)
  if (found !== undefined) throw new Error(`a field named “${name}” exists already; the port makes its own`)
  return createPropertyDefinition(ctx, name, type, multi).id
}

function makeTagsAndFields(ctx: Ctx): Fields {
  const backlog = getOrCreateTagBlock(ctx, 'backlog')
  setTagColor(ctx, backlog, 'teal')
  setTagExtends(ctx, backlog, ['tarefa'])
  for (const { tag, color } of Object.values(TYPES)) {
    const id = getOrCreateTagBlock(ctx, tag)
    setTagColor(ctx, id, color)
    setTagExtends(ctx, id, ['backlog'])
  }
  const flags = definition(ctx, 'Flags', 'text', true)
  updatePropertyDefinition(ctx, flags, { valuesMode: 'fixed' })
  const container = getOptionsContainer(ctx, flags)
  if (container === null) throw new Error('Flags has no options container')
  const options = new Map<string, string>()
  for (const name of ['Critical', 'Ask first']) {
    options.set(name, createBlock(ctx, name, null, container, positionAfterLast(ctx.db, container)).block.id)
  }
  const fields: Fields = {
    flags,
    plan: definition(ctx, 'Plan', 'text', false),
    commit: definition(ctx, 'Commit', 'text', true),
    bringsBack: definition(ctx, 'Brings it back', 'text', false),
    waitsFor: definition(ctx, 'Waits for', 'number', false),
    options,
  }
  for (const id of [fields.flags, fields.plan, fields.commit, fields.bringsBack, fields.waitsFor]) addTagProperty(ctx, 'backlog', id)
  return fields
}

const row = (ctx: Ctx, text: string, parent: string) =>
  createBlock(ctx, text, null, parent, positionAfterLast(ctx.db, parent)).block.id

function value(ctx: Ctx, blockId: string, propertyId: string, text: string, ref: string | null = null): void {
  addPropertyValue(ctx, { id: fieldRowId(blockId, propertyId), blockId, propertyId }, text, ref)
}

function makeItem(ctx: Ctx, item: Item, parent: string, fields: Fields, parked: boolean): string {
  const id = row(ctx, safeHeading(orgText(item.outcome)), parent)
  addTag(ctx, id, TYPES[item.type].tag)
  if (item.filed !== null) setBlockNote(ctx, id, orgText(item.filed).replace(/\[\[([^\]]+)\]\[([^\]]+)\]\]/g, '$2 ($1)'))
  for (const flag of item.flags) value(ctx, id, fields.flags, flag, fields.options.get(flag)!)
  const plan = planPaths([item.outcome, item.filed ?? '', ...item.notes].join(' '))[0]
  if (plan !== undefined) value(ctx, id, fields.plan, plan)
  const phase = waitsFor(item)
  if (phase !== null) value(ctx, id, fields.waitsFor, String(phase))
  if (parked) {
    const back = bringsItBack(item)
    if (back !== null) value(ctx, id, fields.bringsBack, back)
  }
  for (const note of item.notes) row(ctx, safeHeading(orgText(note)), id)
  const at = filedAt(item)
  if (at !== null) ctx.db.prepare('UPDATE blocks SET created_at = ?, updated_at = ? WHERE id = ?').run(at, at, id)
  return id
}

function makeSearch(ctx: Ctx, name: string, filter: FilterNode): string {
  const id = row(ctx, name, TASKS)
  setBlockKind(ctx, id, 'search')
  setSearchQuery(ctx, id, { filter })
  return id
}

const BACKLOG: FilterNode = { kind: 'tag', op: 'has-any', tags: ['backlog'] }
const OPEN_TASK: FilterNode = { kind: 'not', child: { kind: 'task', state: 'done' } }

export function port(ctx: Ctx, backlog: Backlog): { items: number } {
  const children = (id: string) =>
    ctx.db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(id) as number
  for (const [name, id] of [['Inbox', INBOX], ['Next Up', NEXT_UP], ['Open', OPEN], ['Parked', PARKED], ['Done', DONE]] as const) {
    if ((ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(id) as number) === 0) {
      throw new Error(`✅ Tasks has no ${name} (${id}): the port reads the lists made on 2026-10-19`)
    }
  }
  if (children(OPEN) + children(PARKED) + children(NEXT_UP) > 0) throw new Error('✅ Tasks holds items already: the port runs once')

  for (const id of OLD_BUGS) removeTag(ctx, id, 'bug')
  const bugged = ctx.db.prepare(`SELECT COUNT(*) FROM block_tags WHERE tag = 'bug'`).pluck().get() as number
  if (bugged > 0) throw new Error(`${bugged} other row(s) carry #bug: each would become a backlog task`)

  const fields = makeTagsAndFields(ctx)
  let items = 0
  const made = new Map<string, string>()
  for (const area of backlog.areas) {
    const areaId = row(ctx, area.name, OPEN)
    for (const item of area.items) {
      made.set(item.outcome, makeItem(ctx, item, areaId, fields, false))
      items++
    }
  }
  for (const item of backlog.parked) {
    makeItem(ctx, item, PARKED, fields, true)
    items++
  }
  // The queue: each open stage a row, its first clause the row, the rest
  // under it.
  for (const line of backlog.nextUp) {
    const text = orgText(line)
    const cut = text.search(/\. (?=[A-Z])/)
    const id = row(ctx, safeHeading(cut === -1 ? text : text.slice(0, cut + 1)), NEXT_UP)
    if (cut !== -1) row(ctx, safeHeading(text.slice(cut + 2)), id)
  }

  makeSearch(ctx, 'Waiting on you', {
    kind: 'all',
    children: [
      BACKLOG,
      OPEN_TASK,
      {
        kind: 'any',
        children: [
          { kind: 'tag', op: 'has-any', tags: ['question'] },
          { kind: 'property', key: 'Flags', op: 'has-any', values: [{ type: 'text', raw: 'Ask first', refBlockId: fields.options.get('Ask first')! }] },
        ],
      },
    ],
  })
  makeSearch(ctx, 'Phase 1', {
    kind: 'all',
    children: [BACKLOG, OPEN_TASK, { kind: 'property', key: 'Waits for', op: 'not-exists', values: [] }],
  })
  const bugs = makeSearch(ctx, 'Open bugs', { kind: 'all', children: [{ kind: 'tag', op: 'has-any', tags: ['bug'] }, OPEN_TASK] })
  setBlockView(ctx, bugs, { sort: { by: 'created', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false, showFields: null, showPath: true })
  makeSearch(ctx, 'Shipped this week', {
    kind: 'all',
    children: [BACKLOG, { kind: 'task', state: 'done' }, { kind: 'time', field: 'edited', op: 'within', days: 7 }],
  })
  return { items }
}

// --- running it -------------------------------------------------------------------

const load = (db: Ctx['db'], text: string) =>
  loadWorkspace(db, text, {
    syncTagTemplate: (dd, tag, now) => syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, now),
  })

/** The file's text with the backlog in it, and what the check found. */
export function portText(org: string, md: string): { text: string; items: number; expected: number; roundTrip: boolean; found: number } {
  const backlog = parseTasks(md)
  const dir = mkdtempSync(join(tmpdir(), 'aleph-port-'))
  try {
    const db = openDatabase(dir)
    load(db, org)
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const { items } = port(ctx, backlog)
    const built = renderWorkspace(db).text
    db.close()
    // The services store a field's value as text; a load makes each a node
    // of its own, as the file holds them (`[[id:…][3]]`). The text a load
    // gives is the one written.
    const settled = openDatabase(dir, 'settled.db')
    load(settled, built)
    const text = renderWorkspace(settled).text
    settled.close()

    // The check: loaded again, every item is there, and a save of it
    // writes it back unchanged.
    const again = openDatabase(dir, 'check.db')
    load(again, text)
    const found = again
      .prepare(
        `WITH RECURSIVE under(id) AS (SELECT block_id FROM placements WHERE parent_id IN (?, ?)
           UNION SELECT p.block_id FROM placements p JOIN under u ON p.parent_id = u.id)
         SELECT COUNT(DISTINCT u.id) FROM under u JOIN block_tags t ON t.block_id = u.id
          WHERE t.tag IN ('bug', 'improvement', 'feature', 'question', 'chore')`,
      )
      .pluck()
      .get(OPEN, PARKED) as number
    const roundTrip = renderWorkspace(again).text === text
    again.close()
    return { text, items, expected: backlog.openCount, roundTrip, found }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

function main(): void {
  const orgPath = resolve(arg('org') ?? join(homedir(), 'Documents/showoff/showoff.org').replace(/^~/, homedir()))
  const tasksPath = resolve(arg('tasks') ?? join(import.meta.dirname, '../../../TASKS.md'))
  const before = readFileSync(orgPath, 'utf8')
  const result = portText(before, readFileSync(tasksPath, 'utf8'))
  console.log(`${result.items} items made, ${result.expected} open in ${basename(tasksPath)}, ${result.found} found when loaded again`)
  console.log(`a save of the result writes it back unchanged: ${result.roundTrip ? 'yes' : 'NO'}`)
  if (result.items !== result.expected || result.found !== result.expected || !result.roundTrip) {
    console.error('The check failed: nothing written.')
    process.exitCode = 1
    return
  }
  const out = arg('out')
  if (out !== undefined) {
    writeFileSync(resolve(out), result.text)
    console.log(`written to ${resolve(out)}`)
  }
  if (process.argv.includes('--write')) {
    // The file changed while the port ran: nothing written.
    if (readFileSync(orgPath, 'utf8') !== before) {
      console.error(`${orgPath} changed while the port ran: nothing written. Run it again.`)
      process.exitCode = 1
      return
    }
    const backups = join(homedir(), 'Library/Application Support/Aleph/backups')
    mkdirSync(backups, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backup = join(backups, `${basename(orgPath, '.org')}-before-backlog-port-${stamp}.org`)
    copyFileSync(orgPath, backup)
    const tmp = join(dirname(orgPath), `.${basename(orgPath)}.port-${randomUUID()}`)
    writeFileSync(tmp, result.text)
    renameSync(tmp, orgPath)
    console.log(`the workspace's file is written; the file as it was is kept in ${backup}`)
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(import.meta.filename)) main()
