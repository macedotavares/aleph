// One block as it goes public (docs/plans/n4-publish.md, 4.4 and step 6), on
// Ana's reading list: a code block's text whole, the row's five further parts
// when set and none when empty, the tags as their chips show them, and what
// became text named for the dialog.

import { describe, expect, it } from 'vitest'
import { publishedBlock } from '@aleph/identity'
import { monthBlockId, yearBlockId } from '@aleph/shared'
import { BEA, BOOKS, CARD, DAY, EARLIER, ILSE, LIST, NOTES, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import type { Ctx } from '../services/context.js'
import { setTagColor, tagColorsByName } from '../services/tag-colors.js'
import { rowInput, type RowKnown } from './row-input.js'

const ANA = 'a1'.repeat(32)
/** The reading list's own blocks and the node the instance holds are public; nothing else is. */
const inList = new Set<string>([LIST, ...BOOKS, ...NOTES, EARLIER])
const known: RowKnown = { author: ANA, isPublic: (id) => inList.has(id), children: [], colors: new Map(), publishedAt: Date.UTC(2026, 11, 25, 9) }

const bodyOf = (ctx: Ctx, id: string) => publishedBlock(rowInput(ctx, id, known).input)
const contentOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

describe('one block’s input', () => {
  it('keeps a code block’s text whole, a link inside it included', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      const code = NOTES[2] ?? ''
      expect(contentOf(ctx, code)).toContain(`[[id:${CARD}][Library card]]`)
      const { input, labels } = rowInput(ctx, code, known)
      expect(input.content).toBe(contentOf(ctx, code))
      expect(labels).toEqual([])
    })
  })

  it('carries each of the five parts when set, the tags by the names their chips show', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      const book = bodyOf(ctx, BOOKS[0] ?? '')
      expect(book.note).toBe('Bea lent me this')
      expect(book.task).toBe('done')
      expect(book.tags).toEqual(['book', 'science fiction'])
      expect(book.icon).toBe('🌒')
      expect(bodyOf(ctx, NOTES[2] ?? '').code_header).toBe('python :results output')
      expect(bodyOf(ctx, BOOKS[1] ?? '').task).toBe('todo')
    })
  })

  it('leaves each of the five parts out when empty', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      const note = bodyOf(ctx, NOTES[8] ?? '')
      for (const part of ['note', 'task', 'tags', 'icon', 'code_header']) expect(note, part).not.toHaveProperty(part)
    })
  })

  it('carries the colour of each tag that has one, under the name its chip shows', async () => {
    await withWorkspace(READING_LIST, (ctx, db) => {
      const colored = (colors: RowKnown['colors'], id = BOOKS[0] ?? '') => publishedBlock(rowInput(ctx, id, { ...known, colors }).input).tag_colors
      const all = new Map([
        ['book', 'green'],
        ['science_fiction', '#3a7bd5'],
      ])
      expect(colored(all)).toEqual([
        { name: 'book', color: 'green' },
        { name: 'science fiction', color: '#3a7bd5' },
      ])
      expect(colored(new Map([['science_fiction', 'red']]))).toEqual([{ name: 'science fiction', color: 'red' }])
      expect(colored(new Map())).toBeUndefined()
      expect(colored(all, NOTES[8])).toBeUndefined()
      const tag = db.prepare("SELECT id FROM blocks WHERE content = 'science_fiction'").pluck().get() as string
      setTagColor(ctx, tag, '#3a7bd5')
      expect(tagColorsByName(db).get('science_fiction')).toBe('#3a7bd5')
    })
  })

  it('says which of the Calendar’s rows is a year, a month and a day, and nothing of a row elsewhere that reads like one', async () => {
    await withWorkspace(READING_LIST, (ctx, db) => {
      const levels = [yearBlockId(2026), monthBlockId(2026, 12), DAY].map((id) => bodyOf(ctx, id))
      expect(levels.map(({ calendar, content }) => [calendar, content])).toEqual([
        ['year', '2026'],
        ['month', '2026-12 December'],
        ['day', '2026-12-24 Thursday'],
      ])
      const note = NOTES[8] ?? ''
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('2026-12-24 Thursday', note)
      expect(bodyOf(ctx, note)).not.toHaveProperty('calendar')
    })
  })

  it('names what became text for the dialog: a mention’s label and a value’s, and nothing that stayed a link', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      expect(rowInput(ctx, NOTES[0] ?? '', known).labels).toEqual(['Bea'])
      expect(rowInput(ctx, NOTES[1] ?? '', known).labels).toEqual([])
      // The Author value names a node in the Library; the Rating value names its own block, which stands nowhere.
      const book = rowInput(ctx, BOOKS[0] ?? '', known)
      expect(book.labels).toEqual(['Ilse Marrow'])
      expect(book.input.properties?.find((p) => p.name === 'Rating')?.values).toEqual([{ type: 'number', raw: '5', refBlockId: null }])
      expect(JSON.stringify(book.input)).not.toContain(ILSE)
      expect(JSON.stringify(rowInput(ctx, NOTES[0] ?? '', known).input)).not.toContain(BEA)
    })
  })

  it('sends a link to a file as its label, with no file’s name or place in the folder, and names it for the dialog', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      const row = NOTES[1] ?? ''
      ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Scanned [[file:assets/receipt-2026-03-18.pdf][the receipt]] for the shelf', row)
      const { input, files, labels } = rowInput(ctx, row, known)
      expect(input.content).toBe('Scanned the receipt for the shelf')
      expect(files).toEqual(['the receipt'])
      expect(labels).toEqual([])
      expect(JSON.stringify(input)).not.toContain('assets/')
      // A code block holds no link, so its text goes whole.
      expect(rowInput(ctx, NOTES[2] ?? '', known).files).toEqual([])
    })
  })
})
