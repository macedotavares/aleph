// The reload by heading (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md): over random edits made outside
// Aleph, it leaves the index holding what a full load of the new text builds.
//
// Each case loads the corpus (`corpus/`), takes the files a save writes as the text the index holds, edits that text as
// Emacs or a script would, then reloads one index by heading and loads a fresh one, and compares the two. A heading the
// edit gave no id gets a fresh one in each, so the comparison reads such an id by where it sits and what it says.
//
// The fresh load takes the note of what the reloaded index lists as behind (EA15b part 2d, `behindNote`, read after the
// reload): a reload builds what a load of the new text with the note builds. A node renamed outside Aleph is listed by
// the reload, and its holders' lines, which still hold the old name, read as following it in both.
//
// In steps (EA15b part 4, step 7, docs/plans/ea15-the-budgets.md): a reload of many headings runs its writes a slice a
// tick (`planReload`, `reloadByFilesLong`). Each walk drives one reload in ten through its plan's steps one at a time, in
// a transaction held open across them, and holds it to the same comparison.
//
// Both sides are built by the load's own passes: the reload runs them over both texts and writes what reads otherwise
// (docs/engine.md, Launch, reload and the kept index), so a change to a pass, made alike on both sides, passes every walk
// here (test audit MC5). What the load builds is held by load-version.test.ts's digest of every table, kept-index.test.ts
// (the services against a load), clone-repairs.test.ts, and the files that write an expected text (serialize-canonical,
// bare-link-lines, row-ids-and-times, emacs-roundtrip). With `convertSoleLinkWrappers` switched off (Table 2.1, row 9 of
// docs/test-audit.md), every walk here passed, and two cases of clone-repairs and kept-index's case for a row that is one link failed (ME5).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadBroadcast, loadFiles } from './load-files.js'
import { reloadByFiles, reloadByFilesLong, type FilesReload, type FilesReloaded, type Turn } from './reload-files.js'
import { planReload, planReloadSteps, reloadByHeading } from './reload-plan.js'
import { textsInPart } from './reload-parts.js'
import type { ReloadPlan, Reloaded, WorkspaceTexts } from './reload-types.js'
import { renderFolder, renderWorkspace } from './sync.js'
import { joinFolder, splitText } from '@aleph/org'
import { dayHeading, hostTimeZone, monthHeading, present, yearBlockId } from '@aleph/shared'
import { corpusText, graphDiff, graphOf } from './test-support.js'
import { renderTrash } from './trash-render.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import { addPropertyValue } from '../services/block-properties.js'
import { behindNote, type BehindEntry } from '../services/labels-behind.js'
import { loadWorkspace } from './load.js'
import { throughFolder } from './test-support.js'
import { DIRECTOR, FILM, SOURCE, WRITE, valueBlockOf } from '../../../test-support/writer-workspace.js'
import { listRowsApart } from '../../../test-support/list-rows.js'
import { writtenValues } from '../../../test-support/org-text.js'

const NOW = Date.UTC(2026, 9, 28, 12)
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu
const ANCHOR = '00000000-0000-0000-0000-0000000000'

const corpus: WorkspaceTexts = {
  text: corpusText(),
  trash: readFileSync(join(import.meta.dirname, 'corpus', 'trash.org'), 'utf8'),
}

/** A seeded generator, so a failing case can be run again. */
function rng(seed: number): () => number {
  let x = seed * 2654435761 + 1
  return () => {
    x = (x ^ (x << 13)) >>> 0
    x = (x ^ (x >>> 17)) >>> 0
    x = (x ^ (x << 5)) >>> 0
    return x / 4294967296
  }
}

// ---------------------------------------------------------------------------
// Edits to the text, as an editor outside Aleph makes them
// ---------------------------------------------------------------------------

interface Heading {
  /** Its line. */
  at: number
  /** The line after its subtree. */
  end: number
  level: number
  id: string | null
  /** Its title, the stars and the tags left out. */
  title: string
  tags: string[]
}

const DRAWER_ID = /^:ID:\s+(\S+)\s*$/u

function headings(lines: readonly string[]): Heading[] {
  const out: Heading[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\*+) (.*)$/u.exec(present(lines[i]))
    if (m === null) continue
    let id: string | null = null
    if (lines[i + 1] === ':PROPERTIES:' || /^(SCHEDULED|DEADLINE|CLOSED):/u.test(lines[i + 1] ?? '')) {
      for (let j = i + 1; j < lines.length && !/^\*+ /u.test(present(lines[j])) && lines[j] !== ':END:'; j++) {
        const d = DRAWER_ID.exec(present(lines[j]))
        if (d) id = present(d[1])
      }
    }
    const t = present(/^(.*?)(?:\s+:([\w@#%:]+):)?\s*$/u.exec(present(m[2])))
    out.push({ at: i, end: lines.length, level: present(m[1]).length, id, title: present(t[1]), tags: t[2] ? t[2].split(':').filter(Boolean) : [] })
  }
  for (let i = 0; i < out.length; i++) {
    const next = out.slice(i + 1).find(h => h.level <= present(out[i]).level)
    present(out[i]).end = next?.at ?? lines.length
  }
  return out
}

/** An edit to the org file's lines, and to the trash file's, which another writer's trash and restore change. */
type Edit = (lines: string[], pick: <T>(xs: readonly T[]) => T, n: number, trash: string[]) => string | null

const isAnchor = (h: Heading) => h.id?.startsWith(ANCHOR) === true
const below = (lines: string[], root: string) => {
  const hs = headings(lines)
  const r = hs.find(h => h.id === root)
  return r === undefined ? [] : hs.filter(h => h.at > r.at && h.at < r.end)
}
const HOME = '00000000-0000-0000-0000-000000000008'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
// The corpus's trail, Lunch with Ana → Ana, and its "mentions" row.
const TRAIL = 'd641b38f-5e2f-47dc-aafc-32c2c6a12c2f'
const TRAIL_MENTIONS = '30322c70-0bdf-4027-b182-3a8aac6b63f2'

const headingLine = (h: Heading, title: string, tags: string[]) =>
  `${'*'.repeat(h.level)} ${title}${tags.length > 0 ? `  :${tags.join(':')}:` : ''}`

/** Rows a page holds: under Home, the Library and the calendar's days. */
const rows = (lines: string[]) =>
  [...below(lines, HOME), ...below(lines, LIBRARY), ...below(lines, CALENDAR).filter(h => h.level > 5)].filter(h => !isAnchor(h))

const EDITS: Record<string, Edit> = {
  retitle(lines, pick, n) {
    const h = pick(headings(lines).filter(h => h.id !== null && !isAnchor(h)))
    lines[h.at] = headingLine(h, `${h.title} edited ${n}`, h.tags)
    return `retitle ${String(h.id)}`
  },
  addSibling(lines, pick, n) {
    const h = pick(rows(lines))
    const withId = n % 2 === 0
    const text = [`${'*'.repeat(h.level)} Added ${n}`, ...(withId ? [':PROPERTIES:', `:ID: 33333333-0000-4000-a000-${String(n).padStart(12, '0')}`, ':END:'] : [])]
    lines.splice(h.end, 0, ...text)
    return `add after ${h.title}${withId ? ' with an id' : ''}`
  },
  addChild(lines, pick, n) {
    const h = pick(rows(lines).filter(h => h.id !== null))
    let at = h.at + 1
    while (at < lines.length && !/^\*+ /u.test(present(lines[at]))) at++
    lines.splice(at, 0, `${'*'.repeat(h.level + 1)} Child ${n}`)
    return `add under ${h.title}`
  },
  remove(lines, pick) {
    const h = pick(rows(lines))
    lines.splice(h.at, h.end - h.at)
    return `remove ${h.title}`
  },
  move(lines, pick) {
    const hs = rows(lines)
    const h = pick(hs)
    const target = pick(hs.filter(t => t.at < h.at || t.at >= h.end))
    const cut = lines.slice(h.at, h.end).map(l => (/^\*+ /u.test(l) ? l.replace(/^\*+/u, s => '*'.repeat(s.length - h.level + target.level + 1)) : l))
    // Into the target, as its last child; the lines after it shift once it goes.
    const at = target.end
    if (at > h.at) {
      lines.splice(at, 0, ...cut)
      lines.splice(h.at, h.end - h.at)
    } else {
      lines.splice(h.at, h.end - h.at)
      lines.splice(at, 0, ...cut)
    }
    return `move ${h.title} under ${target.title}`
  },
  copy(lines, pick) {
    const h = pick(rows(lines).filter(h => h.id !== null))
    lines.splice(h.end, 0, ...lines.slice(h.at, h.end))
    return `copy ${h.title} with its ids`
  },
  copyElsewhere(lines, pick) {
    // Pasted with its ids under another row, in Home, a page or a day: in another file, often.
    const hs = rows(lines)
    const h = pick(hs.filter(h => h.id !== null))
    const target = pick(hs.filter(t => t.id !== null && (t.at < h.at || t.at >= h.end)))
    const copy = lines.slice(h.at, h.end).map(l => (/^\*+ /u.test(l) ? l.replace(/^\*+/u, s => '*'.repeat(s.length - h.level + target.level + 1)) : l))
    lines.splice(target.end, 0, ...copy)
    return `copy ${h.title} with its ids under ${target.title}`
  },
  tag(lines, pick) {
    const h = pick(rows(lines).filter(h => h.id !== null))
    const tag = pick(['task', 'event', 'snippet', 'brand_new'])
    if (h.tags.includes(tag)) return null
    lines[h.at] = headingLine(h, h.title, [...h.tags, tag])
    return `tag ${h.title} #${tag}`
  },
  untag(lines, pick) {
    const h = pick(rows(lines).filter(h => h.tags.length > 0))
    lines[h.at] = headingLine(h, h.title, h.tags.slice(1))
    return `untag ${h.title}`
  },
  value(lines, pick, n) {
    const h = pick(rows(lines).filter(h => h.id !== null && lines[h.at + 1] === ':PROPERTIES:'))
    const line = pick([
      ':status: [[id:fc000000-0000-4000-a000-000000000001][Todo]]',
      ':status: [[id:fc000000-0000-4000-a000-000000000003][Done]]',
      `:mood: calm ${n}`,
      ':rating: 4',
      ':hora: <2026-11-02 Mon>',
    ])
    const end = lines.indexOf(':END:', h.at)
    const key = present(line.split(' ')[0])
    const was = lines.slice(h.at + 1, end).findIndex(l => l.startsWith(`${key} `))
    if (was >= 0) lines[h.at + 1 + was] = line
    else lines.splice(end, 0, line)
    return `${h.title} ${line}`
  },
  note(lines, pick, n) {
    const h = pick(rows(lines).filter(h => h.id !== null && lines[h.at + 1] === ':PROPERTIES:'))
    lines.splice(lines.indexOf(':END:', h.at) + 1, 0, `A line typed in Emacs, ${n}.`)
    return `note on ${h.title}`
  },
  link(lines, pick) {
    const h = pick(rows(lines).filter(h => h.id !== null))
    const target = pick(headings(lines).filter(t => t.id !== null && !isAnchor(t) && t.id !== h.id))
    let at = h.at + 1
    while (at < lines.length && !/^\*+ /u.test(present(lines[at]))) at++
    lines.splice(at, 0, `${'*'.repeat(h.level + 1)} [[id:${String(target.id)}][${target.title.replace(/[[\]]/gu, '')}]]`)
    return `place ${target.title} under ${h.title}`
  },
  bareLink(lines, pick) {
    // A link with no label typed alone on a heading: a place of its node, as
    // one with its label is (the user's answer, 2026-11-26).
    const h = pick(rows(lines).filter(h => h.id !== null))
    const target = pick(headings(lines).filter(t => t.id !== null && !isAnchor(t) && t.id !== h.id))
    let at = h.at + 1
    while (at < lines.length && !/^\*+ /u.test(present(lines[at]))) at++
    lines.splice(at, 0, `${'*'.repeat(h.level + 1)} [[${pick(['id', 'ref'])}:${String(target.id)}]]`)
    return `place ${target.title} under ${h.title} with no label`
  },
  unlink(lines, pick) {
    const h = pick(headings(lines).filter(h => h.id === null && /^\[\[(id|ref):[^\]]+\](?:\[[^\]]*\])?\]$/u.test(h.title) && h.end === h.at + 1))
    lines.splice(h.at, 1)
    return `remove the line placing ${h.title}`
  },
  task(lines, pick) {
    const h = pick(rows(lines).filter(h => h.id !== null))
    const m = /^(TODO|DONE) (.*)$/u.exec(h.title)
    const title = m === null ? `TODO ${h.title}` : m[1] === 'TODO' ? `DONE ${String(m[2])}` : present(m[2])
    lines[h.at] = headingLine(h, title, h.tags)
    return `task ${title}`
  },
  renameField(lines, pick, n) {
    const h = pick(below(lines, PROPERTIES).filter(h => h.level === 3))
    lines[h.at] = headingLine(h, `${h.title}${n % 3}`, h.tags)
    return `rename the field ${h.title}`
  },
  renameTag(lines, pick, n) {
    const h = pick(below(lines, TAGS).filter(h => h.level === 3))
    lines[h.at] = headingLine(h, `${h.title}_${n % 3}`, [])
    return `rename the tag ${h.title}`
  },
  bind(lines, pick) {
    const fields = pick(below(lines, TAGS).filter(h => h.level === 4 && h.title === 'Fields'))
    const def = pick(below(lines, PROPERTIES).filter(h => h.level === 3 && h.id !== null))
    lines.splice(fields.end, 0, `***** [[ref:${String(def.id)}][${def.title}]]`)
    return `bind ${def.title}`
  },
  templateRow(lines, pick, n) {
    const t = pick(below(lines, TAGS).filter(h => h.level === 4 && h.title === 'Template'))
    lines.splice(t.end, 0, `***** Template row ${n}`)
    return 'a template row'
  },
  day(lines, pick, n) {
    const month = pick(below(lines, CALENDAR).filter(h => h.level === 4))
    const m = /^(\d{4})-(\d{2})/u.exec(month.title)
    if (m === null) return null
    const d = 1 + (n % 27)
    const date = new Date(Number(m[1]), Number(m[2]) - 1, d)
    const name = date.toLocaleDateString('en-US', { weekday: 'long' })
    lines.splice(month.end, 0, `***** ${String(m[1])}-${String(m[2])}-${String(d).padStart(2, '0')} ${name}`, `****** On that day, ${n}`)
    return `a day typed in ${month.title}`
  },
  trashRow(lines, pick, n, trash) {
    // Another writer's trash: the subtree leaves the org file for the trash file.
    const hs = headings(lines)
    const h = pick(rows(lines).filter(h => h.id !== null))
    const parent = [...hs].reverse().find(p => p.at < h.at && p.level < h.level)
    if (parent === undefined || parent.id === null) return null
    const prev = [...hs].reverse().find(p => p.at < h.at && p.level === h.level && p.at > parent.at)
    const cut = lines.splice(h.at, h.end - h.at).map(l => (/^\*+ /u.test(l) ? l.slice(h.level - 1) : l))
    const end = cut.indexOf(':END:')
    if (end === -1) return null
    const minute = 10 + (n % 40)
    const from = `:TRASHED_FROM: [[id:${parent.id}][${parent.title}]]${prev?.id ? ` after [[id:${prev.id}][${prev.title}]]` : ''}`
    cut.splice(end, 0, `:TRASHED: [2026-10-28 Wed 11:${minute}]`, from)
    trash.splice(trash.length - (trash.at(-1) === '' ? 1 : 0), 0, ...cut)
    return `trash ${h.title}`
  },
  restoreRow(lines, pick, _n, trash) {
    // Another writer's restore: the entry goes back to the org file, under Home.
    const entries = headings(trash).filter(h => h.level === 1)
    const e = pick(entries)
    const cut = trash.splice(e.at, e.end - e.at).filter(l => !l.startsWith(':TRASHED'))
    const home = present(headings(lines).find(h => h.id === HOME))
    lines.splice(home.end, 0, ...cut.map(l => (/^\*+ /u.test(l) ? `**${l}` : l)))
    return `restore ${e.title}`
  },
  forgetRow(_lines, pick, _n, trash) {
    // Another writer's delete for good: the entry leaves the trash file.
    const e = pick(headings(trash).filter(h => h.level === 1))
    trash.splice(e.at, e.end - e.at)
    return `delete ${e.title} for good`
  },
  // The shapes of docs/plans/leaner-files.md, as an older file meets them.
  bareDay(lines, pick) {
    // A day's drawer taken off: a load gives it the id its date gives it.
    const h = pick(below(lines, CALENDAR).filter(h => h.level === 5 && lines[h.at + 1] === ':PROPERTIES:'))
    const end = lines.indexOf(':END:', h.at)
    lines.splice(h.at + 1, end - h.at)
    return `bare ${h.title}`
  },
  propertyAsDrawer(lines, pick) {
    // A property heading's link line written back as its title and a
    // `:PROPERTY:` drawer, as a hand edit or a History version brings it.
    const at = pick(
      lines.flatMap((l, i) => {
        const m = /^(\*+) \[\[id:[^\]]+\]\[.*\]\]$/u.exec(l)
        if (m === null) return []
        // Its Properties heading, a level up, holds the marker.
        for (let j = i - 1; j >= 0; j--) {
          const up = /^(\*+) /u.exec(present(lines[j]))
          if (up === null) continue
          if (present(up[1]).length >= present(m[1]).length) continue
          return present(up[1]).length === present(m[1]).length - 1 && lines[j + 1] === ':PROPERTIES:' && lines[j + 2] === ':KIND: properties' ? [i] : []
        }
        return []
      }),
    )
    const m = present(/^(\*+) \[\[id:([^\]]+)\]\[(.*)\]\]$/u.exec(present(lines[at])))
    const title = present(m[3]).replaceAll('\u200b', '')
    lines.splice(at, 1, `${String(m[1])} ${title}`, ':PROPERTIES:', `:PROPERTY: ${String(m[2])}`, ':END:')
    return `property ${title} with a drawer`
  },
  freeTypeOn(lines, pick) {
    // A definition's default type or multi written out, as an older file holds it.
    const p = present(headings(lines).find(h => h.id === PROPERTIES))
    const defs = headings(lines).filter(h => h.at > p.at && h.at < p.end && h.level === p.level + 1 && h.id !== null)
    const d = pick(defs)
    const end = lines.indexOf(':END:', d.at)
    const drawer = lines.slice(d.at + 1, end)
    const choices = [...(drawer.some(l => l.startsWith(':TYPE: ')) ? [] : [':TYPE: free']), ...(drawer.some(l => l.startsWith(':MULTI: ')) ? [] : [':MULTI: true'])]
    if (choices.length === 0) return null
    const line = pick(choices)
    // After its id and times, where the writer wrote it.
    let at = d.at + 2
    while (at < end && /^:(ID|CREATED|UPDATED|TYPE): /u.test(present(lines[at]))) at++
    lines.splice(at, 0, line)
    return `${line} written on ${d.title}`
  },
  placeValue(lines, pick) {
    // A link line naming a value's node, typed under a row: a second place of
    // a node that lived in its field alone (docs/plans/values-as-places.md).
    const hs = headings(lines)
    const values = hs.filter(v => {
      if (v.id === null) return false
      const outline = [...hs].reverse().find(up => up.at < v.at && up.level <= v.level - 2)
      return outline !== undefined && outline.level === v.level - 2 && lines[outline.at + 1] === ':PROPERTIES:' && lines[outline.at + 2] === ':KIND: properties'
    })
    const target = pick(values)
    const h = pick(rows(lines).filter(h => h.id !== null && h.id !== target.id && (h.at < target.at || h.at >= target.end)))
    let at = h.at + 1
    while (at < lines.length && !/^\*+ /u.test(present(lines[at]))) at++
    lines.splice(at, 0, `${'*'.repeat(h.level + 1)} [[id:${String(target.id)}][${target.title.replace(/[[\]]/gu, '')}]]`)
    return `place the value ${target.title} under ${h.title}`
  },
}
function edit(texts: WorkspaceTexts, seed: number, count: number): { texts: WorkspaceTexts; done: string[] } {
  const r = rng(seed)
  const pick = <T,>(xs: readonly T[]): T => {
    if (xs.length === 0) throw new Error('nothing to pick')
    return present(xs[Math.floor(r() * xs.length)])
  }
  const lines = texts.text.split('\n')
  const trash = texts.trash.split('\n')
  const done: string[] = []
  const names = Object.keys(EDITS)
  for (let tries = 0; done.length < count && tries < count * 10; tries++) {
    const name = pick(names)
    const copy = [...lines]
    const trashCopy = [...trash]
    try {
      const what = present(EDITS[name])(copy, pick, seed * 100 + tries, trashCopy)
      if (what === null) continue
      lines.splice(0, lines.length, ...copy)
      trash.splice(0, trash.length, ...trashCopy)
      done.push(what)
    } catch {
      // Nothing to pick for this edit here.
    }
  }
  return { texts: { text: lines.join('\n'), trash: trash.join('\n') }, done }
}

// ---------------------------------------------------------------------------
// Two indexes, compared
// ---------------------------------------------------------------------------

/**
 * Each id a load minted (a heading with none, a copy's, a whole-line value's
 * block) read by where it sits and what it says, so two loads compare.
 */
function canonical(db: Database, known: ReadonlySet<string>): (text: string) => string {
  const memo = new Map<string, string>()
  const block = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  const parents = db.prepare(
    "SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id = '00000000-0000-0000-0000-000000000002', is_reference, rowid",
  ).pluck()
  const name = (id: string, depth = 0): string => {
    if (known.has(id) || depth > 20) return id
    const had = memo.get(id)
    if (had !== undefined) return had
    // Escaped as a JSON string's insides: the name lands in one.
    const content = JSON.stringify((block.get(id) as string | undefined) ?? '?').slice(1, -1)
    const parent = parents.get(id) as string | undefined
    const out = `<${content}${parent === undefined ? '' : ` under ${name(parent, depth + 1)}`}>`
    memo.set(id, out)
    return out
  }
  return text => text.replace(UUID, id => name(id))
}

function graphText(db: Database, known: ReadonlySet<string>) {
  const g = graphOf(db)
  const c = canonical(db, known)
  const named = JSON.parse(c(JSON.stringify(g))) as Record<string, unknown>
  // Sorted again by the names: a list sorted by id sorts by them now. A
  // parent's children and a block's values keep their order among themselves.
  const by = (cut: string) => (x: unknown) => (typeof x === 'string' ? present(x.split(cut)[0]) : JSON.stringify(x))
  const sorts: Record<string, (x: unknown) => string> = { children: by(' > '), values: by(' = '), listed: () => '' }
  const search = named['search'] as Record<string, string[]>
  for (const words of Object.keys(search)) search[words] = [...present(search[words])].sort()
  for (const [key, value] of Object.entries(named)) {
    if (!Array.isArray(value)) continue
    const keyOf = sorts[key] ?? ((x: unknown) => (typeof x === 'string' ? x : JSON.stringify(x)))
    named[key] = value.map((x, i) => ({ x, i, k: keyOf(x) })).sort((p, q) => (p.k < q.k ? -1 : p.k > q.k ? 1 : p.i - q.i)).map(e => e.x)
  }
  return named as typeof g
}

/** Done, in the corpus: four values name it, in Home's file and the Library's, and a tag's task setting. */
const DONE = 'fc000000-0000-4000-a000-000000000003'
const DONE_RENAMED = 'Done and dusted'
/** The reloads made with Done renamed and its holders behind, and those whose load read a note naming a node. */
const withNote = { runs: 0, noted: 0 }

const load = (texts: WorkspaceTexts, dir: string, behind?: ReadonlyMap<string, BehindEntry>): Database => {
  const db = openDatabase(dir)
  loadFiles(db, texts.text, { zone: hostTimeZone(), trash: texts.trash, now: NOW, ...(behind === undefined ? {} : { behind }) })
  return db
}

const saved = (db: Database): WorkspaceTexts => {
  const { text, written } = renderWorkspace(db)
  return { text, trash: renderTrash(db, written).text }
}

/**
 * Load the corpus, take the files a save writes as the text the index holds,
 * make `change` to them, reload by heading and load afresh, with the note of
 * what the reloaded index lists as behind: what differs, or why the reload
 * refused.
 *
 * With `renamed`, Done, which four values name, is first renamed in Aleph
 * with its catch-up held back (EA15b part 2d): the index lists it, and the
 * text Aleph wrote holds its new name everywhere but on its holders' lines,
 * as the files do between the rename's save and the catch-up's steps. The
 * edits are then made to files that are behind, and the reload and the load
 * both read them with a note that names a node.
 */
/** What the reloads driven a step at a time ran: how many, their steps, and the steps of the tries that then threw for a file and rolled back. */
const stepped = { reloads: 0, steps: 0, undone: 0, turns: 0, kinds: [] as string[] }

/**
 * A plan's steps one at a time, in one transaction held open across them
 * with the foreign keys off, as the write line runs a reload of many
 * headings (EA15b part 4, step 7). A step that throws rolls everything back.
 * Each step's count stands between the one before it and the plan's size.
 */
function stepThrough(db: Database, plan: ReloadPlan): Reloaded {
  db.pragma('foreign_keys = OFF')
  try {
    db.exec('BEGIN IMMEDIATE')
    let ran = 0
    try {
      let last = 0
      let step = plan.steps.next()
      while (step.done !== true) {
        if (!db.inTransaction) throw new Error('a step ended the transaction')
        if (step.value < last || step.value > plan.size) throw new Error(`a step counted ${step.value} after ${last}, of ${plan.size}`)
        last = step.value
        stepped.steps++
        ran++
        step = plan.steps.next()
      }
      db.exec('COMMIT')
      stepped.reloads++
      return step.value
    } catch (err) {
      if (db.inTransaction) db.exec('ROLLBACK')
      // A file the try needs (`NeedFiles`): the steps it ran before asking were written and undone.
      if (err instanceof Error && 'need' in err) stepped.undone += ran
      throw err
    }
  } finally {
    db.pragma('foreign_keys = ON')
  }
}

function compare(change: (before: WorkspaceTexts) => WorkspaceTexts, renamed = false, inSteps = false): string {
  const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
  try {
    const first = load(corpus, join(root, 'first'))
    let before = saved(first)
    first.close()
    // The index holds what a load of the saved text builds (P1).
    const kept = load(before, join(root, 'kept'))
    try {
      if (renamed) {
        updateBlock({ db: kept, requestOrgSync: () => {} }, DONE, DONE_RENAMED, null, { at: NOW })
        const now = saved(kept)
        // The holders' lines as the files still hold them: each a line of a
        // Properties outline (docs/plans/fields-as-rows.md), the option's own
        // heading under its definition.
        const text = now.text.replaceAll(`[[id:${DONE}][${DONE_RENAMED}]]`, `[[id:${DONE}][Done]]`)
        if (text === now.text || !text.includes(`* ${DONE_RENAMED}\n`)) return 'the rename left no holder behind'
        before = { text, trash: now.trash }
        if (!behindNote(kept).has(DONE)) return 'the rename is not listed'
        // The index mid-catch-up is what a load of those files with the note builds.
        const loaded = load(before, join(root, 'behind'), behindNote(kept))
        try {
          const known = new Set([...before.text.matchAll(UUID), ...before.trash.matchAll(UUID)].map(m => m[0]))
          const diff = graphDiff(graphText(kept, known), graphText(loaded, known))
          if (diff !== '') return `before the reload, the index and a load of its files with the note:\n${diff}`
        } finally {
          loaded.close()
        }
      }
      const after = change(before)
      const opts = {
        syncTagTemplate: (dd: Database, tag: string, at: number) => { syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at) },
        now: NOW,
      }
      let reloaded: Reloaded
      if (inSteps) {
        const plan = planReload(kept, before, after, opts)
        reloaded = 'steps' in plan ? stepThrough(kept, plan) : plan
      } else reloaded = reloadByHeading(kept, before, after, opts)
      if (!reloaded.ok) return `refused: ${reloaded.reason}`
      const counts = listRowsApart(kept, 'the kept list counts after the reload')
      if (counts !== '') return counts
      if (renamed) withNote.runs++
      if (renamed && behindNote(kept).size > 0) withNote.noted++
      const fresh = load(after, join(root, 'fresh'), behindNote(kept))
      try {
        const known = new Set([...after.text.matchAll(UUID), ...after.trash.matchAll(UUID)].map(m => m[0]))
        const k = graphText(kept, known)
        const f = graphText(fresh, known)
        const diff = graphDiff(k, f)
        if (!diff.includes('file: ')) return diff
        // The first lines the two files differ at.
        const kl = k.file.split('\n')
        const fl = f.file.split('\n')
        const at = kl.findIndex((l, i) => l !== fl[i])
        return `${diff}\n  reloaded: ${kl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}\n  loaded:   ${fl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}`
      } finally {
        fresh.close()
      }
    } finally {
      kept.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/**
 * `EDITS[name]` made to the text at six seeds, each reloaded and compared by `compare`: how many seeds it changed
 * something at, and the first two differences spelled out.
 */
function oneEditAtSixSeeds(name: string, compare: (change: (before: WorkspaceTexts) => WorkspaceTexts) => string): { applied: number; failures: string } {
  const failures: string[] = []
  const applied: string[] = []
  for (let seed = 1; seed <= 6; seed++) {
    let what: string | null = null
    const diff = compare(before => {
      const r = rng(seed)
      const pick = <T,>(xs: readonly T[]): T => {
        if (xs.length === 0) throw new Error('nothing to pick')
        return present(xs[Math.floor(r() * xs.length)])
      }
      const lines = before.text.split('\n')
      const trash = before.trash.split('\n')
      try {
        what = present(EDITS[name])(lines, pick, seed, trash)
      } catch {
        what = null
      }
      return { text: lines.join('\n'), trash: trash.join('\n') }
    })
    if (what !== null) applied.push(what)
    if (what !== null && diff !== '') failures.push(`seed ${seed}, ${String(what)}:\n${diff}`)
  }
  return { applied: applied.length, failures: failures.slice(0, 2).join('\n\n') }
}

describe('a reload by heading builds what a full load of the new text builds', () => {
  it('from the text Aleph wrote to the corpus as typed, with the shapes Emacs leaves', () => {
    expect(compare(() => corpus)).toBe('')
  })

  for (const name of Object.keys(EDITS)) {
    it(`after one edit: ${name}`, () => {
      const ran = oneEditAtSixSeeds(name, compare)
      // An edit that found nothing to change proves nothing.
      expect(ran.applied).toBeGreaterThan(0)
      expect(ran.failures).toBe('')
    }, 60_000)
  }

  // The toast counts the headings the text changed, as the line scan of
  // LR1 did: a heading with no id is its parent's change.
  it('counts what the text changed as the toast says it', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const before = saved(first)
      first.close()
      const count = (change: (text: string) => string, dir: string) => {
        const db = load(before, join(root, dir))
        try {
          const r = reloadByHeading(db, before, { text: change(before.text), trash: before.trash }, { now: NOW })
          return r.ok ? r.outside : -1
        } finally {
          db.close()
        }
      }
      const home = before.text.indexOf(`:ID: ${HOME}\n`)
      const after = before.text.indexOf(':END:\n', home) + ':END:\n'.length
      const insert = (lines: string) => (t: string) => `${t.slice(0, after)}${lines}${t.slice(after)}`
      expect(count(insert('*** Typed in Emacs\n'), 'no-id')).toBe(1)
      expect(count(insert(`*** Typed with an id\n:PROPERTIES:\n:ID: 55555555-0000-4000-a000-000000000001\n:END:\n`), 'id')).toBe(2)
      expect(count(t => t.replace('*** A new row\n', '*** A new row, edited\n'), 'retitle')).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // Your answer, 2026-11-13: the toast's "Show what changed" opens the row
  // that holds what changed, an item for a new Status line, a day for a new
  // row in it, with how many of its rows changed.
  it('names the rows that hold what the text changed, with how many of their rows did', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const before = saved(first)
      first.close()
      const placesOf = (change: (text: string) => string, dir: string) => {
        const db = load(before, join(root, dir))
        try {
          const r = reloadByHeading(db, before, { text: change(before.text), trash: before.trash }, { now: NOW })
          return r.ok ? r.places.map(p => `${p.id === HOME ? 'Home' : p.id} ${p.rows}`).sort() : ['refused']
        } finally {
          db.close()
        }
      }
      const home = before.text.indexOf(`:ID: ${HOME}\n`)
      const after = before.text.indexOf(':END:\n', home) + ':END:\n'.length
      const insert = (lines: string) => (t: string) => `${t.slice(0, after)}${lines}${t.slice(after)}`
      // Two rows typed under Home: Home holds them.
      expect(placesOf(insert('*** Typed in Emacs\n*** And another\n'), 'two')).toEqual(['Home 2'])
      // A row and a row under it, both new: the one that was there before holds both.
      expect(placesOf(insert('*** A new item\n**** Status: done\n'), 'nested')).toEqual(['Home 2'])
      // A row's text changed: the row above it holds the change.
      const retitled = placesOf(t => t.replace('*** A new row\n', '*** A new row, edited\n'), 'retitle')
      expect(retitled).toHaveLength(1)
      expect(present(retitled[0]).endsWith(' 1')).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // F7 (EA15b part 2d): a value typed in a field and picked on two rows has
  // no heading of its own, and since part 2a its label is stored empty on
  // every row. A row holding it, edited outside Aleph, is read anew: the
  // reload dropped the value's node and made it again from the first stored
  // label, the empty one, and the next save wrote `[[id:…][]]` into the
  // other row.
  it('a value written under its first holder keeps its name when a row holding it is read anew', () => {
    const V = '77777777-0000-4000-a000-000000000001'
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n${extra}:END:\n`
    const rowsOf = ['77777777-0000-4000-a000-000000000002', '77777777-0000-4000-a000-000000000003']
    const source =
      `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
      `** Home\n${drawer(HOME)}` +
      `*** Row A\n${drawer(present(rowsOf[0]), `:prio: [[id:${V}][alta]]\n`)}` +
      `*** Row B\n${drawer(present(rowsOf[1]), `:prio: [[id:${V}][alta]]\n`)}` +
      `** Properties\n${drawer(PROPERTIES)}` +
      `*** prio\n${drawer('77777777-0000-4000-a000-000000000004', ':TYPE: free\n')}`
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const first = load({ text: source, trash: '' }, join(root, 'first'))
      const rendered = renderFolder(first)
      const before: WorkspaceTexts = { text: joinFolder(rendered.files).text, trash: renderTrash(first, rendered.written).text }
      first.close()
      // The value's node has no place: Row A, its first holder by id, writes it
      // in full in its Properties outline; Row B its line
      // (docs/plans/fields-as-rows.md, decision 8).
      expect(writtenValues(before.text, present(rowsOf[0]))).toEqual([{ property: 'prio', definition: '77777777-0000-4000-a000-000000000004', title: 'alta', id: V }])
      expect(writtenValues(before.text, present(rowsOf[1]))).toEqual([{ property: 'prio', definition: '77777777-0000-4000-a000-000000000004', title: `[[id:${V}][alta]]`, id: null }])
      for (const [i, title] of ['Row A', 'Row B'].entries()) {
        const after: WorkspaceTexts = { text: before.text.replace(`* ${title}\n`, `* ${title}, edited in Emacs\n`), trash: before.trash }
        expect(after.text).not.toBe(before.text)
        const kept = load(before, join(root, `kept-${i}`))
        const fresh = load(after, join(root, `fresh-${i}`))
        try {
          const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
          expect(reloaded.ok).toBe(true)
          expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(V)).toBe('alta')
          expect(kept.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(V)).toEqual(['', ''])
          expect(graphDiff(graphOf(kept), graphOf(fresh))).toBe('')
        } finally {
          kept.close()
          fresh.close()
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // A node two rows' values name, and the rows: `second` is the label the
  // second row's line writes (EA15b part 2d).
  const PHASE = '88888888-0000-4000-a000-000000000001'
  const HOLDERS = ['88888888-0000-4000-a000-000000000002', '88888888-0000-4000-a000-000000000003']
  const phaseSource = (second: string) => {
    const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n${extra}:END:\n`
    return (
      `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
      `** Home\n${drawer(HOME)}` +
      `*** Phase 1\n${drawer(PHASE)}` +
      `*** Row A\n${drawer(present(HOLDERS[0]), `:fase: [[id:${PHASE}][Phase 1]]\n`)}` +
      `*** Row B\n${drawer(present(HOLDERS[1]), `:fase: [[id:${PHASE}][${second}]]\n`)}` +
      `** Properties\n${drawer(PROPERTIES)}` +
      `*** fase\n${drawer('88888888-0000-4000-a000-000000000004', ':TYPE: free\n')}`
    )
  }
  /** The files a save of `source` writes, as the text an index holds. */
  const savedFrom = (source: string, dir: string): WorkspaceTexts => {
    const first = load({ text: source, trash: '' }, dir)
    try {
      const rendered = renderFolder(first)
      return { text: joinFolder(rendered.files).text, trash: renderTrash(first, rendered.written).text }
    } finally {
      first.close()
    }
  }
  const labelOf = (db: Database, holder: string) =>
    db
      .prepare('SELECT v.value FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND v.ref_block_id = ?')
      .pluck()
      .get(holder, PHASE)

  // F6 (EA15b part 2d): a heading read anew is deleted and inserted, so the
  // trigger that lists a renamed node never fired for a rename made in
  // Emacs. The index showed the new name on every value, the holders' files
  // kept the old one for good, and a rebuild read them as labels of your own.
  it('a rename made outside is listed, and its values follow', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const before = savedFrom(phaseSource('Phase 1'), join(root, 'first'))
      const after: WorkspaceTexts = { text: before.text.replace('* Phase 1\n', '* Phase 1 — Local\n'), trash: before.trash }
      expect(after.text).not.toBe(before.text)
      expect(after.text).toContain(`* [[id:${PHASE}][Phase 1]]`)
      const kept = load(before, join(root, 'kept'))
      try {
        const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
        expect(reloaded.ok).toBe(true)
        expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(PHASE)).toBe('Phase 1 — Local')
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
        expect(kept.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        expect(HOLDERS.map(h => labelOf(kept, h))).toEqual(['', ''])
        // What a load of the new text with the note builds.
        const fresh = load(after, join(root, 'fresh'), behindNote(kept))
        try {
          expect(graphDiff(graphOf(kept), graphOf(fresh))).toBe('')
          expect(HOLDERS.map(h => labelOf(fresh, h))).toEqual(['', ''])
          expect(fresh.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
          expect(fresh.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        } finally {
          fresh.close()
        }
        // What the note is for: without it, a load reads the name the
        // holders' lines still hold as a label of your own.
        const bare = load(after, join(root, 'bare'))
        try {
          expect(HOLDERS.map(h => labelOf(bare, h))).toEqual(['Phase 1', 'Phase 1'])
          expect(bare.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get()).toBe(0)
        } finally {
          bare.close()
        }
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // Case A (EA15b part 2d): while a renamed node's holders catch up, their
  // files hold its old name, which Aleph wrote. A holder edited outside
  // Aleph then is read anew, and its line's old name was stored as a label
  // of its own. It follows the node; a label of your own stays yours.
  it('a holder read anew while its node is behind keeps following it (case A)', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-'))
    try {
      const before = savedFrom(phaseSource('Fase um'), join(root, 'first'))
      expect(before.text).toContain(`* [[id:${PHASE}][Fase um]]`)
      const after: WorkspaceTexts = { text: before.text.replace('* Row A\n', '* Row A, edited in Emacs\n'), trash: before.trash }
      expect(after.text).not.toBe(before.text)
      expect(after.text).toContain(`* [[id:${PHASE}][Phase 1]]`)
      const kept = load(before, join(root, 'kept'))
      try {
        // The rename, in Aleph: the trigger lists the node, with the name from before.
        updateBlock({ db: kept, requestOrgSync: () => {} }, PHASE, 'Phase 1 — Local', null)
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
        expect(kept.prepare('SELECT name FROM labels_behind_names WHERE id = ?').pluck().all(PHASE)).toEqual(['Phase 1'])
        const reloaded = reloadByHeading(kept, before, after, { syncTagTemplate: loadBroadcast, now: NOW })
        expect(reloaded.ok).toBe(true)
        expect(kept.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(HOLDERS[0])).toBe('Row A, edited in Emacs')
        expect(labelOf(kept, present(HOLDERS[0]))).toBe('')
        expect(labelOf(kept, present(HOLDERS[1]))).toBe('Fase um')
        expect(kept.prepare('SELECT id FROM labels_behind').pluck().all()).toEqual([PHASE])
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // `RELOAD_SEEDS=400 RELOAD_EDITS=6` runs a longer walk by hand, and
  // `RELOAD_FROM=62 RELOAD_SEEDS=62` one seed of it.
  // Seed 267 of 2026-10-29 (a8355de3): a trail's row placed again, a bare
  // link line, first under its own trail; its other row and the trail's
  // order came out otherwise after the reload than after a load.
  it('a trail’s row placed again under its own trail, first', () => {
    expect(compare(placeTrailRowFirst)).toBe('')
  })

  // The deeper walk's seed of 2026-11-11 (`RELOAD_SEEDS=400
  // RELOAD_EDITS=6`), held at its edits. Since the corpus gained a block's
  // `:TEMPLATE_DELETED:` (2026-11-19, docs/plans/template-rows-you-delete.md)
  // its edits retitle the year, and reach an older difference: November, a
  // month the files leave out that the trash's entry from 5 November needs,
  // went first among the months by its id in a load's graft, which the
  // load's sort set right only while the year read as one. The graft now
  // places it by its siblings' dates (`withCalendarPlaces`, 2026-11-19).
  it('the deeper walk’s seed 46, at its edits', () => {
    expect(compare(before => edit(before, 46, 1 + (46 % 6)).texts)).toBe('')
  })

  it('after random edits, a few at a time', async () => {
    const seeds = Number(process.env['RELOAD_SEEDS'] ?? 60)
    const most = Number(process.env['RELOAD_EDITS'] ?? 4)
    const first = Number(process.env['RELOAD_FROM'] ?? 1)
    const failures: string[] = []
    const ran = { ...stepped }
    for (let seed = first; seed <= seeds; seed++) {
      let done: string[] = []
      // One in ten through its plan's steps, one at a time (EA15b part 4, step 7).
      const diff = compare(
        before => {
          const edited = edit(before, seed, 1 + (seed % most))
          done = edited.done
          return edited.texts
        },
        false,
        seed % 10 === 0,
      )
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (seed % 5 === 0) await new Promise(r => setImmediate(r)) // A turn for the runner (docs/testing.md, Memory).
    }
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
    // The walk met the steps: a reload in ten ran through them, a few steps each at least.
    if (first === 1 && seeds >= 60) {
      expect(stepped.reloads - ran.reloads).toBeGreaterThanOrEqual(4)
      expect(stepped.steps - ran.steps).toBeGreaterThan(4 * (stepped.reloads - ran.reloads))
    }
  }, 600_000)

  // The same walk over files that are behind (EA15b part 2d): Done renamed
  // in Aleph, its holders' lines still holding the old name, then the
  // edits. A holder read anew keeps following, a rename of Done made outside
  // on top is listed again, and each is held to a load of the files with
  // the note. A reload the edits refuse proves nothing and is counted out.
  it('after random edits to files a rename typed in Aleph left behind', async () => {
    const seeds = Number(process.env['RELOAD_SEEDS'] ?? 60)
    const most = Number(process.env['RELOAD_EDITS'] ?? 4)
    const first = Number(process.env['RELOAD_FROM'] ?? 1)
    const failures: string[] = []
    withNote.runs = 0
    withNote.noted = 0
    expect(compare(before => before, true)).toBe('')
    for (let seed = first; seed <= seeds; seed++) {
      let done: string[] = []
      const diff = compare(
        before => {
          const edited = edit(before, seed, 1 + (seed % most))
          done = edited.done
          return edited.texts
        },
        true,
        seed % 10 === 0,
      )
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (seed % 5 === 0) await new Promise(r => setImmediate(r)) // A turn for the runner (docs/testing.md, Memory).
    }
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
    // The walk met the note: most of its reloads read one that names a node.
    expect(withNote.noted).toBeGreaterThan((seeds - first + 1) / 2)
  }, 600_000)
})

// ---------------------------------------------------------------------------
// By file (EA12a): the changed files alone, held to a full load of the folder
// ---------------------------------------------------------------------------

/**
 * How much the reloads by file read, of every file the folder holds; and of
 * the last one, the files it read whole, the headings its parts kept, the
 * tries it took, and its last try's files read in part with each file's
 * text as that try read it.
 */
const reads = {
  read: 0,
  all: 0,
  reloads: 0,
  whole: 0,
  kept: 0,
  tries: 0,
  parts: new Set<string>() as ReadonlySet<string>,
  after: new Map<string, string>() as ReadonlyMap<string, string>,
}

/**
 * Load the corpus, take the files a save writes, make `change` to their
 * joined text and cut it into files again; reload by file from the files
 * that differ, each read in part (`textsInPart`, EA15b part 4) until the
 * reload asks for it whole, load the folder afresh, and compare the two.
 */
function compareByFiles(change: (before: WorkspaceTexts) => WorkspaceTexts, from: WorkspaceTexts = corpus): string {
  const made = filesCase(change, from)
  try {
    return made.compare(reloadByFiles(made.kept, made.reload, made.opts))
  } finally {
    made.close()
  }
}

/**
 * `compareByFiles`, the reload in steps (EA15b part 4, step 7): each try's
 * plan run a step at a time in a transaction of its own
 * (`reloadByFilesLong`), a try that needs another file rolled back whole,
 * and each try a task of its own (part 4b, step 7).
 */
async function compareByFilesInSteps(change: (before: WorkspaceTexts) => WorkspaceTexts, from: WorkspaceTexts = corpus): Promise<string> {
  const made = filesCase(change, from)
  try {
    // Every plan through the steps, whatever its size, and a turn of the loop at each turn.
    const turn = (at: Turn) => {
      stepped.turns++
      stepped.kinds.push(at.turn)
      return new Promise<void>(resolve => setImmediate(resolve))
    }
    return made.compare(await reloadByFilesLong(made.kept, made.reload, { ...made.opts, long: 0 }, async plan => stepThrough(made.kept, plan), turn))
  } finally {
    made.close()
  }
}

/** A reload by file's case: the index to reload, what it reloads from, and the comparison of its result with a fresh load. */
function filesCase(change: (before: WorkspaceTexts) => WorkspaceTexts, from: WorkspaceTexts) {
  const root = mkdtempSync(join(tmpdir(), 'aleph-reload-files-'))
  let kept: Database | null = null
  const close = () => {
    kept?.close()
    rmSync(root, { recursive: true, force: true })
  }
  try {
    const first = load(from, join(root, 'first'))
    const rendered = renderFolder(first)
    const files = rendered.files
    const before: WorkspaceTexts = { text: joinFolder(files).text, trash: renderTrash(first, rendered.written).text }
    first.close()
    const index = load(before, join(root, 'kept'))
    kept = index
    const edited = change(before)
    const afterFiles = splitText(edited.text, hostTimeZone(), NOW)
    const changed = new Map<string, string | null>()
    for (const [path, text] of afterFiles) if (files.get(path) !== text) changed.set(path, text)
    for (const path of files.keys()) if (!afterFiles.has(path)) changed.set(path, null)
    const among = (texts: ReadonlyMap<string, string>, paths: ReadonlySet<string>) => new Map([...texts].filter(([path]) => paths.has(path)))
    const all = new Set([...files.keys(), ...afterFiles.keys()])
    const reload: FilesReload = {
      changed,
      all,
      texts: (paths, whole, keep, open) => {
        const part = textsInPart(among(files, paths), among(afterFiles, paths), whole, new Map(), keep, open)
        reads.kept = part.kept
        reads.parts = part.parts
        reads.after = part.after
        return { before: joinFolder(part.before).text, after: joinFolder(part.after).text, conflicts: 0, parts: part.parts, ajar: part.ajar, windowed: part.windowed }
      },
      trash: { before: before.trash, after: edited.trash },
    }
    const opts = {
      syncTagTemplate: (dd: Database, tag: string, at: number) => { syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at) },
      now: NOW,
    }
    const compare = (reloaded: FilesReloaded): string => {
      if (!reloaded.ok) return `refused: ${reloaded.reason}`
      const counts = listRowsApart(index, 'the kept list counts after the reload')
      if (counts !== '') return counts
      reads.read += reloaded.read
      reads.all += all.size
      reads.reloads++
      reads.whole = reloaded.whole
      reads.tries = reloaded.tries
      // With the note of renames still catching up, as `compare()` loads: a
      // reload's index is what a load of the files with the note builds.
      const fresh = load({ text: joinFolder(afterFiles).text, trash: edited.trash }, join(root, 'fresh'), behindNote(index))
      try {
        const known = new Set([...joinFolder(afterFiles).text.matchAll(UUID), ...edited.trash.matchAll(UUID)].map(m => m[0]))
        const k = graphText(index, known)
        const f = graphText(fresh, known)
        const diff = graphDiff(k, f)
        if (!diff.includes('file: ')) return diff
        const kl = k.file.split('\n')
        const fl = f.file.split('\n')
        const at = kl.findIndex((l, i) => l !== fl[i])
        return `${diff}\n  reloaded: ${kl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}\n  loaded:   ${fl.slice(Math.max(0, at - 3), at + 4).join('\n            ')}`
      } finally {
        fresh.close()
      }
    }
    return { kept: index, reload, opts, compare, close }
  } catch (err) {
    close()
    throw err
  }
}

/** The edit of seed 267: the trail's "mentions" row placed again, as a link line, first under the trail. */
function placeTrailRowFirst(before: WorkspaceTexts): WorkspaceTexts {
  const lines = before.text.split('\n')
  const trail = headings(lines).find(h => h.id === TRAIL)
  const row = headings(lines).find(h => h.id === TRAIL_MENTIONS)
  if (trail === undefined || row === undefined) throw new Error('the corpus holds no trail')
  let at = trail.at + 1
  while (at < lines.length && !/^\*+ /u.test(present(lines[at]))) at++
  lines.splice(at, 0, `${'*'.repeat(trail.level + 1)} [[id:${TRAIL_MENTIONS}][${row.title.replace(/[[\]]/gu, '')}]]`)
  return { text: lines.join('\n'), trash: before.trash }
}

// The corpus's A detail, a Library page placed under A first step, in its
// month, and twice in home.org; and the day row that links Ana, whom
// home.org holds.
const DETAIL = 'fd000000-0000-4000-a000-000000000003'
const FIRST_STEP = 'fd000000-0000-4000-a000-000000000002'
const MET_ANA = /^(\*+ Met \[\[id:fd000000-0000-4000-a000-000000000004\]\[Ana\]\] again)$/mu

/**
 * A detail's heading removed from its Library month, and its link line under
 * A first step put at the first place under that row (F13).
 */
function detailLeavesTheLibrary(before: WorkspaceTexts): WorkspaceTexts {
  const lines = before.text.split('\n')
  const page = headings(lines).find(h => h.id === DETAIL)
  if (page === undefined) throw new Error('the corpus holds no A detail')
  lines.splice(page.at, page.end - page.at)
  const under = () => {
    const step = headings(lines).find(h => h.id === FIRST_STEP)
    if (step === undefined) throw new Error('the corpus holds no A first step')
    return headings(lines).filter(h => h.at > step.at && h.at < step.end && h.level === step.level + 1)
  }
  const link = under().find(h => h.id === null && h.title.startsWith(`[[id:${DETAIL}]`))
  if (link === undefined) throw new Error('A first step holds no A detail')
  const moved = lines.splice(link.at, link.end - link.at)
  const first = under()[0]
  lines.splice(first === undefined ? link.at : first.at, 0, ...moved)
  return { text: lines.join('\n'), trash: before.trash }
}

// The corpus's October in the Library: Meeting, a page with no rows, and
// Pasted task, a page holding its Checklist and a row under it.
const MEETING = 'a117222f-87b5-41f6-8daa-9a2adccfee0d'
const PASTED = '3d1caf21-20fc-4e93-b4d0-671bb0f8cd7c'
const UNDER_IT = '60067f49-1941-45b6-aa13-dd8894186ea8'
const LIBRARY_OCTOBER = 'library/2026-10.org'
// In home.org: the file row, which holds rows, the row before a plain one,
// that one, and the place of a Library page that a trash entry names as the
// row it went after.
const PAPER = '20224c57-9f74-46d3-8f1e-78b5ec99f298'
const ENDS_IN_A_SPACE = 'fd000000-0000-4000-a000-000000000099'
const NEW_ANA_AND_GHOST = 'e96a57e8-2ac0-4cbf-a27a-9c37456eb0a6'

// In the Library's October: Screening, the first holder of Lena Varga, a
// value typed in its crew field that Second screening holds too; the value
// of its hora field; and Tense, a value typed in Meeting's mood field, in no
// other place.
const SCREENING = '01a1f600-0000-7a00-a000-000000000031'
const LENA = '01a1f600-0000-7a00-a000-000000000032'
const HORA_VALUE = '01a1f600-0000-7a00-a000-000000000033'
const TENSE = '11111111-0000-4000-a000-0000000000a1'

/** An edit to the text's lines, around the heading of `id`. */
function atHeading(id: string, change: (lines: string[], h: Heading) => void): (before: WorkspaceTexts) => WorkspaceTexts {
  return before => {
    const lines = before.text.split('\n')
    const h = headings(lines).find(h => h.id === id)
    if (h === undefined) throw new Error(`the corpus holds no ${id}`)
    change(lines, h)
    return { text: lines.join('\n'), trash: before.trash }
  }
}

/** A subtree copied as Emacs copies it, ids and all, the copy before the original. */
const copiedBefore = (id: string) => atHeading(id, (lines, h) => void lines.splice(h.at, 0, ...lines.slice(h.at, h.end)))

/** A heading gone, with what is under it. */
const removed = (id: string) => atHeading(id, (lines, h) => void lines.splice(h.at, h.end - h.at))

/** A heading one level deeper, with what is under it: a row of the row before it. */
const demoted = (id: string) =>
  atHeading(id, (lines, h) => {
    for (let i = h.at; i < h.end; i++) if (/^\*+ /u.test(present(lines[i]))) lines[i] = `*${String(lines[i])}`
  })

/** A trash entry for a row that went from under Pasted task, after the row under it. */
const TRASHED_AFTER_UNDER_IT =
  '* A row trashed from under the pasted task\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000009\n' +
  ':CREATED: [2026-10-28 Wed 09:52]\n:UPDATED: [2026-10-28 Wed 09:52]\n:TRASHED: [2026-10-29 Thu 10:00]\n' +
  `:TRASHED_FROM: [[id:${PASTED}][Pasted task]] after [[id:${UNDER_IT}][under it]]\n:END:\n`

/**
 * Done, the option of the status field the corpus's tasks name, retitled in
 * its file outside Aleph: the holders' lines still read Done.
 */
function retitleDoneOutside(before: WorkspaceTexts): WorkspaceTexts {
  const heading = /^(\*+) Done\n(:PROPERTIES:\n:ID: fc000000-0000-4000-a000-000000000003\n)/mu
  if (!heading.test(before.text)) throw new Error('the corpus holds no Done option')
  return { ...before, text: before.text.replace(heading, `$1 ${DONE_RENAMED}\n$2`) }
}

describe('a reload by file builds what a full load of the folder builds (EA12a)', () => {
  // A node values name, retitled outside Aleph: the reload lists it behind
  // and stores its holders' labels empty, as a load of the files with the
  // note builds (EA15b part 2d; docs/engine.md, A rename's catch-up). Any
  // such node: the status field's option Done is the corpus's.
  it('a node values name, retitled outside, its holders left behind', () => {
    expect(compareByFiles(retitleDoneOutside)).toBe('')
  })

  it('a trail’s row placed again under its own trail, first', () => {
    expect(compareByFiles(placeTrailRowFirst)).toBe('')
  })

  // F13 (EA15b part 4): the index says the Library holds the page, and the
  // text found no more. Its other places, in home.org, say which one writes
  // its heading now, so their file is asked for.
  it('a page that left the Library outside, placed in a file read and in one left out', () => {
    expect(compareByFiles(detailLeavesTheLibrary, { text: corpus.text, trash: '' })).toBe('')
  })

  // E51 (EA15b part 4): Ana has her row, in home.org, and other rows link
  // her from other files. A word typed in the day's row reads its month,
  // and asks for none of theirs.
  it('a row linking a page in another file reads its own file', () => {
    const read = reads.read
    let month = ''
    let folder: ReadonlySet<string> = new Set()
    const diff = compareByFiles(
      texts => {
        if (!MET_ANA.test(texts.text)) throw new Error('the corpus holds no row linking Ana from a day')
        const edited = texts.text.replace(MET_ANA, '$1 today')
        const was = splitText(texts.text, hostTimeZone(), NOW)
        folder = new Set(was.keys())
        month = present([...splitText(edited, hostTimeZone(), NOW)].find(([path, text]) => was.get(path) !== text))[0]
        return { ...texts, text: edited }
      },
      { text: corpus.text, trash: '' },
    )
    expect(diff).toBe('')
    expect(month).toMatch(/^calendar\/\d{4}-\d{2}\.org$/u)
    // The month, and the files of the nodes above it that the folder holds: the Calendar's and the year's.
    const above = ['calendar.org', month.replace(/-\d{2}\.org$/u, '.org')].filter(path => folder.has(path))
    expect(reads.read - read).toBe(1 + above.length)
    expect(folder.size).toBeGreaterThan(1 + above.length)
  })

  // EA15b part 4b: A detail's heading goes from its Library month, and
  // home.org, which the first try leaves out, places it twice. The
  // comparison asks for that file before a step runs, so no try writes
  // anything it then rolls back.
  it('a page gone that another file places is asked for before any write', async () => {
    const ran = { ...stepped }
    expect(await compareByFilesInSteps(removed(DETAIL), { text: corpus.text, trash: '' })).toBe('')
    expect(reads.tries).toBeGreaterThan(1)
    expect(stepped.reloads - ran.reloads).toBe(1)
    expect(stepped.undone - ran.undone).toBe(0)
  })

  it('from the files Aleph wrote, unchanged', () => {
    expect(compareByFiles(texts => texts)).toBe('')
  })

  // A value that keeps children is written under its first holder (FD5):
  // the film's director is the task's too, and the task, first by id,
  // lives in a Library month. A note typed under the film, in home.org,
  // reads the film's fields again, and leaves the value's heading where
  // the read doesn't reach.
  it('keeps a value’s heading under its first holder, in a file the read leaves out (FD5)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-reload-files-'))
    let from: WorkspaceTexts
    try {
      const db = openDatabase(dir)
      loadWorkspace(db, throughFolder(SOURCE))
      const ctx = { db, requestOrgSync: () => {} }
      const director = valueBlockOf(db, FILM)
      createBlock(ctx, 'a note on the director', null, director, 'a0')
      addPropertyValue(ctx, { id: 'w', blockId: WRITE, propertyId: DIRECTOR }, 'Directed by Ana', director)
      const { text, written } = renderWorkspace(db)
      from = { text, trash: renderTrash(db, written).text }
      db.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    const read = reads.read
    const diff = compareByFiles(
      texts => ({ ...texts, text: texts.text.replace(/^(\*+ In the Mood for Love\n:PROPERTIES:\n(?:.*\n)*?:END:\n)/mu, '$1A note typed in Emacs.\n') }),
      from,
    )
    expect(diff).toBe('')
    // home.org alone: the Library month holding the value's heading was not read.
    expect(reads.read - read).toBe(1)
  })

  for (const name of Object.keys(EDITS)) {
    it(`after one edit: ${name}`, () => {
      const ran = oneEditAtSixSeeds(name, compareByFiles)
      // An edit that found nothing to change proves nothing.
      expect(ran.applied).toBeGreaterThan(0)
      expect(ran.failures).toBe('')
    }, 60_000)
  }

  /**
   * The walk by file from `from`: random edits, a few at a time, each
   * reload held to a full load of the folder. One in ten runs in steps.
   */
  const walkByFile = async (from: WorkspaceTexts): Promise<{ seeds: number; first: number; failures: string[] }> => {
    const seeds = Number(process.env['RELOAD_SEEDS'] ?? 60)
    const most = Number(process.env['RELOAD_EDITS'] ?? 4)
    const first = Number(process.env['RELOAD_FROM'] ?? 1)
    const failures: string[] = []
    for (let seed = first; seed <= seeds; seed++) {
      let done: string[] = []
      const change = (texts: WorkspaceTexts) => {
        const edited = edit(texts, seed, 1 + (seed % most))
        done = edited.done
        return edited.texts
      }
      // One in ten in steps, each try's plan a step at a time (EA15b part 4, step 7).
      const diff = seed % 10 === 0 ? await compareByFilesInSteps(change, from) : compareByFiles(change, from)
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
    }
    return { seeds, first, failures }
  }

  // `RELOAD_SEEDS=400 RELOAD_EDITS=6` runs a longer walk by hand, and
  // `RELOAD_FROM=62 RELOAD_SEEDS=62` one seed of it.
  it('after random edits, a few at a time, reading fewer files than the folder holds', async () => {
    const ran = { ...stepped }
    const { seeds, first, failures } = await walkByFile(corpus)
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
    // The walk met the steps: a reload in ten ran through them.
    if (first === 1 && seeds >= 60) expect(stepped.reloads - ran.reloads).toBeGreaterThanOrEqual(4)
    // And their turns: each read and comparison ended its task between its pieces (EA15b part 4b, step 7b).
    if (first === 1 && seeds >= 60) expect(stepped.turns - ran.turns).toBeGreaterThanOrEqual(4 * 10)
    // The point of it: most reloads read a few of the files, which a walk
    // from a later seed, of a few, says nothing about.
    if (first === 1) expect(reads.read).toBeLessThan(reads.all / 2)
  }, 600_000)

  // The same walk with two entries more in the Trash, each with a place
  // under the Library and one under a page of rows (EA15b part 4d): the
  // shape a tagged node leaves when it is deleted from a page that lists it.
  // The walk's edits put them back and delete them for good among the rest.
  it('after the same random edits, with Trash entries that stood under the Library and under a page', async () => {
    const twoPlaces = (n: number, at: string, after: string, under: string, row: string | null) =>
      `* A node trashed from the Library and from under a page, ${n}\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000000${n}\n` +
      `:CREATED: [2026-10-28 Wed 09:5${n % 10}]\n:TRASHED: [${at}]\n` +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][a page]]\n` +
      `:TRASHED_FROM+: [[id:${under}][a page]]${row === null ? '' : ` after [[id:${row}][a row]]`}\n:END:\n`
    const trash = corpus.trash + twoPlaces(71, '2026-10-30 Fri 10:00', MEETING, PASTED, UNDER_IT) + twoPlaces(72, '2026-10-31 Sat 10:00', DETAIL, MEETING, null)
    const { seeds, first, failures } = await walkByFile({ text: corpus.text, trash })
    expect(`${failures.length} of ${seeds - first + 1} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 of ${seeds - first + 1} differ\n`)
  }, 600_000)

  // The deeper walk's seeds of 2026-11-11 (`RELOAD_SEEDS=400
  // RELOAD_EDITS=6`), held at their edits, after the walk, whose count of
  // the files read they would raise: each restores a row trashed from a day
  // that held nothing else, whose year the trash's entry made in the read's
  // old text while the folder holds it by a month the read left out.
  for (const seed of [4, 170, 290, 304, 331, 337]) {
    it(`the deeper walk’s seed ${seed}, at its edits`, () => {
      expect(compareByFiles(before => edit(before, seed, 1 + (seed % 6)).texts)).toBe('')
    })
  }

  // The deeper walk's seed 295 of 2026-11-26. A value's node with no place
  // of its own is written in full under its first holder, and every other
  // holder writes its link line (docs/plans/fields-as-rows.md). Its heading
  // deleted outside Aleph, the other holder's line still names it: a load
  // makes it again from that line's label. The other holder's label is
  // stored empty, as one that follows its node, so the reload made the node
  // again with no name, and the next save would have written the empty name
  // into the file.
  it('a value’s heading gone from under its first holder keeps its name for the holder whose line names it', () => {
    expect(compareByFiles(removed(LENA))).toBe('')
    // The first holder's whole outline gone, as the walk removed it.
    expect(
      compareByFiles(
        atHeading(SCREENING, (lines, h) => {
          const outline = headings(lines).find(o => o.at > h.at && o.at < h.end && o.level === h.level + 1 && o.title === 'Properties')
          if (outline === undefined) throw new Error('the screening holds no outline')
          lines.splice(outline.at, outline.end - outline.at)
        }),
      ),
    ).toBe('')
  })

  // The deeper walk's seed 317 of 2026-11-26. Tense lives in a field of
  // Meeting, its heading in Meeting's outline, which a read in part leaves
  // out. A link line places it under a row further down the file, so the
  // Library files it; a row between the two, made in the same minute, is
  // tagged, so the Library files it too. Pages made in one minute stand in
  // the order they were filed, the file's: the reload, which held no heading
  // of Tense, filed it last. Its heading is asked of the file it is in.
  it('a value’s node placed under a row files in the file’s order, its heading in the part a read leaves out', () => {
    const placedUnder = (id: string) =>
      atHeading(id, (lines, h) => void lines.splice(h.end, 0, `${'*'.repeat(h.level + 1)} [[id:${TENSE}][Tense, typed before ids held a time]]`))
    const tagged = atHeading(UNDER_IT, (lines, h) => void (lines[h.at] = headingLine(h, h.title, [...h.tags, 'event'])))
    expect(compareByFiles(before => tagged(placedUnder(HORA_VALUE)(before)))).toBe('')
    // Its heading is asked of the month (EA15b part 4c, decision 8): a second try reads the month in part again, Tense's heading kept.
    expect(reads.tries).toBeGreaterThan(1)
    expect([...reads.parts]).toEqual([LIBRARY_OCTOBER])
    expect(idsOf(reads.after.get(LIBRARY_OCTOBER))).toContain(TENSE)
    expect(reads.whole).toBe(0)
    // Placed under a row of home.org, its heading in a file the read leaves out: that file is asked for.
    expect(compareByFiles(placedUnder(PAPER))).toBe('')
    expect(reads.tries).toBeGreaterThan(1)
  })

  // Read in part (EA15b part 4): each changed file cut down to the headings
  // that differ. After the walk too, whose count of the files read they
  // would move.

  // A block written twice is kept whole, both times: which heading keeps
  // the id, and what the other's copy holds, is read from the two.
  it('a subtree copied in Emacs with its ids, the copy before the original', () => {
    expect(compareByFiles(copiedBefore(PASTED))).toBe('')
    expect(compareByFiles(copiedBefore(PAPER))).toBe('')
  })

  // The graft puts a trash entry after the row its place names: with that
  // row gone, its parent's list is read in full, entry and all.
  it('a row removed that a trash entry names as the row before it', () => {
    const named = (id: string) => (before: WorkspaceTexts) => {
      if (!before.trash.includes(`after [[id:${id}]`)) throw new Error(`no trash entry went after ${id}`)
      return before
    }
    expect(compareByFiles(before => removed(UNDER_IT)(named(UNDER_IT)(before)), { text: corpus.text, trash: corpus.trash + TRASHED_AFTER_UNDER_IT })).toBe('')
    // The place of a Library page under Home, a line with no drawer.
    expect(
      compareByFiles(before => {
        const lines = named(NEW_ANA_AND_GHOST)(before).text.split('\n')
        const at = lines.findIndex(line => /^\*+ \[\[id:e96a57e8-/u.test(line))
        if (at === -1) throw new Error('Home holds no place of the page')
        lines.splice(at, 1)
        return { text: lines.join('\n'), trash: before.trash }
      }),
    ).toBe('')
  })

  // The row leaves one list and joins another, under the row before it:
  // both lists are read in full, the row whole in each.
  it('a heading demoted one level', () => {
    expect(compareByFiles(demoted(UNDER_IT))).toBe('')
    expect(compareByFiles(demoted(ENDS_IN_A_SPACE))).toBe('')
  })

  // The row under Pasted task, placed under Meeting as well, before its own
  // heading in the file: Pasted task reads alike in both texts and is left
  // out, with the place the index holds there, which the order of the two
  // is read from. The row is asked of that file, by its heading.
  it('a placement line added, to a row of an unchanged page of the same file', () => {
    const diff = compareByFiles(atHeading(MEETING, (lines, h) => void lines.splice(h.end, 0, `${'*'.repeat(h.level + 1)} [[id:${UNDER_IT}][under it]]`)))
    expect(diff).toBe('')
    // A second try reads the month in part again, the row's heading under Pasted task kept.
    expect(reads.tries).toBeGreaterThan(1)
    expect([...reads.parts]).toEqual([LIBRARY_OCTOBER])
    expect(idsOf(reads.after.get(LIBRARY_OCTOBER))).toContain(UNDER_IT)
    expect(reads.whole).toBe(0)
  })

  // What reading in part is for: a word changed in a large file reads its
  // row and the page above it, and no file whole.
  it('a word changed in a month of 2,000 pages of 5 rows reads two headings', () => {
    const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n:END:\n`
    const id = (page: number, row: number) => `99999999-0000-4000-a000-${String(page * 10 + row).padStart(12, '0')}`
    const pages: string[] = []
    for (let page = 1; page <= 2000; page++) {
      pages.push(`*** Page ${page}\n${drawer(id(page, 0))}`)
      for (let row = 1; row <= 5; row++) pages.push(`**** Row ${row} of page ${page}\n${drawer(id(page, row))}`)
    }
    const source = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME)}** Library\n${drawer(LIBRARY)}${pages.join('')}`
    const diff = compareByFiles(
      texts => {
        const text = texts.text.replace('* Row 3 of page 1200\n', '* Row 3 of page 1200, edited\n')
        if (text === texts.text) throw new Error('the month holds no such row')
        return { ...texts, text }
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.kept).toBe(2)
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A list read by its window (EA15b part 4c): the pages before the new one
  // read alike in both texts and are left out, but for the last of them, the
  // neighbour the Library's list is written after.
  it('a page added to a month of 2,000 pages reads 3 headings of it', async () => {
    const drawer = (id: string, day = '05 Mon') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-${day} 10:00]\n:END:\n`
    const id = (page: number, row: number) => `99999999-0000-4000-a000-${String(page * 10 + row).padStart(12, '0')}`
    const pages: string[] = []
    for (let page = 1; page <= 2000; page++) {
      pages.push(`*** Page ${page}\n${drawer(id(page, 0))}`)
      for (let row = 1; row <= 5; row++) pages.push(`**** Row ${row} of page ${page}\n${drawer(id(page, row))}`)
    }
    const source = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME)}** Library\n${drawer(LIBRARY)}${pages.join('')}`
    const diff = await compareByFilesInSteps(
      texts => {
        const lines = texts.text.split('\n')
        const last = headings(lines).find(h => h.id === id(2000, 0))
        if (last === undefined) throw new Error('the month holds no such page')
        const stars = '*'.repeat(last.level)
        const added = `${stars} Page 2001\n${drawer(id(2001, 0), '06 Tue')}${stars}* Row 1 of page 2001\n${drawer(id(2001, 1), '06 Tue')}`
        lines.splice(last.end, 0, ...added.split('\n').slice(0, -1))
        return { ...texts, text: lines.join('\n') }
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.kept).toBe(3)
    expect(reads.whole).toBe(0)
  }, 120_000)

  // Asks by heading (EA15b part 4c, E54): what a try needs of a file it
  // left out it asks by the headings it can name, and the file is cut down
  // to them and the ones above them.

  const pageDrawer = (id: string, at: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [${at}]\n:END:\n`
  const pageId = (m: number, page: number, row: number) => `99999999-0000-4000-a00${m}-${String(page * 10 + row).padStart(12, '0')}`
  /** A Library month of 30 pages of 2 rows, each page made two minutes after the one before; the page `tagged` carries a tag. */
  const monthOfPages = (m: number, day: string, tagged = 0): string => {
    const out: string[] = []
    for (let page = 1; page <= 30; page++) {
      const at = `2026-0${m}-${day} 10:${String(2 * (page - 1)).padStart(2, '0')}`
      out.push(`*** Page ${page} of month ${m}${page === tagged ? '  :topic:' : ''}\n${pageDrawer(pageId(m, page, 0), at)}`)
      for (let row = 1; row <= 2; row++) out.push(`**** Row ${row} of page ${page} of month ${m}\n${pageDrawer(pageId(m, page, row), at)}`)
    }
    return out.join('')
  }
  const rootAndHome = `* Root\n${pageDrawer('00000000-0000-0000-0000-000000000001', '2026-01-05 Mon 10:00')}** Home\n${pageDrawer(HOME, '2026-01-05 Mon 10:00')}`
  /** The ids of the headings a text holds, in its order. */
  const idsOf = (text: string | undefined) => [...(text ?? '').matchAll(/^:ID:\s+(\S+)$/gmu)].map(m => present(m[1]))

  // The Trash holds a page that went from the Library after a page of
  // February. January's last page is removed outside: the Library's list is
  // read, the entry is grafted into it after the page its place names, and
  // February, which nothing changed in, is read for that page alone.
  it('a trash entry after a page of another month reads that page alone', async () => {
    const after = pageId(2, 20, 0)
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}`
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000021\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n:END:\n`
    const diff = await compareByFilesInSteps(
      before => {
        if (!before.trash.includes(`[[id:${LIBRARY}][Library]] after [[id:${after}]`)) throw new Error('the trash entry went after another page')
        return removed(pageId(1, 30, 0))(before)
      },
      { text: source, trash },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    // Both months in part: January by its window, February by the page asked for.
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([after])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A page of the Library's January, tagged, so the Library keeps it, is
  // placed under a day of another year's October as well. The page's
  // heading is removed outside: its other place says where it is written
  // now, so that place is asked for, and October is cut down to the day and
  // the page's line under it.
  it('a block placed again reads its day’s place alone', () => {
    const page = pageId(1, 12, 0)
    const days: string[] = []
    for (let day = 1; day <= 20; day++) {
      days.push(`***** ${dayHeading(2025, 10, day)}\n`)
      for (let row = 1; row <= 3; row++) days.push(`****** Row ${row} of day ${day}\n${pageDrawer(pageId(9, day, row), '2025-10-01 Wed 09:00')}`)
      if (day === 7) days.push(`****** [[id:${page}][Page 12 of month 1]]\n`)
    }
    const calendar =
      `** Calendar\n:PROPERTIES:\n:ID: ${CALENDAR}\n:END:\n*** 2025\n:PROPERTIES:\n:ID: ${yearBlockId(2025)}\n:END:\n` +
      `**** ${monthHeading(2025, 10)}\n${days.join('')}`
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon', 12)}${calendar}`
    const october = 'calendar/2025-10.org'
    const diff = compareByFiles(
      before => {
        if (!splitText(before.text, hostTimeZone(), NOW).get(october)?.includes(`[[id:${page}]`)) throw new Error('the day holds no place of the page')
        return removed(page)(before)
      },
      { text: source, trash: '' },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual([october, 'library/2026-01.org'])
    // The day, and the page's line under it.
    expect((reads.after.get(october) ?? '').split('\n').filter(line => /^\*+ /u.test(line))).toEqual([`* ${dayHeading(2025, 10, 7)}`, `** [[id:${page}][Page 12 of month 1]]`])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // One round of asks (EA15b part 4c, step 4). The Trash holds a page that
  // went from the Library after a page of February with no rows, and a row
  // that went from under that page and from under a page of March, which
  // has none either. January's last page is removed outside. The first
  // entry names February's page; the second touches nothing the texts hold
  // until that page is asked for, and then names March's. Both are asked in
  // the first try, each month cut down to its page.
  it('a trash entry that reaches a third file through a page asked for is asked in the same try', async () => {
    const bare = (m: number) => pageId(m, 40, 0)
    const bareOf = (m: number, day: string) => `*** A page with no rows of month ${m}\n${pageDrawer(bare(m), `2026-0${m}-${day} 11:30`)}`
    const source =
      `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}` +
      `${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}${bareOf(2, '03 Tue')}${monthOfPages(3, '03 Tue')}${bareOf(3, '03 Tue')}`
    const times = ':CREATED: [2026-03-04 Wed 10:39]\n:UPDATED: [2026-03-04 Wed 10:39]\n:TRASHED: [2026-03-10 Tue 10:00]\n'
    const trash =
      `* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000031\n${times}` +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${bare(2)}][A page with no rows of month 2]]\n:END:\n` +
      `* A row trashed from under two pages\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000032\n${times}` +
      `:TRASHED_FROM: [[id:${bare(2)}][A page with no rows of month 2]]\n` +
      `:TRASHED_FROM+: [[id:${bare(3)}][A page with no rows of month 3]]\n:END:\n`
    const diff = await compareByFilesInSteps(
      before => {
        if (!before.trash.includes(`:TRASHED_FROM+: [[id:${bare(3)}]`)) throw new Error('the row went from under one page')
        return removed(pageId(1, 30, 0))(before)
      },
      { text: source, trash },
    )
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org', 'library/2026-03.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([bare(2)])
    expect(idsOf(reads.after.get('library/2026-03.org'))).toEqual([bare(3)])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // The comparison beside the Trash's asks (EA15b part 4c, step 4). The
  // Trash holds a page that went from the Library after a page of February,
  // and a tagged page of January is placed under a day of another year's
  // October as well. That page's heading is removed outside. The Trash asks
  // for February's page, and the comparison, run in the same try, for the
  // page's place under the day: one more read holds both.
  it('a trash entry’s page and a block’s other place are asked in the same try', () => {
    const page = pageId(1, 12, 0)
    const after = pageId(2, 20, 0)
    const days: string[] = []
    for (let day = 1; day <= 20; day++) {
      days.push(`***** ${dayHeading(2025, 10, day)}\n`)
      for (let row = 1; row <= 3; row++) days.push(`****** Row ${row} of day ${day}\n${pageDrawer(pageId(9, day, row), '2025-10-01 Wed 09:00')}`)
      if (day === 7) days.push(`****** [[id:${page}][Page 12 of month 1]]\n`)
    }
    const calendar =
      `** Calendar\n:PROPERTIES:\n:ID: ${CALENDAR}\n:END:\n*** 2025\n:PROPERTIES:\n:ID: ${yearBlockId(2025)}\n:END:\n` +
      `**** ${monthHeading(2025, 10)}\n${days.join('')}`
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon', 12)}${monthOfPages(2, '03 Tue')}${calendar}`
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000041\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n:END:\n`
    const october = 'calendar/2025-10.org'
    expect(compareByFiles(removed(page), { text: source, trash })).toBe('')
    expect(reads.tries).toBe(2)
    expect([...reads.parts].sort()).toEqual([october, 'library/2026-01.org', 'library/2026-02.org'])
    expect(idsOf(reads.after.get('library/2026-02.org'))).toEqual([after])
    expect(reads.whole).toBe(0)
  }, 120_000)

  // Asked with its rows (EA15b part 4d). The Trash holds a node that went
  // from the Library after a page of February and from under a page of
  // January, after that page's first row. A page is added at January's end
  // outside. The entry's place under January's page is read with that
  // page's rows, and no file whole.
  const trashedFromTwo = (parent: string, row: string, after: string) =>
    '* A node trashed from the Library and from under a page\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000051\n' +
    ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
    `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 20 of month 2]]\n` +
    `:TRASHED_FROM+: [[id:${parent}][Page 10 of month 1]] after [[id:${row}][Row 1 of page 10 of month 1]]\n:END:\n`
  const twoMonths = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${monthOfPages(1, '05 Mon')}${monthOfPages(2, '03 Tue')}`
  const pageAddedToJanuary = (before: WorkspaceTexts): WorkspaceTexts => {
    const lines = before.text.split('\n')
    const last = headings(lines).find(h => h.id === pageId(1, 30, 0))
    if (last === undefined) throw new Error('the month holds no such page')
    const stars = '*'.repeat(last.level)
    const added = `${stars} A page made outside\n${pageDrawer(pageId(1, 31, 0), '2026-01-05 Mon 11:20')}${stars}* Its row\n${pageDrawer(pageId(1, 31, 1), '2026-01-05 Mon 11:20')}`
    lines.splice(last.end, 0, ...added.split('\n').slice(0, -1))
    return { ...before, text: lines.join('\n') }
  }
  it('a trash entry under a page left out of a month, and a page added at the month’s end: the page is read with its rows', async () => {
    const parent = pageId(1, 10, 0)
    const trash = trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0))
    stepped.kinds = []
    const diff = await compareByFilesInSteps(pageAddedToJanuary, { text: twoMonths, trash })
    expect(diff).toBe('')
    expect(reads.tries).toBe(2)
    // The first try's task ends at its read: the comparison run beside the Trash's asks is a task of its own, in pieces.
    expect(stepped.kinds[0]).toBe('plan')
    expect(stepped.kinds.indexOf('part')).toBeLessThan(stepped.kinds.indexOf('try'))
    expect(stepped.kinds.filter(kind => kind === 'try')).toHaveLength(1)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    expect(reads.whole).toBe(0)
    // January: the page the entry stood under with its two rows, the last page before the new one, the new page and its row.
    expect(idsOf(reads.after.get('library/2026-01.org'))).toEqual([parent, pageId(1, 10, 1), pageId(1, 10, 2), pageId(1, 30, 0), pageId(1, 31, 0), pageId(1, 31, 1)])
  }, 120_000)

  // The same Trash, and a row added outside at the end of a page of 40 rows
  // the entry stood under: the page's list is read in full, each row by its
  // own lines, and its month stays in part (part 4c read it whole).
  it('a row added to a long page a trash entry stood under reads the page’s rows, and no file whole', () => {
    const parent = pageId(1, 10, 0)
    const long = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const page = headings(lines).find(h => h.id === parent)
      if (page === undefined) throw new Error('the month holds no such page')
      const stars = '*'.repeat(page.level + 1)
      const rowsOf: string[] = []
      for (let row = 3; row <= 40; row++) rowsOf.push(...`${stars} Row ${row} of page 10 of month 1\n${pageDrawer(pageId(1, 10, 100 + row), '2026-01-05 Mon 10:18')}`.split('\n').slice(0, -1))
      lines.splice(page.end, 0, ...rowsOf)
      return { ...before, text: lines.join('\n') }
    }
    const from = long({ text: twoMonths, trash: trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0)) })
    const diff = compareByFiles(before => {
      const lines = before.text.split('\n')
      const page = headings(lines).find(h => h.id === parent)
      if (page === undefined) throw new Error('the month holds no such page')
      lines.splice(page.end, 0, ...`${'*'.repeat(page.level + 1)} A row made outside\n${pageDrawer(pageId(1, 10, 999), '2026-01-06 Tue 09:00')}`.split('\n').slice(0, -1))
      return { ...before, text: lines.join('\n') }
    }, from)
    expect(diff).toBe('')
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBeLessThanOrEqual(3)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // And a row removed outside from that page, the month's pages the same:
  // the Library is held with pages left out, the entry's place under it
  // reads alike in both texts, and no file is read whole for it.
  it('a row removed from a page a trash entry stood under, its month’s pages the same, reads no file whole', () => {
    const parent = pageId(1, 10, 0)
    const trash = trashedFromTwo(parent, pageId(1, 10, 1), pageId(2, 20, 0))
    const diff = compareByFiles(removed(pageId(1, 10, 2)), { text: twoMonths, trash })
    expect(diff).toBe('')
    expect(reads.whole).toBe(0)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // A Library month's window does not widen (part 4d): a page asked for in
  // the run it leaves out stays alone. The hard cases write the Library's
  // list from a neighbour far from the window, and the refile places what moved.
  const trashedAfter = (after: string, n: number) =>
    `* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000000${n}\n` +
    ':CREATED: [2026-01-05 Mon 10:09]\n:UPDATED: [2026-01-05 Mon 10:09]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
    `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${after}][Page 5 of month 1]]\n:END:\n`
  it('a page put back outside at the month’s end, its trash entry far from there, and a page trashed outside from after a page far from it', async () => {
    const far = pageId(1, 5, 0)
    // Put back: the entry leaves the trash file, and its heading is typed at January's end.
    const putBack = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const last = headings(lines).find(h => h.id === pageId(1, 30, 0))
      if (last === undefined) throw new Error('the month holds no such page')
      lines.splice(last.end, 0, ...`${'*'.repeat(last.level)} A page trashed from the Library\n${pageDrawer('44444444-0000-4000-a000-000000000061', '2026-01-05 Mon 10:09')}`.split('\n').slice(0, -1))
      return { text: lines.join('\n'), trash: '' }
    }
    expect(await compareByFilesInSteps(putBack, { text: twoMonths, trash: trashedAfter(far, 61) })).toBe('')
    expect(reads.whole).toBe(0)
    // Trashed outside: January's last page leaves the file, and the trash file gains it, after a page far from it.
    const trashedOutside = (before: WorkspaceTexts): WorkspaceTexts => {
      const gone = removed(pageId(1, 30, 0))(before)
      const entry =
        `* Page 30 of month 1\n:PROPERTIES:\n:ID: ${pageId(1, 30, 0)}\n:CREATED: [2026-01-05 Mon 10:58]\n:TRASHED: [2026-02-11 Wed 10:00]\n` +
        `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${far}][Page 5 of month 1]]\n:END:\n`
      return { text: gone.text, trash: before.trash + entry }
    }
    expect(compareByFiles(trashedOutside, { text: twoMonths, trash: '' })).toBe('')
    expect(reads.whole).toBe(0)
    // And with an entry already after the far page.
    expect(compareByFiles(trashedOutside, { text: twoMonths, trash: trashedAfter(far, 62) })).toBe('')
    expect(reads.whole).toBe(0)
  }, 120_000)

  // A walk of its own (part 4d): Trash entries with a place under the
  // Library and one under a page of rows, and edits outside to that page, to
  // another page, and to the month's pages.
  it('after random edits near pages the Trash’s entries stood under, no file whole for an entry that reads alike', async () => {
    const seeds = Number(process.env['TRASH_SEEDS'] ?? 120)
    const failures: string[] = []
    const whole: string[] = []
    for (let seed = Number(process.env['TRASH_FROM'] ?? 1); seed <= seeds; seed++) {
      const next = rng(seed * 7919)
      const pick = (n: number) => 1 + Math.floor(next() * n)
      const entries: string[] = []
      const parents: string[] = []
      for (let e = 0; e < pick(3); e++) {
        const parent = pageId(1, pick(30), 0)
        parents.push(parent)
        const afterPage = pageId(pick(2), pick(30), 0)
        const row = next() < 0.3 ? null : parent.slice(0, -1) + String(pick(2))
        const both = next() < 0.8
        entries.push(
          `* A node trashed, ${e}\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000007${seed % 10}${e}\n` +
            `:CREATED: [2026-01-05 Mon 10:${String(10 + pick(40)).padStart(2, '0')}]\n:TRASHED: [2026-02-1${e} Tue 10:00]\n` +
            (both ? `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${afterPage}][a page]]\n:TRASHED_FROM+: ` : ':TRASHED_FROM: ') +
            `[[id:${parent}][a page]]${row === null ? '' : ` after [[id:${row}][a row]]`}\n:END:\n`,
        )
      }
      const done: string[] = []
      const change = (before: WorkspaceTexts): WorkspaceTexts => {
        let texts = before
        for (let k = 0; k < pick(3); k++) {
          const target = next() < 0.7 ? present(parents[pick(parents.length) - 1]) : pageId(pick(2), pick(30), 0)
          const kind = pick(6)
          const lines = texts.text.split('\n')
          const page = headings(lines).find(h => h.id === target)
          if (page === undefined) continue
          const kids = headings(lines).filter(h => h.at > page.at && h.at < page.end && h.level === page.level + 1)
          const stars = '*'.repeat(page.level + 1)
          const fresh = (n: number) => `${stars} A row made outside ${seed} ${k}\n${pageDrawer(`55555555-0000-4000-a000-00000000${String(seed).padStart(3, '0')}${k}${n}`, '2026-01-06 Tue 09:00')}`.split('\n').slice(0, -1)
          if (kind === 1 && kids.length > 0) {
            const kid = present(kids[pick(kids.length) - 1])
            lines.splice(kid.at, kid.end - kid.at)
            done.push(`a row removed from ${target}`)
          } else if (kind === 2) {
            lines.splice(page.end, 0, ...fresh(1))
            done.push(`a row added at the end of ${target}`)
          } else if (kind === 3 && kids.length > 0) {
            lines.splice(present(kids[0]).at, 0, ...fresh(2))
            done.push(`a row added at the start of ${target}`)
          } else if (kind === 4 && kids.length > 1) {
            const moved = lines.splice(present(kids[0]).at, present(kids[0]).end - present(kids[0]).at)
            lines.splice(present(kids[1]).end - moved.length, 0, ...moved)
            done.push(`the first row of ${target} moved after the second`)
          } else if (kind === 5 && kids.length > 0) {
            lines[present(kids[0]).at] = `${String(lines[present(kids[0]).at])}, edited`
            done.push(`a word changed in a row of ${target}`)
          } else {
            const last = headings(lines).find(h => h.id === pageId(1, 30, 0))
            if (last === undefined) continue
            const top = '*'.repeat(last.level)
            lines.splice(last.end, 0, ...`${top} A page made outside ${seed} ${k}\n${pageDrawer(`66666666-0000-4000-a000-00000000${String(seed).padStart(3, '0')}${k}0`, '2026-01-05 Mon 11:2' + k)}`.split('\n').slice(0, -1))
            done.push('a page added at the end of the month')
          }
          texts = { ...texts, text: lines.join('\n') }
        }
        return texts
      }
      const diff = seed % 5 === 0 ? await compareByFilesInSteps(change, { text: twoMonths, trash: entries.join('') }) : compareByFiles(change, { text: twoMonths, trash: entries.join('') })
      if (diff !== '') failures.push(`seed ${seed} (${done.join('; ')}):\n${diff}`)
      if (reads.whole > 0) whole.push(`seed ${seed} (${done.join('; ')})`)
    }
    expect(`${failures.length} differ\n${failures.slice(0, 3).join('\n\n')}`).toBe(`0 differ\n`)
    // No file whole in any of them: every entry reads alike in both trash files.
    expect(whole).toEqual([])
  }, 600_000)

  // F15 (EA15b part 4d). Seven pages of January are made in one minute,
  // and three pages of that minute are in the Trash, one of them standing
  // after another. The first is put back outside, under Home. The entry
  // that stood after it now goes last under the Library, so the Library's
  // list is written from the page before them on, and the pages kept by
  // their headings for the Trash's places stand among pages the texts
  // leave out. Pages made in one minute stand in the order a load makes
  // their blocks: the pages between are asked for, by their headings.
  it('a trashed page put back outside, another entry standing after it, among pages made in one minute', () => {
    const out: string[] = []
    for (let page = 1; page <= 30; page++) {
      const at = `2026-01-05 Mon 10:${String(page >= 10 && page <= 16 ? 18 : 2 * (page - 1)).padStart(2, '0')}`
      out.push(`*** Page ${page} of month 1\n${pageDrawer(pageId(1, page, 0), at)}`)
      for (let row = 1; row <= 2; row++) out.push(`**** Row ${row} of page ${page} of month 1\n${pageDrawer(pageId(1, page, row), at)}`)
    }
    const source = `${rootAndHome}** Library\n${pageDrawer(LIBRARY, '2026-01-05 Mon 10:00')}${out.join('')}${monthOfPages(2, '03 Tue')}`
    const entry = (n: number, made: string, trashedAt: string, after: string | null) =>
      `* A page trashed from the Library, ${n}\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-0000000000${n}\n:CREATED: [${made}]\n:TRASHED: [${trashedAt}]\n` +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]]${after === null ? '' : ` after [[id:${after}][a page]]`}\n:END:\n`
    const trash =
      entry(81, '2026-01-05 Mon 10:18', '2026-02-10 Tue 10:00', pageId(1, 12, 0)) +
      entry(82, '2026-01-05 Mon 10:18', '2026-02-11 Wed 10:00', '44444444-0000-4000-a000-000000000081') +
      entry(83, '2026-01-05 Mon 10:18', '2026-02-12 Thu 10:00', pageId(1, 14, 0))
    const putBackUnderHome = (before: WorkspaceTexts): WorkspaceTexts => {
      const lines = before.text.split('\n')
      const home = headings(lines).find(h => h.id === HOME)
      if (home === undefined) throw new Error('no Home')
      lines.splice(home.end, 0, ...`${'*'.repeat(home.level + 1)} A page trashed from the Library, 81\n${pageDrawer('44444444-0000-4000-a000-000000000081', '2026-01-05 Mon 10:18')}`.split('\n').slice(0, -1))
      const entries = before.trash.split(/^(?=\* )/mu).filter(e => !e.includes(':ID: 44444444-0000-4000-a000-000000000081'))
      if (!before.trash.includes('after [[id:44444444-0000-4000-a000-000000000081]')) throw new Error('no entry stands after the page put back')
      return { text: lines.join('\n'), trash: entries.join('') }
    }
    const diff = compareByFiles(putBackUnderHome, { text: source, trash })
    expect(diff).toBe('')
    // January in part still, with the pages between asked for in a third try.
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBe(3)
    expect([...reads.parts]).toContain('library/2026-01.org')
  }, 120_000)

  // Two months changed in one reload (part 4d): a page added at January's
  // end, and a word changed in a row of a page of February. February's
  // pages read alike, and the Library's list is read as changed in January:
  // it is written between neighbours, and February stays in part.
  it('a page added to one month and a word changed in another read neither month whole', () => {
    const both = (before: WorkspaceTexts): WorkspaceTexts => {
      const added = pageAddedToJanuary(before)
      const text = added.text.replace('* Row 1 of page 12 of month 2\n', '* Row 1 of page 12 of month 2, edited\n')
      if (text === added.text) throw new Error('February holds no such row')
      return { ...added, text }
    }
    expect(compareByFiles(both, { text: twoMonths, trash: '' })).toBe('')
    expect(reads.whole).toBe(0)
    expect(reads.tries).toBe(1)
    expect([...reads.parts].sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    // With an entry of the Trash under the Library, after a page of February.
    const trash =
      '* A page trashed from the Library\n:PROPERTIES:\n:ID: 44444444-0000-4000-a000-000000000091\n' +
      ':CREATED: [2026-02-03 Tue 10:39]\n:UPDATED: [2026-02-03 Tue 10:39]\n:TRASHED: [2026-02-10 Tue 10:00]\n' +
      `:TRASHED_FROM: [[id:${LIBRARY}][Library]] after [[id:${pageId(2, 20, 0)}][Page 20 of month 2]]\n:END:\n`
    expect(compareByFiles(both, { text: twoMonths, trash })).toBe('')
    expect(reads.whole).toBe(0)
  }, 120_000)

  // EA15b part 4b, step 7b: a try's read and its comparison run in pieces
  // between its turns. A month of 6,000 pages read whole on both sides, a
  // text of about two million characters, ends its task six times or more.
  it('a plan of a text past a million characters yields between its pieces', () => {
    const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-01-05 Mon 10:00]\n:END:\n`
    const id = (page: number, row: number) => `99999999-0000-4000-a000-${String(page * 10 + row).padStart(12, '0')}`
    const pages: string[] = []
    for (let page = 1; page <= 6000; page++) {
      pages.push(`*** Page ${page}\n${drawer(id(page, 0))}`)
      for (let row = 1; row <= 2; row++) pages.push(`**** Row ${row} of page ${page}\n${drawer(id(page, row))}`)
    }
    const source = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME)}** Library\n${drawer(LIBRARY)}${pages.join('')}`
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-pieces-'))
    try {
      const first = load({ text: source, trash: '' }, join(root, 'first'))
      const before = saved(first)
      first.close()
      expect(before.text.length).toBeGreaterThan(1 << 20)
      const after = { ...before, text: before.text.replace('* Row 2 of page 3000\n', '* Row 2 of page 3000, edited\n') }
      expect(after.text).not.toBe(before.text)
      const opts = {
        syncTagTemplate: (dd: Database, tag: string, at: number) => { syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at) },
        now: NOW,
      }
      const kept = load(before, join(root, 'kept'))
      const twin = load(before, join(root, 'twin'))
      try {
        const pieces = planReloadSteps(kept, before, after, opts)
        let yields = 0
        let at = pieces.next()
        while (at.done !== true) {
          yields++
          at = pieces.next()
        }
        expect(yields).toBeGreaterThanOrEqual(6)
        const inPieces = at.value
        const inOne = planReload(twin, before, after, opts)
        if (!('steps' in inPieces) || !('steps' in inOne)) throw new Error('the reload planned no steps')
        expect(inPieces.size).toBe(inOne.size)
        expect(stepThrough(kept, inPieces)).toEqual(stepThrough(twin, inOne))
        const known = new Set([...after.text.matchAll(UUID)].map(m => m[0]))
        expect(graphDiff(graphText(kept, known), graphText(twin, known))).toBe('')
      } finally {
        kept.close()
        twin.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 120_000)
})

// ---------------------------------------------------------------------------
// A chunk a step (EA15b part 4b): a slice is as long as its longest step
// ---------------------------------------------------------------------------

describe('a long list and a long pass of a reload run a chunk a step (EA15b part 4b)', () => {
  const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-28 Wed 09:52]\n:END:`
  const rowId = (n: number) => `99990000-0000-4000-a000-${String(n).padStart(12, '0')}`
  const countUnder = (db: Database, parent: string) => db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(parent) as number

  /** `texts` with rows of `numbers` under Home, after its own, each with its drawer. */
  const withRows = (texts: WorkspaceTexts, numbers: readonly number[], tag = ''): WorkspaceTexts => {
    const lines = texts.text.split('\n')
    const home = headings(lines).find(h => h.id === HOME)
    if (home === undefined) throw new Error('the corpus holds no Home')
    const stars = '*'.repeat(home.level + 1)
    lines.splice(home.end, 0, ...numbers.flatMap(n => [`${stars} counted row ${n}${tag}`, ...drawer(rowId(n)).split('\n')]))
    return { text: lines.join('\n'), trash: texts.trash }
  }

  /**
   * The index of `before`, and the plan of its reload to `after` driven a
   * step at a time, by hand, in a transaction rolled back at the end, with
   * the foreign keys off: what `read` answers before the first step, at each
   * yield and at the end.
   */
  const atEachStep = (texts: (saved: WorkspaceTexts) => { before: WorkspaceTexts; after: WorkspaceTexts }, read: (db: Database) => number): number[] => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-reload-steps-'))
    try {
      const first = load(corpus, join(root, 'first'))
      const { before, after } = texts(saved(first))
      first.close()
      const kept = load(before, join(root, 'kept'))
      try {
        const plan = planReload(kept, before, after, {
          syncTagTemplate: (dd: Database, tag: string, at: number) => { syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, at) },
          now: NOW,
        })
        if (!('steps' in plan)) throw new Error('the reload planned no steps')
        const seen = [read(kept)]
        kept.pragma('foreign_keys = OFF')
        try {
          kept.exec('BEGIN')
          try {
            for (let step = plan.steps.next(); step.done !== true; step = plan.steps.next()) seen.push(read(kept))
            seen.push(read(kept))
          } finally {
            kept.exec('ROLLBACK')
          }
        } finally {
          kept.pragma('foreign_keys = ON')
        }
        return seen
      } finally {
        kept.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  const all = Array.from({ length: 130 }, (_, i) => i + 1)

  it('120 rows gone from one list leave it 50 places a step at most', () => {
    const seen = atEachStep(
      texts => ({ before: withRows(texts, all), after: withRows(texts, [...all.slice(0, 5), ...all.slice(125)]) }),
      db => countUnder(db, HOME),
    )
    expect(present(seen[0]) - present(seen[seen.length - 1])).toBe(120)
    const falls = seen.slice(1).map((count, i) => present(seen[i]) - count)
    expect(Math.max(...falls)).toBeLessThanOrEqual(50)
  }, 60_000)

  it('250 tagged rows come to Home are filed in the Library 100 a step at most', () => {
    const seen = atEachStep(
      texts => ({ before: texts, after: withRows(texts, Array.from({ length: 250 }, (_, i) => i + 1), '  :project:') }),
      db => countUnder(db, LIBRARY),
    )
    expect(present(seen[seen.length - 1]) - present(seen[0])).toBeGreaterThanOrEqual(250)
    const rises = seen.slice(1).map((count, i) => count - present(seen[i]))
    expect(Math.max(...rises)).toBeLessThanOrEqual(100)
  }, 60_000)
})
