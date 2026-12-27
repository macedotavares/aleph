// The file's third rule (docs/engine.md, The file's four rules): one heading
// per `:ID:` across the folder, links elsewhere. Backlog #2087: after random
// edits, a save wrote a tag in full twice, under Tags and under the row a
// link line had placed it under, its Fields and Template with it. The Tags
// heading writes every tag in full, so the writer takes it as the tag's home
// and writes each other place as a link line, as it does a definition's.
// The walk holds the rule after a load and after a reload by file.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { joinFolder, splitText } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from '../services/context.js'
import { updateBlock } from '../services/block-edits.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import { corpus, edit, filesReload, idsOf, load, NOW } from '../../../test-support/reload-harness.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { reloadByFiles } from './reload-files.js'
import { renderFolder, serializeWorkspace } from './sync.js'
import { renderTrash } from './trash-render.js'

const STAMP = '[2026-09-24 Thu 09:00]'
const drawer = (id: string, ...lines: string[]) => [':PROPERTIES:', `:ID: ${id}`, `:CREATED: ${STAMP}`, ...lines, ':END:'].join('\n')
const TAG = 'ab000000-0000-4000-a000-000000000001'
const FIELDS = 'ab000000-0000-4000-a000-000000000002'
const ROW = 'ab000000-0000-4000-a000-000000000003'
const DEF = 'ab000000-0000-4000-a000-000000000004'
const TEMPLATE = 'ab000000-0000-4000-a000-000000000005'
const TEMPLATE_ROW = 'ab000000-0000-4000-a000-000000000006'

/** A row in Home, `underRow` under it, and a tag with a field and a Template row. */
const source = (underRow: string) =>
  [
    '* Root',
    drawer('00000000-0000-0000-0000-000000000001'),
    '** Home',
    drawer('00000000-0000-0000-0000-000000000008'),
    '*** Plan the garden',
    drawer(ROW),
    ...(underRow === '' ? [] : [underRow]),
    '** Library',
    drawer('00000000-0000-0000-0000-000000000002'),
    '** Calendar',
    drawer('00000000-0000-0000-0000-000000000003'),
    '** Tags',
    drawer('00000000-0000-0000-0000-000000000004'),
    '*** errand',
    drawer(TAG),
    '**** Fields',
    drawer(FIELDS, ':KIND: fields'),
    `***** [[ref:${DEF}][where]]`,
    '**** Template',
    drawer(TEMPLATE, ':KIND: template'),
    '***** Bring a bag',
    drawer(TEMPLATE_ROW),
    '** Properties',
    drawer('00000000-0000-0000-0000-000000000005', ':KIND: properties'),
    '*** where',
    drawer(DEF),
    '',
  ].join('\n')

/** The ids written on more than one heading. */
const twice = (...texts: string[]) => {
  const seen = new Map<string, number>()
  for (const id of texts.flatMap(idsOf)) seen.set(id, (seen.get(id) ?? 0) + 1)
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id)
}

const dirs: string[] = []
const fresh = (): Database => {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-one-id-'))
  dirs.push(dir)
  return openDatabase(dir)
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('one heading per id', () => {
  it('a link line naming a tag, typed under a row, stays a link line; the tag keeps its one heading under Tags', () => {
    const db = fresh()
    try {
      loadWorkspace(db, source(`**** [[id:${TAG}][errand]]`))
      const text = serializeWorkspace(db)
      expect(twice(text), text).toEqual([])
      expect(text).toContain(`**** [[id:${TAG}][errand]]`)
      expect(twice(...renderFolder(db).files.values())).toEqual([])
    } finally {
      db.close()
    }
  })

  it('a save of the file holding the row, after typing in it, writes the link line again', () => {
    const db = fresh()
    try {
      loadWorkspace(db, source(`**** [[id:${TAG}][errand]]`))
      const folder = new Map<string, string>(renderFolder(db).files)
      const writer = new OrgWriter(db, null, (path) => folder.get(path) ?? null)
      writer.install()
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      updateBlock(ctx, ROW, 'Plan the garden, and the hedge', null)
      const files = writer.render().files
      expect([...files.keys()]).toContain('home.org')
      for (const [path, text] of files) {
        if (text === null) folder.delete(path)
        else folder.set(path, String(text))
      }
      const all = [...folder.values()]
      expect(twice(...all), all.join('\n')).toEqual([])
      expect(all.join('\n')).toContain(`[[id:${TAG}][errand]]`)
    } finally {
      db.close()
    }
  })

  // `WALK_SEEDS=800` runs a longer walk by hand. Seeds 5, 15, 91 and 104 of 200 broke the rule before #2087, each placing a tag under a row.
  it('after six random edits a seed, every save of a load and of a reload by file', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-one-id-walk-'))
    const failures: string[] = []
    const tag = (dd: Database, name: string, at: number) => {
      syncTagTemplate({ db: dd, requestOrgSync: () => {} }, name, at)
    }
    const savedTwice = (db: Database) => {
      const r = renderFolder(db)
      return twice(...r.files.values(), renderTrash(db, r.written).text)
    }
    try {
      const first = load(corpus, join(root, 'first'))
      const rendered = renderFolder(first)
      const before = { text: joinFolder(rendered.files).text, trash: renderTrash(first, rendered.written).text }
      first.close()
      expect(twice(before.text, before.trash)).toEqual([])
      const seeds = Number(process.env['WALK_SEEDS'] ?? 60)
      for (let seed = 1; seed <= seeds; seed++) {
        const { texts, done } = edit(before, seed, 6)
        const loaded = load(texts, join(root, `loaded-${seed}`))
        const byLoad = savedTwice(loaded)
        loaded.close()
        const kept = load(before, join(root, `kept-${seed}`))
        const reload = filesReload(rendered.files, splitText(texts.text, hostTimeZone(), NOW), { before: before.trash, after: texts.trash })
        const result = reloadByFiles(kept, reload, { syncTagTemplate: tag, now: NOW })
        const byReload = result.ok ? savedTwice(kept) : [`refused: ${result.reason}`]
        kept.close()
        if (byLoad.length + byReload.length > 0) failures.push(`seed ${seed}: load ${byLoad.join(', ')}; reload ${byReload.join(', ')} (${done.join('; ')})`)
        rmSync(join(root, `loaded-${seed}`), { recursive: true, force: true })
        rmSync(join(root, `kept-${seed}`), { recursive: true, force: true })
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
    expect(failures.join('\n')).toBe('')
  }, 600_000)
})
