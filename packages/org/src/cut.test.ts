// A file's text cut by heading (EA15b, docs/plans/ea15-the-budgets.md, part 1):
// a subtree the last save wrote goes in whole, its blocks unread, and a
// dropped heading renders again around the subtrees under it.

import { CODE_KIND, dayBlockId, hostTimeZone, monthBlockId, yearBlockId } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { CutTrace, HeadingCut, restar } from './cut.js'
import { serializeFiles, serializeFolder, type FileRequest } from './serialize.js'
import { emptySerializeData, type SerializeData } from './serialize-types.js'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
} from './types.js'

const ZONE = hostTimeZone()
const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0).getTime()
const Y2026 = yearBlockId(2026)
const NOV = monthBlockId(2026, 11)
const NOV3 = dayBlockId(2026, 11, 3)
const NOV4 = dayBlockId(2026, 11, 4)

/** Every shape a file's headings take: notes and code with stars, clones, a value's heading, tags, definitions, a task. */
function workspace(): SerializeData {
  const data = emptySerializeData(ZONE)
  const created = at(2026, 9, 25, 14)
  const block = (id: string, content: string, when = created) => data.blocks.set(id, [content, when, when])
  const place = (parent: string, ...kids: string[]) => data.children.set(parent, kids)
  block(ROOT_BLOCK_ID, 'Root')
  block(HOME_BLOCK_ID, 'Home')
  block(LIBRARY_BLOCK_ID, 'Library')
  block(DAYS_BLOCK_ID, 'Calendar')
  block(TAGS_BLOCK_ID, 'Tags')
  block(PROPERTIES_BLOCK_ID, 'Properties')
  block(FAVORITES_BLOCK_ID, 'Favorites')
  place(ROOT_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID)

  block('h1', 'A row on Home')
  block('h2', 'Under it')
  block('h3', 'Under that')
  block('c1', '* starred code\nplain code')
  data.blockKinds.set('c1', CODE_KIND)
  block('hv', 'Holds a value with rows')
  block('val', 'A value')
  block('vc', 'A row of the value')
  block('h4', 'Done task')
  data.taskStates.set('h4', 'done')
  data.closedAt.set('h4', at(2026, 10, 2))
  place(HOME_BLOCK_ID, 'h1', 'c1', 'hv', 'h4')
  place('h1', 'h2')
  place('h2', 'h3')
  data.notes.set('h1', '* not a heading\n** nor this\nsecond line')
  data.notes.set('h3', '*bold* starts a line')
  data.propertyValues.set('hv', [
    { property: null, name: 'role', values: [['[[id:val][A value]]', 'val']] },
    // A definition's heading, a value living elsewhere (a line keyed by its
    // link, as a scan keys it) and a text.
    { property: 'df000000-0000-4000-a000-000000000001', name: 'Met with', values: [['[[id:p1][Mike]]', 'p1'], ['by phone', null]] },
  ])
  data.valueHeadings.set('hv', ['val'])
  place('val', 'vc')

  block('p1', 'Mike', at(2026, 3, 2))
  block('p2', 'Kickoff [draft]', at(2026, 10, 1))
  block('p3', 'Notes', at(2026, 10, 20))
  block('p3a', 'a row of Notes', at(2026, 10, 20))
  place(LIBRARY_BLOCK_ID, 'p1', 'p2', 'p3')
  place('p3', 'p3a')
  data.tags.set('p1', ['pessoa'])

  block(Y2026, '2026')
  block('m', '2026-10 October')
  block('d', '2026-10-28 Wednesday')
  block('d1', 'met [[id:p1][Mike]]')
  place(DAYS_BLOCK_ID, Y2026)
  place(Y2026, 'm', NOV)
  place('m', 'd')
  place('d', 'd1', 'p2')
  data.clonedCanonical.set('p2', LIBRARY_BLOCK_ID)
  data.linkedIds.add('p1')
  // A month and its days with their date ids, which write no times
  // (docs/plans/leaner-files.md): the 3rd with a row, the 4th with a note,
  // and a 5th with a random id.
  block(NOV, '2026-11 November', at(2026, 11, 1, 0))
  block(NOV3, '2026-11-03 Tuesday', at(2026, 11, 3, 0))
  block(NOV4, '2026-11-04 Wednesday', at(2026, 11, 4, 0))
  block('n5', '2026-11-05 Thursday', at(2026, 11, 5, 0))
  block('n3r', 'a row on the 3rd', at(2026, 11, 3))
  block('n3s', 'under it', at(2026, 11, 3))
  block('n5r', 'a row on the 5th', at(2026, 11, 5))
  place(NOV, NOV3, NOV4, 'n5')
  place(NOV3, 'n3r')
  place('n3r', 'n3s')
  place('n5', 'n5r')
  data.notes.set(NOV4, 'a line on the 4th')

  block('t', 'pessoa')
  block('tf', 'Fields')
  place(TAGS_BLOCK_ID, 't')
  place('t', 'tf')
  data.tagColors.set('t', 'blue')

  data.propDefs.push({ id: 'f', name: 'Role', type: 'free', multi: false, valuesMode: 'freeform', suggestSaved: true, createdAt: created, updatedAt: created })
  block('f', 'Role')
  block('fo', 'Options')
  place(PROPERTIES_BLOCK_ID, 'f')
  place('f', 'fo')

  place(FAVORITES_BLOCK_ID, 'p1')
  data.clonedCanonical.set('p1', LIBRARY_BLOCK_ID)
  return data
}

/** Each file a full render writes, with its request and the node its level-1 headings sit under. */
const FILES: ReadonlyArray<{ request: FileRequest; node: string }> = [
  { request: { path: 'home.org', kind: 'anchor', nodeId: HOME_BLOCK_ID }, node: HOME_BLOCK_ID },
  { request: { path: 'tags.org', kind: 'anchor', nodeId: TAGS_BLOCK_ID }, node: TAGS_BLOCK_ID },
  { request: { path: 'properties.org', kind: 'anchor', nodeId: PROPERTIES_BLOCK_ID }, node: PROPERTIES_BLOCK_ID },
  { request: { path: 'favorites.org', kind: 'anchor', nodeId: FAVORITES_BLOCK_ID }, node: FAVORITES_BLOCK_ID },
  { request: { path: 'library/2026-10.org', kind: 'library', pages: ['p2', 'p3'] }, node: LIBRARY_BLOCK_ID },
  { request: { path: 'calendar/2026-10.org', kind: 'month', nodeId: 'm', yearId: Y2026 }, node: 'm' },
  { request: { path: 'calendar/2026-11.org', kind: 'month', nodeId: NOV, yearId: Y2026 }, node: NOV },
]

/** `data` with only the rows of `ids` and the lists of `lists`: what a save by heading reads. */
function only(data: SerializeData, ids: readonly string[], lists: readonly string[]): SerializeData {
  const out = emptySerializeData(data.zone)
  for (const id of ids) {
    const row = data.blocks.get(id)
    if (row !== undefined) out.blocks.set(id, row)
    for (const key of ['tags', 'propertyValues', 'notes', 'blockKinds', 'taskStates', 'closedAt', 'valueHeadings', 'clonedCanonical'] as const) {
      const value = (data[key] as Map<string, unknown>).get(id)
      if (value !== undefined) (out[key] as Map<string, unknown>).set(id, value)
    }
    if (data.linkedIds.has(id)) out.linkedIds.add(id)
  }
  for (const id of lists) {
    const kids = data.children.get(id)
    if (kids !== undefined) out.children.set(id, kids)
  }
  out.propDefs = data.propDefs
  out.preamble = data.preamble
  return out
}

/** A cut's headings, each where it starts, its end, level, parent, block and whether it writes it in full. */
function shape(cut: HeadingCut): unknown {
  const c = cut as unknown as Record<'starts' | 'ends' | 'levels' | 'ups' | 'ids' | 'full', unknown[]>
  return { starts: c.starts, ends: c.ends, levels: c.levels, ups: c.ups, ids: c.ids, full: c.full }
}

/**
 * `request`'s file rendered from `data`, taking `cut`'s subtrees; and the
 * cut of its text made from what the render wrote, held to a scan of it.
 */
function render(data: SerializeData, request: FileRequest, cut?: HeadingCut): string | null {
  const trace = new CutTrace()
  const text = serializeFiles(data, [request], cut === undefined ? undefined : new Map([[request.path, cut]]), new Map([[request.path, trace]])).get(request.path) ?? null
  if (text !== null) {
    const node = request.kind === 'library' ? LIBRARY_BLOCK_ID : null
    expect(trace.headings(text, cut ?? null), `${request.path}: the trace adds up to the text`).not.toBeNull()
    expect(shape(HeadingCut.after(text, node, cut ?? null, trace)), `${request.path}: cut from the trace`).toEqual(shape(new HeadingCut(text, node)))
  }
  return text
}

describe('a file cut by heading', () => {
  it('renders back to its text from the node it is named for alone', () => {
    const data = workspace()
    const files = serializeFolder(data)
    // Rendered whole, with no text to take from: every heading the trace's.
    for (const { request } of FILES) expect(render(data, request)).toBe(files.get(request.path))
    for (const { request, node } of FILES) {
      const text = files.get(request.path)!
      const cut = new HeadingCut(text, node)
      const lists = request.kind === 'library' ? [] : [request.nodeId]
      if (request.kind === 'anchor' && request.nodeId === HOME_BLOCK_ID) lists.push(ROOT_BLOCK_ID)
      expect(render(only(data, request.kind === 'library' ? [] : [request.nodeId], lists), request, cut), request.path).toBe(text)
    }
  })

  it('reads stars in a note, in code and in a word as no heading', () => {
    const text = serializeFolder(workspace()).get('home.org')!
    expect(text).toContain(',* not a heading\n,** nor this\n')
    expect(text).toContain(',* starred code\n')
    expect(text).toContain('\n*bold* starts a line\n')
    // h1, h2, h3, c1, hv, hv's Properties node, its two properties and
    // three values, vc, h4.
    expect(new HeadingCut(text, HOME_BLOCK_ID).headings).toBe(13)
  })

  it('renders a dropped heading again, taking what lies under it whole', () => {
    const data = workspace()
    const text = serializeFolder(data).get('home.org')!
    const cut = new HeadingCut(text, HOME_BLOCK_ID)
    data.blocks.set('h2', ['Under it, edited', at(2026, 9, 25, 14), at(2026, 10, 3)])
    cut.drop('h2')
    const after = serializeFolder(data).get('home.org')!
    const request = FILES[0]!.request
    // The headings above h2 render again; h3 and every other row are the text's.
    expect(render(only(data, [HOME_BLOCK_ID, 'h1', 'h2'], [ROOT_BLOCK_ID, HOME_BLOCK_ID, 'h1', 'h2']), request, cut)).toBe(after)
    expect(cut.holds('h3', 'h2')).toBe(true)
    expect(cut.holds('h1', HOME_BLOCK_ID)).toBe(false)
    expect(cut.holds('c1', HOME_BLOCK_ID)).toBe(true)
  })

  it('moves a subtree written at another depth', () => {
    const data = workspace()
    const text = serializeFolder(data).get('home.org')!
    const cut = new HeadingCut(text, HOME_BLOCK_ID)
    // h2, with h3 under it, out of h1 and onto Home: h3 goes from level 3 to 2.
    data.children.set('h1', [])
    data.children.set(HOME_BLOCK_ID, ['h1', 'h2', 'c1', 'hv', 'h4'])
    cut.drop('h1')
    cut.drop('h2')
    const after = serializeFolder(data).get('home.org')!
    expect(after).toContain('\n** Under that\n')
    const request = FILES[0]!.request
    expect(render(only(data, [HOME_BLOCK_ID, 'h1', 'h2'], [ROOT_BLOCK_ID, HOME_BLOCK_ID, 'h1', 'h2']), request, cut)).toBe(after)
    // And back down two levels, under h4.
    const cut2 = new HeadingCut(after, HOME_BLOCK_ID)
    data.children.set(HOME_BLOCK_ID, ['h1', 'c1', 'hv', 'h4'])
    data.children.set('h4', ['h2'])
    cut2.drop('h2')
    cut2.drop(HOME_BLOCK_ID)
    cut2.drop('h4')
    const again = serializeFolder(data).get('home.org')!
    expect(again).toContain('\n*** Under that\n')
    expect(render(only(data, [HOME_BLOCK_ID, 'h4', 'h2'], [ROOT_BLOCK_ID, HOME_BLOCK_ID, 'h4', 'h2']), request, cut2)).toBe(again)
  })

  it("keys a placement line by its link, and a value's rows by the value", () => {
    const data = workspace()
    const files = serializeFolder(data)
    const month = new HeadingCut(files.get('calendar/2026-10.org')!, 'm')
    expect(month.holds('p2', 'd')).toBe(true)
    expect(month.carries('p2')).toBe(false)
    expect(month.carries('d1')).toBe(true)
    const home = new HeadingCut(files.get('home.org')!, HOME_BLOCK_ID)
    // A value's heading sits under its property's, which keys no block
    // (docs/plans/fields-as-rows.md): it renders with its holder, every time,
    // and the rows under it stand.
    expect(home.holds('val', 'hv')).toBe(false)
    expect(home.carries('val')).toBe(true)
    expect(home.holds('vc', 'val')).toBe(true)
    // A value's line keys nothing: keyed, a write to the node it names would
    // drop every holder's line, and every holder with it.
    expect(home.has('p1')).toBe(false)
    const favorites = new HeadingCut(files.get('favorites.org')!, FAVORITES_BLOCK_ID)
    expect(favorites.holds('p1', FAVORITES_BLOCK_ID)).toBe(true)
    // The node whose drawer the top holds is carried too, as its `:ID:` line says.
    expect(home.carries(HOME_BLOCK_ID)).toBe(true)
    expect(favorites.carries('p1')).toBe(false)
  })

  it('takes neither of two headings with one key', () => {
    const text = ['* [[id:x][X]]', '* [[id:x][X]]', '* Y', ':PROPERTIES:', ':ID: y', ':END:', ''].join('\n')
    const cut = new HeadingCut(text, 'n')
    expect(cut.holds('x', 'n')).toBe(false)
    expect(cut.get('y', 'n', 2)).toBe('** Y\n:PROPERTIES:\n:ID: y\n:END:\n')
  })

  it('counts a month whose days are all held as written', () => {
    const data = workspace()
    const text = serializeFolder(data).get('calendar/2026-10.org')!
    const request = FILES.find(f => f.request.path === 'calendar/2026-10.org')!.request
    // Its day's row unread: a model with no fact of it would call it empty.
    expect(render(only(data, ['m'], ['m']), request)).toBeNull()
    expect(render(only(data, ['m'], ['m']), request, new HeadingCut(text, 'm'))).toBe(text)
  })

  it('takes the planning line before the drawer', () => {
    const text = serializeFolder(workspace()).get('home.org')!
    expect(text).toContain('* DONE Done task\nCLOSED: ')
    expect(new HeadingCut(text, HOME_BLOCK_ID).holds('h4', HOME_BLOCK_ID)).toBe(true)
  })
})

describe('a month and its days (docs/plans/leaner-files.md)', () => {
  it('keys a month and its days written bare by their dates', () => {
    const row = '019a49c1-1a40-7000-8000-000000000001'
    const text = `#+title: 2026-11 November\n* 2026-11-03 Tuesday\n** A row\n:PROPERTIES:\n:ID: ${row}\n:END:\n* 2026-11-04 Wednesday\n`
    const cut = new HeadingCut(text, null)
    expect(cut.carries(monthBlockId(2026, 11))).toBe(true)
    expect(cut.holds(dayBlockId(2026, 11, 3), monthBlockId(2026, 11))).toBe(true)
    expect(cut.holds(dayBlockId(2026, 11, 4), monthBlockId(2026, 11))).toBe(true)
    expect(cut.get(row, dayBlockId(2026, 11, 3), 2)).toBe(`** A row\n:PROPERTIES:\n:ID: ${row}\n:END:\n`)
  })

  it("renders a row under a day again, taking the month's other days whole", () => {
    const data = workspace()
    const request = FILES.find(f => f.request.path === 'calendar/2026-11.org')!.request
    const text = serializeFolder(data).get(request.path)!
    expect(text).toContain(`#+title: 2026-11 November\n* 2026-11-03 Tuesday\n:PROPERTIES:\n:ID: ${NOV3}\n:END:\n** a row on the 3rd\n`)
    const cut = new HeadingCut(text, NOV)
    data.blocks.set('n3r', ['a row on the 3rd, edited', at(2026, 11, 3), at(2026, 11, 6)])
    cut.drop('n3r')
    const after = serializeFolder(data).get(request.path)!
    // The month, the 3rd and its row render again; the 4th, the 5th and the row under the edited one are the text's.
    expect(render(only(data, [NOV, NOV3, 'n3r'], [NOV, NOV3, 'n3r']), request, cut)).toBe(after)
    expect(cut.holds(NOV4, NOV)).toBe(true)
    expect(cut.holds('n3s', 'n3r')).toBe(true)
  })

  it('keys no heading with no drawer whose text reads as no date', () => {
    const cut = new HeadingCut('* Notes on 2026-11-03\n** Under it\n', 'n')
    expect(cut.topLevel()).toBeNull()
  })
})

describe('a month spliced from pages rendered again (E107, docs/plans/e107-catch-up-memory.md)', () => {
  const MONTH = 'library/2026-03.org'
  const made = at(2026, 3, 2)

  /** A seeded random number in [0, 1). */
  function seeded(seed: number): () => number {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /**
   * A month of 200 pages, each with 0 to 4 rows nested up to three deep;
   * about one page in five holds a value written in full (with a row of its
   * own) and a value naming another page, which is its line.
   */
  function month(random: () => number): { data: SerializeData; pages: string[]; rowsOf: Map<string, string[]> } {
    const data = emptySerializeData(ZONE)
    data.blocks.set(LIBRARY_BLOCK_ID, ['Library', made, made])
    const pages: string[] = []
    const rowsOf = new Map<string, string[]>()
    for (let n = 0; n < 200; n++) {
      const page = `page-${n}`
      pages.push(page)
      data.blocks.set(page, [`Page ${n}`, made, made])
      const rows: string[] = []
      const depth = new Map([[page, 0]])
      const count = Math.floor(random() * 5)
      for (let r = 0; r < count; r++) {
        const under = [page, ...rows].filter(id => depth.get(id)! < 3)
        const parent = under[Math.floor(random() * under.length)]!
        const row = `${page}-row-${r}`
        data.blocks.set(row, [`Row ${n}.${r}`, made, made])
        data.children.set(parent, [...(data.children.get(parent) ?? []), row])
        depth.set(row, depth.get(parent)! + 1)
        rows.push(row)
      }
      if (random() < 0.2) {
        const value = `${page}-value`
        data.blocks.set(value, [`Value ${n}`, made, made])
        data.blocks.set(`${value}-row`, [`A row of value ${n}`, made, made])
        data.children.set(value, [`${value}-row`])
        const other = `page-${(n + 7) % 200}`
        data.propertyValues.set(page, [{ property: null, name: 'stage', values: [[`[[id:${value}][Value ${n}]]`, value], [`[[id:${other}][Page ${(n + 7) % 200}]]`, other]] }])
        data.valueHeadings.set(page, [value])
        rows.push(value, `${value}-row`)
      }
      rowsOf.set(page, rows)
    }
    data.children.set(LIBRARY_BLOCK_ID, pages)
    return { data, pages, rowsOf }
  }

  const renderPages = (data: SerializeData, pages: readonly string[]): string =>
    serializeFiles(data, [{ path: MONTH, kind: 'library', pages }]).get(MONTH)!

  /** A cut's private lists, read for the comparison alone. */
  const lists = (cut: HeadingCut) => cut as unknown as { ups: number[]; levels: number[]; byBlock: Map<string, number | number[]> }

  function check(seed: number, keepShape: boolean): { spliced: HeadingCut; base: HeadingCut } {
    const random = seeded(seed)
    const { data, pages, rowsOf } = month(random)
    const text = renderPages(data, pages)
    const base = new HeadingCut(text, LIBRARY_BLOCK_ID)
    const chosen = pages.filter(() => random() < 0.15)
    if (chosen.length === 0) chosen.push(pages[Math.floor(random() * pages.length)]!)
    const later = new Date(2026, 3, 9).getTime()
    for (const page of chosen) {
      const rows = rowsOf.get(page)!
      if (keepShape || random() < 0.5) {
        // A label changed: the same headings.
        const id = [page, ...rows][Math.floor(random() * (rows.length + 1))]!
        const [content] = data.blocks.get(id)!
        data.blocks.set(id, [`${content}, reviewed`, made, later])
      } else if (rows.length > 0 && random() < 0.5) {
        // A row removed, with what lies under it.
        const row = rows[Math.floor(random() * rows.length)]!
        for (const [parent, kids] of data.children) if (kids.includes(row)) data.children.set(parent, kids.filter(k => k !== row))
        if (row.endsWith('-value')) {
          // The value written in full: the page's Properties outline goes with it.
          data.propertyValues.delete(page)
          data.valueHeadings.delete(page)
        }
      } else {
        // A row added under the page.
        const row = `${page}-added`
        data.blocks.set(row, ['A row added', later, later])
        data.children.set(page, [...(data.children.get(page) ?? []), row])
      }
    }
    // Each page rendered again alone, cut alone, and the month joined from them and the base's other pages.
    const ordered = chosen.map(page => ({ page, at: base.topIndex(page) })).sort((a, b) => a.at - b.at)
    const parts: string[] = []
    let from = 0
    const spliceIn: Array<{ at: number; cut: HeadingCut }> = []
    for (const { page, at: top } of ordered) {
      expect(top, page).not.toBe(-1)
      const [start, end] = base.range(top)
      const pageText = renderPages(data, [page])
      parts.push(text.slice(from, start), pageText)
      from = end
      spliceIn.push({ at: top, cut: new HeadingCut(pageText, LIBRARY_BLOCK_ID) })
    }
    parts.push(text.slice(from))
    const joined = parts.join('')
    expect(joined, `seed ${seed}: the pages joined are the month rendered whole`).toBe(renderPages(data, pages))

    const spliced = HeadingCut.spliced(base, joined, spliceIn)
    const scanned = new HeadingCut(joined, LIBRARY_BLOCK_ID)
    const say = `seed ${seed}`
    expect(spliced.headings, say).toBe(scanned.headings)
    expect(spliced.topLevel(), say).toEqual(scanned.topLevel())
    const ids = new Set([...data.blocks.keys(), ...scanned.blocks(), ...spliced.blocks()])
    // The month held with its pages beside it, unjoined (E107, #1304): the base's headings outside the pages, and the pages' own.
    const replaced = new Set(spliceIn.map(page => page.at))
    for (const id of ids) {
      expect(spliced.has(id), `${say}: has ${id}`).toBe(scanned.has(id))
      expect(spliced.carries(id), `${say}: carries ${id}`).toBe(scanned.carries(id))
      const beside = base.carriesBeside(id, top => replaced.has(top)) || spliceIn.some(page => page.cut.carries(id))
      expect(beside, `${say}: carries ${id}, the pages beside the base`).toBe(scanned.carries(id))
      expect(spliced.topsOf(id), `${say}: topsOf ${id}`).toEqual(scanned.topsOf(id))
    }
    const { ups, levels } = lists(scanned)
    for (let i = 0; i < scanned.headings; i++) {
      const id = scanned.idAt(i)
      expect(spliced.idAt(i), `${say}: heading ${i}`).toBe(id)
      if (ups[i] === -1) expect(spliced.range(i), `${say}: range ${i}`).toEqual(scanned.range(i))
      if (id === null) continue
      const parent = ups[i] === -1 ? LIBRARY_BLOCK_ID : scanned.idAt(ups[i]!)
      if (parent === null) continue
      expect(spliced.holds(id, parent), `${say}: holds ${id}`).toBe(scanned.holds(id, parent))
      expect(spliced.get(id, parent, levels[i]!), `${say}: get ${id}`).toBe(scanned.get(id, parent, levels[i]!))
    }
    return { spliced, base }
  }

  it('a text spliced from pages rendered again is cut as a scan cuts it', () => {
    for (let seed = 1; seed <= 50; seed++) check(seed, false)
    // Every page keeps its shape: the block index is the base's, unbuilt.
    const { spliced, base } = check(51, true)
    expect(Object.is(lists(spliced).byBlock, lists(base).byBlock)).toBe(true)
  })
})

describe('restar', () => {
  it("moves every heading's stars, and no other line's", () => {
    const text = '** A\nnote\n*bold* word\n,* escaped\n*** B\n'
    expect(restar(text, 1)).toBe('*** A\nnote\n*bold* word\n,* escaped\n**** B\n')
    expect(restar(text, -1)).toBe('* A\nnote\n*bold* word\n,* escaped\n** B\n')
    expect(restar(text, 0)).toBe(text)
  })
})
