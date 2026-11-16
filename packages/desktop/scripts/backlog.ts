#!/usr/bin/env -S npx tsx
// The backlog's tool (docs/plans/backlog-in-aleph.md, Working the backlog).
// The backlog lives in the workspace, under 🔘 Aleph › ✅ Tasks; this reads
// it and changes it from outside. A change loads the workspace's folder of
// org files (EA12a, docs/plans/ea12-the-folder-of-org-files.md) into a
// throwaway index, makes the change through Aleph's own services, renders
// the files with Aleph's serializer, checks the result, and writes the files
// it changed, each by a rename, so every heading is written as Aleph writes
// it. A running Aleph reloads them (LR1), and History keeps the version
// before. The trash file, `.aleph/trash.org`, loads and writes with them
// (EA4): what the change puts in the trash is written there first, so that
// reload lists it in the Trash.
//
//   pnpm backlog show [<ref>] [--depth N]   the rows under ✅ Tasks (or <ref>), with ids, tags, fields and notes
//   pnpm backlog apply <ops.json | json>    a batch of changes, written once
//   pnpm backlog apply … --dry-run          the same, with the file left as it is
//   pnpm backlog watch                      a line on stdout for each row that lands in the Inbox
//
// `--workspace <folder>` names another workspace (default showoff, in iCloud Drive since 2026-10-21).
//
// A ref is a block id or a unique start of one (8 characters or more), a
// list (`tasks`, `inbox`, `next-up`, `open`, `parked`, `done`), an area
// under Open by its name (`open/Outliner`), or `$name`, a row an earlier
// `add` in the same batch named. Parked is a row of its own since
// 2026-11-16, the parked items under it (it was a search node from
// 2026-10-19): an item is parked by its fields, `estado` `pausado` and its
// `iniciativa`, and a `move` from its area to `parked`.
//
// The ops, as a JSON array:
//   { "op": "add", "parent": ref, "text": "…", "note"?: "…", "tags"?: ["bug"],
//     "fields"?: { "Plan": "docs/plans/x.md" }, "at"?: at, "as"?: "name", "created"?: when,
//     "query"?: { "filter": … }, "view"?: { "sort": …, "showPath": true } }   a query makes it a search node
//   { "op": "move", "id": ref, "from"?: ref, "to": ref, "at"?: at }
//   { "op": "text", "id": ref, "text": "…" }
//   { "op": "note", "id": ref, "note": "…" }                 ("" clears it)
//   { "op": "query", "id": ref, "query": { "filter": … } }    a search node's query, replaced whole
//   { "op": "tag" | "untag", "id": ref, "tag": "…" }
//   { "op": "field", "id": ref, "field": "Commit", "value": "…" }   adds a value; a single field's replaces it
//   { "op": "field", "id": ref, "field": "iniciativa", "ref": ref }  a value that is a node, by its ref
//   { "op": "unfield", "id": ref, "field": "Waits for" }      every value of the field goes
//   { "op": "tick", "id": ref, "on"?: when } | { "op": "untick", "id": ref }
//   { "op": "remove", "id": ref, "from"?: ref }              its place under `from`; the row goes with its last place
//   { "op": "trash", "id": ref }                             the row to the trash, every place of it with it
//   { "op": "define", "tag": "backlog", "field": "App", "type"?: "text", "multi"?: true,
//     "options"?: ["Desktop", "Phone"] }                     a new field on the tag; options make its values fixed
//   { "op": "definition", "field": "criada", "multi": false }  a field's settings changed, as its settings rows change them
// where `at` is "first", "last" (the default) or { "after": ref }. `from`
// names which place a row placed twice (a tagged row's home is the Library)
// moves or leaves; a row with one place outside the Library needs none.
// In an add's `fields`, a value is text or { "ref": ref }, as in `field`.
// `when` is a local time, "2026-10-18" or "2026-10-18 09:00", for a row
// that records work from before: `created` is the row's `:CREATED:`, and
// `on` the tick's `CLOSED:`; each is its `:UPDATED:` too.

import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { flattenOrgLabel, joinFolder, namedByLayout, scanSections } from '@aleph/org'
import { generateKeyBetween, LIBRARY_BLOCK_ID, NO_VIEW, type BlockView, type SearchQuery } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { loadFiles } from '../electron/main/org-sync/load-files.js'
import { renderFolder } from '../electron/main/org-sync/sync.js'
import { listOrgFiles, readOrgTexts, writeOrgFiles } from '../electron/main/workspace-folder.js'
import type { Ctx } from '../electron/main/services/context.js'
import {
  addPropertyValue,
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  getOptionsContainer,
  getPropertyDefinitions,
  removePropertyValue,
  removeTag,
  setBlockNote,
  setTaskState,
  updateBlock,
  updatePropertyDefinition,
} from '../electron/main/services/blocks.js'
import { deleteRendering } from '../electron/main/services/delete-rendering.js'
import { movePlacement } from '../electron/main/services/placements.js'
import { setBlockKind, setSearchQuery } from '../electron/main/services/search.js'
import { setBlockView } from '../electron/main/services/views.js'
import { trashBlock } from '../electron/main/services/trash.js'
import { refileByCreation } from '../electron/main/services/library-filing.js'
import { positionAfterLast, positionBeforeFirst } from '../electron/main/services/positions.js'
import { fieldRowId } from '../electron/main/services/tag-fields.js'
import { renderTrash } from '../electron/main/org-sync/trash-render.js'
import { TRASH_FILE } from '../electron/main/workspace-trash.js'
import { homeTimeZone } from '../electron/main/workspace-settings.js'
import { readIndexZone } from '../electron/main/org-file-state.js'

// ✅ Tasks and its lists, as made in the workspace on 2026-10-19 (Parked
// made again on 2026-11-16, a row holding its items).
const LISTS: Record<string, string> = {
  tasks: '9a99e57e-be58-443d-833d-34a8e7797c65',
  inbox: 'a746a7ed-07b6-4df3-82f1-7330e0503689',
  'next-up': '7383dff7-27b6-416d-b6d2-a0b520145638',
  open: 'ce02497f-6d82-4483-ab15-6e1b57cae8c4',
  parked: '01a1e5c0-1ea2-70a7-9430-77ae27444af6',
  done: '5ac5c530-957b-4655-b05a-fae7f93f658f',
}

type Db = Ctx['db']
/** A field's value: text (an option by its name), or a node by its ref. */
type FieldValue = string | { ref: string }
type At = 'first' | 'last' | { after: string }
type Op =
  | { op: 'add'; parent: string; text: string; note?: string; tags?: string[]; fields?: Record<string, FieldValue | FieldValue[]>; at?: At; as?: string; created?: string; query?: SearchQuery; view?: Partial<BlockView> }
  | { op: 'move'; id: string; from?: string; to: string; at?: At }
  | { op: 'text'; id: string; text: string }
  | { op: 'note'; id: string; note: string }
  | { op: 'query'; id: string; query: SearchQuery }
  | { op: 'tag' | 'untag'; id: string; tag: string }
  | { op: 'field'; id: string; field: string; value?: string; ref?: string }
  | { op: 'unfield'; id: string; field: string }
  | { op: 'tick'; id: string; on?: string }
  | { op: 'untick'; id: string }
  | { op: 'remove'; id: string; from?: string }
  | { op: 'trash'; id: string }
  | { op: 'define'; tag: string; field: string; type?: string; multi?: boolean; options?: string[] }
  | { op: 'definition'; field: string; multi?: boolean }

// --- the files --------------------------------------------------------------------

/**
 * The folder's org files, by their paths in it, and the trash file's text, as
 * the workspace holds them; with the home zone their times read in
 * (docs/plans/home-time-zone.md).
 */
interface Files {
  org: ReadonlyMap<string, string>
  trash: string
  zone: string
}

const load = (db: Db, files: Files) => loadFiles(db, joinFolder(files.org).text, { zone: files.zone, trash: files.trash })

/** The files as Aleph writes the index. */
function render(db: Db): Files {
  const { files, written } = renderFolder(db)
  return { org: files, trash: renderTrash(db, written).text, zone: readIndexZone(db) }
}

/** The org files whose text `b` changed from `a`: a text for each written, null for each gone. */
function changes(a: Files, b: Files): Map<string, string | null> {
  const out = new Map<string, string | null>()
  for (const [path, text] of b.org) if (a.org.get(path) !== text) out.set(path, text)
  for (const path of a.org.keys()) if (!b.org.has(path)) out.set(path, null)
  return out
}

const same = (a: Files, b: Files) => a.trash === b.trash && changes(a, b).size === 0

/** The workspace in `folder`: the org files a load reads, and the trash file. */
function readFiles(folder: string): Files {
  const org = readOrgTexts(folder, [...listOrgFiles(folder).keys()].filter(namedByLayout))
  return { org, trash: readTrash(folder), zone: homeTimeZone(folder) }
}

/** A throwaway index of the two files, handed to `use`, then gone. */
function withIndex<T>(files: Files, use: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-backlog-'))
  const db = openDatabase(dir)
  try {
    load(db, files)
    return use({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The trash file in `folder`, empty when there is none. */
function readTrash(folder: string): string {
  try {
    return readFileSync(join(folder, '.aleph', TRASH_FILE), 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw e
  }
}

/** Write `text` to `path` by a rename, as Aleph writes its files. */
function writeByRename(path: string, text: string): void {
  const tmp = `${path}.backlog-${randomUUID()}`
  writeFileSync(tmp, text)
  renameSync(tmp, path)
}

// --- refs and places --------------------------------------------------------------

function resolveRef(db: Db, ref: string, named: Map<string, string>): string {
  if (ref.startsWith('$')) {
    const id = named.get(ref.slice(1))
    if (id === undefined) throw new Error(`no row named ${ref} earlier in the batch`)
    return id
  }
  const list = LISTS[ref]
  if (list !== undefined) return list
  if (ref.startsWith('open/')) {
    const name = ref.slice(5)
    const ids = db
      .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
      .pluck()
      .all(LISTS.open, name) as string[]
    if (ids.length !== 1) throw new Error(`${ids.length === 0 ? 'no' : 'more than one'} area named “${name}” under Open`)
    return ids[0]!
  }
  if (ref.length < 8) throw new Error(`“${ref}” is too short for an id`)
  const ids = db.prepare('SELECT id FROM blocks WHERE id LIKE ?').pluck().all(`${ref}%`) as string[]
  if (ids.length !== 1) throw new Error(`${ids.length === 0 ? 'no row' : 'more than one row'} with an id starting ${ref}`)
  return ids[0]!
}

/** The place of `blockId` under `parentId`, or its one place outside the Library. */
function placementOf(db: Db, blockId: string, parentId: string | null): string {
  const rows = db
    .prepare('SELECT id, parent_id AS parent FROM placements WHERE block_id = ?')
    .all(blockId) as Array<{ id: string; parent: string | null }>
  const fit = rows.filter((r) => (parentId === null ? r.parent !== LIBRARY_BLOCK_ID : r.parent === parentId))
  if (fit.length !== 1) {
    throw new Error(`${blockId} has ${fit.length} places${parentId === null ? ' outside the Library: name one with "from"' : ` under ${parentId}`}`)
  }
  return fit[0]!.id
}

function positionAt(db: Db, parentId: string, at: At | undefined, named: Map<string, string>): string {
  if (at === undefined || at === 'last') return positionAfterLast(db, parentId)
  if (at === 'first') return positionBeforeFirst(db, parentId)
  const after = resolveRef(db, at.after, named)
  const siblings = db
    .prepare('SELECT block_id AS id, position FROM placements WHERE parent_id = ? ORDER BY position')
    .all(parentId) as Array<{ id: string; position: string }>
  const i = siblings.findIndex((s) => s.id === after)
  if (i === -1) throw new Error(`${after} is not under ${parentId}`)
  return generateKeyBetween(siblings[i]!.position, siblings[i + 1]?.position ?? null)
}

/** A local time, "2026-10-18" or "2026-10-18 09:00", in ms. */
function localTime(when: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/.exec(when)
  if (m === null) throw new Error(`“${when}” is no time: write 2026-10-18 or 2026-10-18 09:00`)
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime()
}

// --- fields -------------------------------------------------------------------------

function definitionNamed(ctx: Ctx, field: string) {
  const def = getPropertyDefinitions(ctx).find((d) => d.name === field)
  if (def === undefined) throw new Error(`no field named “${field}”`)
  return def
}

/** Every value of the field on the block goes. */
function clearField(ctx: Ctx, blockId: string, defId: string): number {
  const values = ctx.db
    .prepare('SELECT id FROM block_property_values WHERE property_id = ?')
    .pluck()
    .all(fieldRowId(blockId, defId)) as string[]
  for (const v of values) removePropertyValue(ctx, v)
  return values.length
}

/** A value of the field on the block: one more on a multi field, the one value on a single field. */
function addFieldValue(ctx: Ctx, blockId: string, field: string, given: FieldValue, named: Map<string, string>): void {
  const def = definitionNamed(ctx, field)
  let value: string
  let ref: string | null = null
  if (typeof given !== 'string') {
    // A node: its link, labelled with its name as a picked value is.
    ref = resolveRef(ctx.db, given.ref, named)
    const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ref) as string
    value = flattenOrgLabel(content)
  } else if (def.valuesMode === 'fixed') {
    value = given
    const container = getOptionsContainer(ctx, def.id)
    ref = container === null
      ? null
      : ((ctx.db
          .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
          .pluck()
          .get(container, value) as string | undefined) ?? null)
    if (ref === null) throw new Error(`“${value}” is none of ${field}'s options`)
  } else {
    value = given
  }
  if (!def.multi) clearField(ctx, blockId, def.id)
  addPropertyValue(ctx, { id: fieldRowId(blockId, def.id), blockId, propertyId: def.id }, value, ref)
}

// --- the ops -------------------------------------------------------------------------

function applyOp(ctx: Ctx, op: Op, named: Map<string, string>): string {
  const { db } = ctx
  const ref = (r: string) => resolveRef(db, r, named)
  switch (op.op) {
    case 'add': {
      const parent = ref(op.parent)
      const id = createBlock(ctx, op.text, null, parent, positionAt(db, parent, op.at, named)).block.id
      for (const tag of op.tags ?? []) addTag(ctx, id, tag)
      if (op.note !== undefined) setBlockNote(ctx, id, op.note)
      for (const [field, values] of Object.entries(op.fields ?? {})) {
        for (const v of Array.isArray(values) ? values : [values]) addFieldValue(ctx, id, field, v, named)
      }
      if (op.query !== undefined) {
        setBlockKind(ctx, id, 'search')
        setSearchQuery(ctx, id, op.query)
      }
      if (op.view !== undefined) setBlockView(ctx, id, { ...NO_VIEW, ...op.view })
      if (op.created !== undefined) {
        const t = localTime(op.created)
        db.prepare('UPDATE blocks SET created_at = ?, updated_at = ? WHERE id = ?').run(t, t, id)
        // The Library keeps its pages in the order they were made (EA12).
        refileByCreation(db, id)
      }
      if (op.as !== undefined) named.set(op.as, id)
      return `added ${id} under ${parent}: ${op.text.slice(0, 60)}`
    }
    case 'move': {
      const id = ref(op.id)
      const to = ref(op.to)
      movePlacement(ctx, placementOf(db, id, op.from === undefined ? null : ref(op.from)), to, positionAt(db, to, op.at, named))
      return `moved ${id} under ${to}`
    }
    case 'text': {
      const id = ref(op.id)
      const type = db.prepare('SELECT type FROM blocks WHERE id = ?').pluck().get(id) as string | null
      updateBlock(ctx, id, op.text, type)
      return `text of ${id}: ${op.text.slice(0, 60)}`
    }
    case 'query': {
      const id = ref(op.id)
      const kind = db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(id) as string | null
      if (kind !== 'search') throw new Error(`${id} is no search node`)
      setSearchQuery(ctx, id, op.query)
      return `query of ${id}`
    }
    case 'note': {
      const id = ref(op.id)
      setBlockNote(ctx, id, op.note)
      return `note of ${id}`
    }
    case 'tag':
      addTag(ctx, ref(op.id), op.tag)
      return `tagged ${op.id} #${op.tag}`
    case 'untag':
      removeTag(ctx, ref(op.id), op.tag)
      return `untagged ${op.id} #${op.tag}`
    case 'field': {
      const id = ref(op.id)
      const value: FieldValue | undefined = op.ref !== undefined ? { ref: op.ref } : op.value
      if (value === undefined) throw new Error('a field op takes a value or a ref')
      addFieldValue(ctx, id, op.field, value, named)
      return `${op.field} of ${id}: ${op.value ?? op.ref}`
    }
    case 'unfield': {
      const id = ref(op.id)
      const n = clearField(ctx, id, definitionNamed(ctx, op.field).id)
      return `${op.field} of ${id}: ${n} value(s) gone`
    }
    case 'tick':
    case 'untick': {
      const id = ref(op.id)
      setTaskState(ctx, id, op.op === 'tick' ? 'done' : 'todo')
      if (op.op === 'tick' && op.on !== undefined) {
        const t = localTime(op.on)
        db.prepare(`UPDATE blocks SET closed_at = ?, updated_at = ? WHERE id = ? AND task_state = 'done'`).run(t, t, id)
      }
      return `${op.op === 'tick' ? 'ticked' : 'unticked'} ${id}`
    }
    case 'remove': {
      const id = ref(op.id)
      deleteRendering(ctx, placementOf(db, id, op.from === undefined ? null : ref(op.from)))
      return `removed ${id}${op.from === undefined ? '' : ` from ${op.from}`}`
    }
    case 'trash': {
      // What Delete on its last place does to a node: the file then writes
      // none of its places, and the rows only it held go with it.
      const id = ref(op.id)
      trashBlock(ctx, id)
      return `trashed ${id}`
    }
    case 'define': {
      // What a new field in a tag's Fields makes: its definition under
      // Properties, its Options when its values are fixed, and the binding.
      if (getPropertyDefinitions(ctx).some((d) => d.name === op.field)) throw new Error(`a field named “${op.field}” exists already`)
      const def = createPropertyDefinition(ctx, op.field, op.type ?? 'text', op.multi ?? false).id
      if (op.options !== undefined) {
        updatePropertyDefinition(ctx, def, { valuesMode: 'fixed' })
        const container = getOptionsContainer(ctx, def)
        if (container === null) throw new Error(`a ${op.type ?? 'text'} field takes no options`)
        for (const name of op.options) createBlock(ctx, name, null, container, positionAfterLast(db, container))
      }
      addTagProperty(ctx, op.tag, def)
      return `defined ${op.field} on #${op.tag}: ${def}`
    }
    case 'definition': {
      // A field's settings, through the service its settings rows call: a
      // field a variable sets stays single whatever the patch says.
      const def = definitionNamed(ctx, op.field)
      const after = updatePropertyDefinition(ctx, def.id, op.multi === undefined ? {} : { multi: op.multi })
      return `${op.field}: multi ${after.multi}`
    }
    default:
      throw new Error(`unknown op: ${JSON.stringify(op)}`)
  }
}

/** The two files with the ops made, checked; throws when a check fails. */
export function applyOps(before: Files, ops: Op[]): { files: Files; log: string[] } {
  // A full render of a file Aleph didn't write would rewrite headings the
  // ops never touch: refused, so a change writes only what it says.
  const canonical = withIndex(before, (ctx) => same(render(ctx.db), before))
  if (!canonical) throw new Error('the files are not as Aleph writes them (an edit made outside it?): let Aleph save them, then run again')
  const log: string[] = []
  const built = withIndex(before, (ctx) => {
    const named = new Map<string, string>()
    ctx.db.transaction(() => {
      for (const op of ops) log.push(applyOp(ctx, op, named))
    })()
    return render(ctx.db)
  })
  // The services keep a field's value as text; a load makes each a node of
  // its own, as the file holds them. The text a load gives is the one written,
  // and a save of it must write it back unchanged.
  const files = withIndex(built, (ctx) => render(ctx.db))
  if (!withIndex(files, (ctx) => same(render(ctx.db), files))) throw new Error('a save of the result would change it: nothing written')
  return { files, log }
}

// --- show -------------------------------------------------------------------------------

function fieldsOf(db: Db, blockId: string): string[] {
  const rows = db
    .prepare(
      `SELECT d.content AS name, COALESCE(NULLIF(v.value, ''), r.content) AS value
         FROM block_properties bp
         JOIN blocks d ON d.id = bp.property_id
         JOIN block_property_values v ON v.property_id = bp.id
         LEFT JOIN blocks r ON r.id = v.ref_block_id
        WHERE bp.block_id = ? ORDER BY d.content, v.position`,
    )
    .all(blockId) as Array<{ name: string; value: string }>
  const byName = new Map<string, string[]>()
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r.value])
  return [...byName].map(([name, values]) => `${name}: ${values.join(', ')}`)
}

export function show(db: Db, rootId: string, depth: number): string[] {
  const out: string[] = []
  const children = db.prepare(
    `SELECT b.id, b.content, b.note, b.task_state AS task, b.kind
       FROM placements p JOIN blocks b ON b.id = p.block_id
      WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position`,
  )
  const tags = db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY created_at').pluck()
  // The shortest start of an id, 8 characters or more, that names it alone:
  // a UUIDv7 starts with its time (EA12c), so rows made in one minute share
  // their first 8.
  const sharing = db.prepare('SELECT COUNT(*) FROM blocks WHERE id LIKE ?').pluck()
  const short = (id: string) => {
    let n = 8
    while (n < id.length && (sharing.get(`${id.slice(0, n)}%`) as number) > 1) n++
    return id.slice(0, n)
  }
  const walk = (parent: string, level: number) => {
    for (const r of children.all(parent) as Array<{ id: string; content: string; note: string; task: string | null; kind: string | null }>) {
      const box = r.task === 'done' ? '[x] ' : r.task === 'todo' ? '[ ] ' : ''
      const tagged = (tags.all(r.id) as string[]).map((t) => ` #${t}`).join('')
      const kind = r.kind === 'search' ? ' (search)' : ''
      const pad = '  '.repeat(level)
      out.push(`${pad}${short(r.id)} ${box}${r.content}${tagged}${kind}`)
      for (const f of fieldsOf(db, r.id)) out.push(`${pad}         · ${f}`)
      if (r.note !== '') out.push(`${pad}         ‣ ${r.note}`)
      if (level + 1 < depth) walk(r.id, level + 1)
    }
  }
  walk(rootId, 0)
  return out
}

// --- watch ------------------------------------------------------------------------------

/** The Inbox's rows in `text`, by id, with their headings' text. */
function inboxRows(text: string): Map<string, string> {
  const sections = scanSections(text)
  const rows = new Map<string, string>()
  for (const id of sections.byId.get(LISTS.inbox!)?.children ?? []) {
    rows.set(id, (sections.byId.get(id)?.own.split('\n')[0] ?? '').trim())
  }
  return rows
}

function watchInbox(folder: string): void {
  const text = () => joinFolder(readFiles(folder).org).text
  let seen = new Set(inboxRows(text()).keys())
  console.error(`watching the Inbox of ${folder}: ${seen.size} rows there now`)
  let timer: NodeJS.Timeout | null = null
  // The folder and the layout's folders in it, since Aleph and this tool
  // write each file by a rename.
  watch(folder, { recursive: true }, (_event, name) => {
    if (name !== null && !namedByLayout(name)) return
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      let rows: Map<string, string>
      try {
        rows = inboxRows(text())
      } catch {
        return
      }
      for (const [id, text] of rows) if (!seen.has(id)) console.log(`inbox: ${id} ${text}`)
      seen = new Set(rows.keys())
    }, 500)
  })
}

// --- running it -------------------------------------------------------------------------

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

function readOps(source: string): Op[] {
  const json = source.trimStart().startsWith('[') ? source : readFileSync(resolve(source), 'utf8')
  const ops = JSON.parse(json) as unknown
  if (!Array.isArray(ops)) throw new Error('the ops are a JSON array')
  return ops as Op[]
}

function main(): void {
  const folder = resolve(arg('workspace')?.replace(/^~/, homedir()) ?? join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs/showoff'))
  const valued = new Set(['--workspace', '--depth'])
  const [command, operand] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1] ?? ''))
  if (command === 'show') {
    const depth = Number(arg('depth') ?? 2)
    withIndex(readFiles(folder), (ctx) => {
      const root = resolveRef(ctx.db, operand ?? 'tasks', new Map())
      for (const line of show(ctx.db, root, depth)) console.log(line)
    })
  } else if (command === 'apply') {
    if (operand === undefined) throw new Error('apply takes the ops: a JSON file or a JSON array')
    const before = readFiles(folder)
    const { files, log } = applyOps(before, readOps(operand))
    for (const line of log) console.log(line)
    if (process.argv.includes('--dry-run')) {
      console.log('dry run: nothing written')
      return
    }
    if (!same(readFiles(folder), before)) {
      throw new Error(`a file in ${folder}, or its trash file, changed while the tool ran: nothing written, run it again`)
    }
    // The trash file first: a running Aleph reloads at the org files'
    // write, and finds the rows there to list.
    if (files.trash !== before.trash) {
      mkdirSync(join(folder, '.aleph'), { recursive: true })
      writeByRename(join(folder, '.aleph', TRASH_FILE), files.trash)
    }
    // The org files it changed, each by a rename, several behind a list.
    const staging = mkdtempSync(join(tmpdir(), 'aleph-backlog-write-'))
    try {
      const written = changes(before, files)
      writeOrgFiles(folder, staging, written)
      console.log(`written: ${[...written.keys()].join(', ') || 'nothing'}`)
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
  } else if (command === 'watch') {
    watchInbox(folder)
  } else {
    console.error('pnpm backlog show [<ref>] [--depth N] | apply <ops> [--dry-run] | watch   (see scripts/backlog.ts)')
    process.exitCode = 1
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    main()
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e))
    process.exitCode = 1
  }
}
