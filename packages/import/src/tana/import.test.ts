import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { present, type ImportedPlace, type ImportedRow, type ImportedWorkspace, type ImportTarget } from '@aleph/shared'
import { readTanaFull } from './full.js'
import { importTana, mediaAddresses, type TanaImportOptions } from './import.js'
import { TIF_VERSION, type TifContents } from './format.js'

const idOf = (key: string): string => createHash('sha1').update(key).digest('hex').slice(0, 12)
const id = (tana: string): string => idOf(`tana:${tana}`)
const NOTHING: ImportTarget = { tags: new Map(), fields: [] }

function run(contents: TifContents, options: Partial<TanaImportOptions> = {}): ImportedWorkspace {
  return importTana([{ name: 'x', text: JSON.stringify({ version: TIF_VERSION, contents }), key: 'x' }], {
    idOf,
    zone: 'Europe/Lisbon',
    target: NOTHING,
    asHome: true,
    ...options,
  })
}

const fixture = readFileSync(fileURLToPath(new URL('../fixtures/studio.tif.json', import.meta.url)), 'utf8')
const studio = importTana([{ name: 'studio', text: fixture, key: 'studio' }], { idOf, zone: 'Europe/Lisbon', target: NOTHING, asHome: true })

const isRow = (c: ImportedRow | ImportedPlace | string): c is ImportedRow => typeof c === 'object' && 'id' in c
const rowsOf = (children: ReadonlyArray<ImportedRow | ImportedPlace | string>): ImportedRow[] =>
  children.filter(isRow).flatMap((r) => [r, ...rowsOf(r.children), ...rowsOf(r.fields.flatMap((f) => f.values))])
const everyRow = rowsOf([...studio.rows, ...studio.library, ...[...studio.days.values()].flatMap((d) => d.children)])
const row = (tana: string): ImportedRow => present(everyRow.find((r) => r.id === id(tana)))
const shape = (children: ReadonlyArray<ImportedRow | ImportedPlace>): string[] => children.map((c) => (isRow(c) ? c.text : `→ ${c.label}`))
const note = (ws: ImportedWorkspace, kind: string): number => ws.notes.find((n) => n.kind === kind)?.count ?? 0

describe('a file it can’t read', () => {
  const read = (text: string) => () => importTana([{ name: 'a.json', text, key: 'a' }], { idOf, zone: 'UTC', target: NOTHING, asHome: true })

  it('is named with what to export instead', () => {
    expect(read('nope')).toThrow("a.json isn't a JSON file")
    expect(read(JSON.stringify({ version: 'TanaIntermediateFile V0.1', nodes: [] }))).toThrow(/V0\.1/u)
    expect(read(JSON.stringify({ formatVersion: 1, docs: [] }))).toThrow(/pick Tana Intermediate Format 2\.1/u)
  })
})

describe('the outline', () => {
  it('stands in the Notebook, the inbox and the other roots after it', () => {
    expect(shape(studio.rows).slice(-4)).toEqual(['Harbour meeting', 'Places', 'Inbox', 'Loose root'])
    expect(shape(row('inbox0000001').children)).toEqual(['Ask about ducks'])
  })

  it('writes a node once and every other place as a place, one under a parent', () => {
    expect(row('reg000000001').children.filter((c) => !isRow(c))).toEqual([{ place: id('ven000000001'), label: 'The long pond' }])
  })

  it('drops a second mention beside the node itself, however it is written', () => {
    const ws = run({ workspace: { children: [{ name: '[[a]]' }, { isRef: true, id: 'a' }, { id: 'a', name: 'A' }, { id: 'b', name: '\u200b' }] } })
    expect(shape(ws.rows)[0]).toBe('A')
  })

  it('links a node from inside itself, where a place would hold itself', () => {
    const last = row('reg000000001').children.at(-1)
    expect(last !== undefined && isRow(last) ? last.text : '').toMatch(new RegExp(`^\\[\\[id:${id('reg000000001')}\\]`, 'u'))
  })

  it('keeps notes, tasks and code', () => {
    expect(row('reg000000001').note).toBe('The second one.\nBigger <pond>.')
    expect([row('tsk000000001').task, row('tsk000000002').task, row('mat000000001').task]).toEqual(['todo', 'done', null])
    expect(row('cod000000001').code).toEqual({ source: 'if a < b:\n* not a heading\n    print("&")', language: 'python' })
    expect(row('cod000000002').code?.source).toBe('&amp; stays')
  })

  it('says a search was one, without the nodes it found', () => {
    expect(row('sea000000001')).toMatchObject({ note: 'A search in Tana. It listed 2 nodes.', children: [] })
  })

  it('reads a chat and a recording down', () => {
    expect(shape(studio.rows)).toEqual(expect.arrayContaining(['Ada: How to fold', 'Helper']))
    const recording = row('mtg000000001').children[0]
    expect(recording !== undefined && isRow(recording) ? shape(recording.children) : []).toEqual(['Ada: Shall we start?', 'Yes.'])
  })

  it('leaves no declared node out', () => {
    const ids: string[] = []
    JSON.stringify(JSON.parse(fixture), (key, value: { id?: string; isRef?: boolean; type?: string; name?: string } | null) => {
      if (
        typeof value === 'object' &&
        value?.id !== undefined &&
        value.isRef !== true &&
        (value.name ?? '') !== '' &&
        !['field', 'supertag', 'fieldDefinition', 'journalPart'].includes(value.type ?? '')
      )
        ids.push(value.id)
      return value
    })
    const kept = new Set([
      ...everyRow.map((r) => r.id),
      ...studio.tags.flatMap((t) => rowsOf(t.template).map((r) => r.id)),
      ...studio.fields.flatMap((f) => rowsOf(f.options).map((r) => r.id)),
    ])
    // Values that became text, a default, a row that was one mention, the containers and the headings that held only definitions or days.
    const elsewhere = ['valBudget001', 'valDue000001', 'defBudget001', 'valStat00001', 'men000000001', 'home00000001', 'schGroup0001', 'dly000000001']
    expect(ids.filter((i) => !kept.has(id(i)) && !elsewhere.includes(i))).toEqual([])
  })
})

describe('the journal', () => {
  const day = present(studio.days.get('2026-10-13'))

  it('puts a day’s rows, values and tags on the day, without Tana’s own day tag', () => {
    expect(day.tags).toEqual(['travel'])
    expect(day.fields).toEqual([{ fieldId: id('fldBudget001'), values: ['12'] }])
    expect(shape(day.children)).toHaveLength(2)
  })

  it('puts a week’s rows under a node on its first day', () => {
    const week = present(studio.days.get('2026-10-12')).children[0]
    expect(week).toMatchObject({ text: 'Week 42', children: [{ text: 'A slow week' }] })
  })

  it('holds every day a text links', () => {
    expect(studio.days.has('2026-10-15')).toBe(true)
  })
})

describe('tags and properties', () => {
  const field = (name: string) => present(studio.fields.find((f) => f.name === name))
  const values = (tana: string, name: string) => row(tana).fields.find((f) => f.fieldId === field(name).id)?.values

  it('makes one tag of a name, with its parents, fields, colour and icon', () => {
    expect(studio.tags.map((t) => t.name)).toEqual(['project', 'work_item', 'person', 'day', 'travel'])
    expect(studio.tags[0]).toMatchObject({ extends: ['work_item'], color: '#3a7bd5', icon: '🎯', note: 'Something with an end' })
  })

  it('gives each property its type and its way of taking values', () => {
    expect(studio.fields.map((f) => [f.name, f.type, f.mode, f.multi])).toEqual([
      ['Status', 'free', 'fixed', false],
      ['Status (person)', 'free', 'freeform', true],
      ['Budget', 'number', 'freeform', false],
      ['Due', 'date', 'freeform', false],
      ['Lead', 'free', 'nodes', true],
      ['Paid', 'boolean', 'freeform', false],
      ['Kit', 'free', 'freeform', true],
    ])
    expect(field('Lead').pickTag).toBe('person')
    expect(field('Budget').defaultValue).toBe('100')
  })

  it('writes each value in the property’s form', () => {
    expect(values('reg000000001', 'Status')).toEqual([{ place: id('optActive001'), label: 'Active' }])
    expect(values('reg000000001', 'Budget')).toEqual(['1200.5'])
    expect(values('reg000000001', 'Due')).toEqual(['<2026-10-20 Tue>'])
    expect(values('reg000000001', 'Paid')).toEqual(['true'])
    expect(values('reg000000001', 'Kit')).toMatchObject([{ text: 'Bring glue', children: [{ text: 'The waterproof one' }] }, 'Bring string'])
  })

  it('adds a value the options lack to them, and keeps words a number can’t be', () => {
    const ws = run({
      workspace: {
        children: [
          {
            id: 'a',
            name: 'A',
            children: [
              { type: 'field', field: { id: 'o' }, values: ['Late', 'Early'] },
              { type: 'field', field: { id: 'n' }, values: ['about 5'] },
            ],
          },
        ],
      },
      schema: {
        children: [
          { id: 'o', type: 'fieldDefinition', name: 'State', dataType: 'options', inlineNodes: { e: { id: 'e', name: 'Early' } } },
          { id: 'n', type: 'fieldDefinition', name: 'Size', dataType: 'number' },
        ],
      },
    })
    expect(shape(present(ws.fields[0]).options)).toEqual(['Early', 'Late'])
    expect(ws.fields[0]?.multi).toBe(true)
    expect(ws.rows).toMatchObject([{ fields: [{ values: [{ label: 'Late' }, { label: 'Early' }] }, { values: ['about 5'] }] }])
  })

  it('makes a tag and a property from what a reference says of one the export leaves out', () => {
    const ws = run({
      workspace: {
        children: [
          {
            name: 'A',
            tags: [{ id: 't', type: 'supertag', isRef: true, name: 'Client' }],
            children: [{ type: 'field', field: { id: 'f', type: 'fieldDefinition', isRef: true, name: 'Rate', dataType: 'number' }, values: ['7'] }],
          },
        ],
      },
    })
    expect(ws.tags.map((t) => t.name)).toEqual(['client'])
    expect(ws.fields).toMatchObject([{ name: 'Rate', type: 'number' }])
  })
})

describe('a tag’s Template', () => {
  it('knows its copies by their text, and declines the rows a node goes without', () => {
    expect(row('tplGoals0002').template).toEqual({ tag: 'project', source: id('tplGoals0001') })
    expect(row('reg000000001').declined.map((d) => d.label)).toEqual(['Write three', 'Risks', 'Log'])
    expect(present(studio.days.get('2026-10-13')).declined.map((d) => d.label)).toEqual(['Pack'])
  })
})

describe('an import into a workspace that has tags and properties', () => {
  const target: ImportTarget = {
    tags: new Map([
      ['project', { id: 'own-project', extends: [], fieldIds: ['own-budget'], template: [{ id: 'own-row', text: 'Goals', copy: 'plain', children: [] }] }],
    ]),
    fields: [
      { id: 'own-budget', name: 'Budget', type: 'number', mode: 'freeform', multi: false, options: [] },
      { id: 'own-status', name: 'Status', type: 'free', mode: 'fixed', multi: true, options: [{ id: 'own-active', text: 'Active' }] },
      { id: 'own-due', name: 'Due', type: 'free', mode: 'freeform', multi: true, options: [] },
    ],
  }
  const ws = importTana([{ name: 'studio', text: fixture, key: 'studio' }], { idOf, zone: 'Europe/Lisbon', target, asHome: false })

  it('joins those that fit and names the others apart', () => {
    expect(ws.tags.some((t) => t.name === 'project')).toBe(false)
    expect(ws.fields.map((f) => f.name)).toEqual(['Status (person)', 'Due (project)', 'Lead', 'Paid', 'Kit'])
    expect(ws.options).toMatchObject([{ fieldId: 'own-status', option: { text: 'Planned' } }])
  })

  it('gives its tag the fields it lacks', () => {
    expect(ws.bindings.map((b) => b.fieldId)).toEqual(['own-status', id('fldDue000001'), id('fldLead00001'), id('fldPaid00001')])
  })

  it('stands under one node of the Notebook', () => {
    expect(shape(ws.rows)).toEqual(['Paper boats'])
  })

  it('takes the workspace’s Template as the one to match', () => {
    const all = rowsOf(ws.rows)
    expect(all.find((r) => r.id === id('tplGoals0002'))?.template).toEqual({ tag: 'project', source: 'own-row' })
  })

  it('finds a tag an earlier import made under the name it has now', () => {
    const renamed: ImportTarget = { tags: new Map([['client', { id: id('t'), extends: [], fieldIds: [], template: [] }]]), fields: [] }
    const again = run(
      { workspace: { children: [{ name: 'A', tags: [{ id: 't' }] }] }, schema: { children: [{ id: 't', type: 'supertag', name: 'customer' }] } },
      { target: renamed },
    )
    expect(again.rows).toMatchObject([{ tags: ['client'] }])
    expect(again.tags).toEqual([])
  })
})

describe('what comes beside the export', () => {
  it('dates come from Tana’s full JSON', () => {
    const full = readTanaFull(
      'b.json',
      JSON.stringify({
        docs: [
          { id: 'a', props: { created: 1_700_000_000_000, name: 'A' } },
          { id: 'b', props: {} },
        ],
      }),
    )
    const ws = run(
      {
        workspace: {
          children: [
            { id: 'a', name: 'A' },
            { id: 'b', name: 'B' },
          ],
        },
      },
      { full },
    )
    expect(ws.rows).toMatchObject([{ created: 1_700_000_000_000 }, { created: null }])
  })

  it('a saved picture is a link to its file', () => {
    const source = { name: 'studio', text: fixture, key: 'studio' }
    expect(mediaAddresses([source])).toEqual(['https://example.com/pond.png'])
    const ws = importTana([source], {
      idOf,
      zone: 'Europe/Lisbon',
      target: NOTHING,
      asHome: true,
      media: new Map([['https://example.com/pond.png', 'assets/pond.png']]),
    })
    expect(rowsOf(ws.rows).find((r) => r.id === id('img000000001'))?.text).toBe('[[file:assets/pond.png][pond.png]]')
    expect(note(ws, 'media-linked')).toBe(0)
    expect(note(studio, 'media-linked')).toBe(1)
  })
})
