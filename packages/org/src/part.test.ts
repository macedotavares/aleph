import { dayBlockId, monthBlockId } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from './parse.js'
import { readInPart } from './part.js'

const row = (stars: number, id: string, text: string, more = '') => `${'*'.repeat(stars)} ${text}\n:PROPERTIES:\n:ID: ${id}\n:END:\n${more}`
const page = (id: string, rows: number) => row(1, id, `Page ${id}`) + Array.from({ length: rows }, (_, i) => row(2, `${id}-${i}`, `row ${i} of ${id}`) + row(3, `${id}-${i}-a`, 'under it')).join('')
const file = (pages: number, rows: number) => Array.from({ length: pages }, (_, i) => page(`p${i}`, rows)).join('')

/** Each heading a part keeps reads as the whole text's heading of that id does. */
function held(whole: string, part: string): void {
  const all = new Map(parse(whole, 'UTC').filter(b => b.id !== null).map(b => [b.id, b]))
  for (const b of parse(part, 'UTC')) if (b.id !== null) expect(b).toEqual(all.get(b.id))
}

describe('a changed file read in part (EA15b part 4)', () => {
  // docs/plans/fields-as-rows.md, Part 1: a node's Properties outline is its
  // own lines, so a value edited in place is read with its other values.
  it('keeps a node’s Properties outline whole with the node, when one value changes', () => {
    const outline = (rating: string) =>
      page('p0', 3).replace(
        /^(\* Page p0\n:PROPERTIES:\n:ID: p0\n:END:\n)/u,
        `$1** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n*** rating\n**** ${rating}\n*** mood\n**** calm\n**** tense\n`,
      ) + page('p1', 3)
    const before = outline('3')
    const after = outline('4')
    expect(after).not.toBe(before)
    const part = readInPart(before, after)
    const page0 = (text: string) => parse(text, 'UTC').find(b => b.id === 'p0')!
    expect(page0(part.after).properties).toEqual(page0(after).properties)
    expect(page0(part.before).properties).toEqual(page0(before).properties)
    expect(page0(part.after).properties).toEqual([['rating', '4'], ['mood', 'calm'], ['mood', 'tense']])
    // The node's rows, alike, are left out: its outline is its own lines.
    expect(part.after).not.toContain('row 1 of p0')
    expect(part.kept.after).toBeLessThan(part.headings.after)
  })

  // A heading typed outside Aleph between a node's own lines and its
  // Properties outline, deeper than the outline's properties, and kept whole:
  // emitted after the outline, it read as a value of its last property
  // (seen on the corpus's files once the corpus grew, 2026-11-25).
  it('keeps a child kept whole before the Properties outline written after it', () => {
    const text = (child: string) =>
      row(1, 'p0', 'Page p0') +
      `${child}** A row\n:PROPERTIES:\n:ID: p0-r\n:END:\n` +
      `** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n*** mood\n**** calm\n` +
      page('p1', 2)
    const before = text('')
    const after = text('**** typed outside\n')
    const part = readInPart(before, after)
    const page0 = (t: string) => parse(t, 'UTC').find(b => b.id === 'p0')!
    expect(page0(part.after).properties).toEqual(page0(after).properties)
    expect(page0(part.after).properties).toEqual([['mood', 'calm']])
  })

  it('keeps nothing of two texts that are alike', () => {
    const text = file(20, 5)
    const part = readInPart(text, text)
    expect(part.before).toBe('')
    expect(part.after).toBe('')
    expect(part.kept).toEqual({ before: 0, after: 0 })
  })

  it('keeps the way down to one word changed, and nothing beside it', () => {
    const before = file(200, 10)
    const after = before.replace('row 3 of p77', 'row 3 of p77 edited')
    const part = readInPart(before, after)
    expect(part.kept).toEqual({ before: 2, after: 2 })
    expect(part.after).toContain('row 3 of p77 edited')
    expect(part.ajar).toEqual(['p77', 'p77-3'])
    expect(part.topAjar).toBe(true)
    held(before, part.before)
    held(after, part.after)
  })

  it('keeps every row of a page that gained one, each by its own lines', () => {
    const before = file(50, 10)
    const after = before.replace(row(2, 'p9-4', 'row 4 of p9'), `** typed outside\n${row(2, 'p9-4', 'row 4 of p9')}`)
    const part = readInPart(before, after)
    // The page, and its ten rows; the new row beside them in the text found.
    expect(part.kept).toEqual({ before: 11, after: 12 })
    expect(part.after).toContain('** typed outside\n')
    expect(part.after).not.toContain('under it')
    held(before, part.before)
    held(after, part.after)
  })

  it('keeps a row moved to another page whole, on both sides', () => {
    const before = file(30, 4)
    const moved = row(2, 'p3-1', 'row 1 of p3') + row(3, 'p3-1-a', 'under it')
    const after = before.replace(moved, '').replace(row(1, 'p20', 'Page p20'), row(1, 'p20', 'Page p20') + moved)
    const part = readInPart(before, after)
    expect(part.before).toContain(moved)
    expect(part.after).toContain(moved)
    // Two pages, their rows, and the row moved with what is under it.
    expect(part.kept.before).toBe(2 + 8 + 1)
    held(before, part.before)
    held(after, part.after)
  })

  it('keeps whole a heading it can’t key, and one written twice', () => {
    const before = file(5, 2)
    const twice = before + page('p2', 2)
    const part = readInPart(before, twice)
    expect(part.topAjar).toBe(false)
    expect(parse(part.after, 'UTC').filter(b => b.id === 'p2')).toHaveLength(2)
    const bare = before.replace(':PROPERTIES:\n:ID: p1\n:END:\n', '')
    const other = readInPart(before, bare)
    expect(other.after).toContain('* Page p1\n** row 0 of p1')
  })

  it('names the node its top holds', () => {
    const top = ':PROPERTIES:\n:ID: month\n:END:\n#+title: 2026-10 October\n'
    const before = top + file(4, 2)
    const part = readInPart(before, before.replace('row 1 of p2', 'row one of p2'))
    expect(part.top).toBe('month')
    expect(part.before.startsWith(top)).toBe(true)
  })

  it('keys a month and its days written bare by their dates (docs/plans/leaner-files.md)', () => {
    const month = (title: string) =>
      `#+title: 2026-11 November\n* 2026-11-03 Tuesday\n${row(2, 'r3', title)}* 2026-11-04 Wednesday\n${row(2, 'r4', 'a row on the 4th')}`
    const before = month('a row on the 3rd')
    const after = month('a row on the 3rd, edited')
    const part = readInPart(before, after)
    expect(part.top).toBe(monthBlockId(2026, 11))
    expect(part.after).toContain('* 2026-11-03 Tuesday\n')
    expect(part.after).toContain('a row on the 3rd, edited')
    expect(part.after).not.toContain('2026-11-04')
    expect(part.after).not.toContain('a row on the 4th')
    expect(part.ajar).toEqual([dayBlockId(2026, 11, 3)])
  })

  // The corpus the reload's tests load (`packages/desktop/electron/main/org-sync/corpus/`):
  // every shape a file's headings take. Each file takes 40 edits of one
  // line, each read against the file as written, and against the text the
  // edits before it left, which holds what no save of Aleph's writes.
  it('keeps headings that read as the whole text’s, over the corpus’s files with 40 one-line edits each', () => {
    const corpus = resolve(import.meta.dirname, '../../desktop/electron/main/org-sync/corpus/workspace')
    const files = (readdirSync(corpus, { recursive: true }) as string[]).filter(path => path.endsWith('.org')).sort()
    expect(files.length).toBeGreaterThanOrEqual(8)
    /**
     * Each heading `part` keeps, against the headings of its id in `whole`;
     * one with no id against those `whole` holds with none, so a heading
     * that lost its drawer on the way reads as no heading of the text.
     */
    const heldAmong = (label: string, whole: string, part: string): void => {
      const all = new Map<string | null, unknown[]>()
      for (const b of parse(whole, 'UTC')) {
        const list = all.get(b.id)
        if (list === undefined) all.set(b.id, [b])
        else list.push(b)
      }
      for (const b of parse(part, 'UTC')) expect(all.get(b.id) ?? [], `${label}: ${b.id ?? b.content}`).toContainEqual(b)
    }
    const count = { kept: 0, headings: 0 }
    const read = (label: string, before: string, after: string): void => {
      const part = readInPart(before, after)
      heldAmong(`${label}, as written`, before, part.before)
      heldAmong(`${label}, as found`, after, part.after)
      expect(part.kept.before, label).toBeLessThanOrEqual(part.headings.before)
      expect(part.kept.after, label).toBeLessThanOrEqual(part.headings.after)
      count.kept += part.kept.after
      count.headings += part.headings.after
    }
    files.forEach((path, n) => {
      const random = seeded(0x15b4 + n)
      const pick = (size: number) => Math.floor(random() * size)
      /** `text` with one line of it changed, and what the change was. */
      const edit = (text: string, step: number): { text: string; what: string } => {
        const lines = text.split('\n')
        // The last entry is what follows the text's last newline.
        const at = pick(Math.max(1, lines.length - 1))
        const kind = ['changed', 'removed', 'written twice', 'a heading typed', 'moved down'][pick(5)]!
        if (kind === 'changed') lines[at] = `${lines[at]} edited`
        else if (kind === 'removed') lines.splice(at, 1)
        else if (kind === 'written twice') lines.splice(at, 0, lines[at]!)
        else if (kind === 'a heading typed') lines.splice(at, 0, `${'*'.repeat(1 + pick(4))} typed outside ${step}`)
        else if (at + 2 < lines.length) lines.splice(at, 2, lines[at + 1]!, lines[at]!)
        return { text: lines.join('\n'), what: `line ${at + 1} ${kind}` }
      }
      const written = readFileSync(join(corpus, path), 'utf8')
      let before = written
      for (let step = 0; step < 40; step++) {
        const once = edit(written, step)
        read(`${path} as written, edit ${step}, ${once.what}`, written, once.text)
        const after = edit(before, step)
        read(`${path} after ${step} edits, ${after.what}`, before, after.text)
        before = after.text
      }
    })
    // The parts keep headings, and leave headings out.
    expect(count.kept).toBeGreaterThan(0)
    expect(count.kept).toBeLessThan(count.headings)
  })
})

/** A seeded generator (mulberry32): the same edits at every run. */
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
