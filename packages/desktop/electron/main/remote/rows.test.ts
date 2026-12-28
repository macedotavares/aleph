// A block of another person's as a row draws it (the N5 plan's §4.10 and D36):
// every text within its limit, on one line, and nothing in it that can start a
// formula or reach a file. The blocks are bodies with no real signature, since a
// row is made only of a block that passed its check. Every name and text is
// invented.

import {
  FIELD_NAME_MOST,
  FIELDS_MOST,
  NOTE_MOST,
  parseReferenceAddress,
  referenceAddress,
  ROW_TEXT_MOST,
  TAG_MOST,
  TAGS_MOST,
  VALUE_MOST,
  VALUES_MOST,
  type PublishedBlock,
  type SignedBlock,
} from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { fieldsOf, rowOf } from './rows.js'

const ANA = 'a'.repeat(64)
const reference = { domain: 'pub.example', author: ANA, id: 'list' }
const STAMP = '2026-12-24T10:00:00Z'

function signed(block: Partial<PublishedBlock>): SignedBlock {
  const body: PublishedBlock = { v: 1, id: 'list', author: ANA, content: 'Reading list', created_at: STAMP, updated_at: STAMP, published_at: STAMP, ...block }
  return { block: body, sig: 'f'.repeat(128), signer: { device: 'd'.repeat(64), statement: {} as SignedBlock['signer']['statement'] } }
}

/** The characters of `text`, counted in code points as the limits count them. */
const chars = (text: string): number => Array.from(text).length

describe('rowOf', () => {
  it('draws a row’s parts, with its counts, and passes on no kind and no code header', () => {
    const row = rowOf(
      signed({
        content: 'Reading list',
        note: 'Bea lent me this',
        task: 'done',
        tags: ['book'],
        icon: '📚',
        kind: 'code',
        code_header: 'js',
        children: ['one', 'two'],
        properties: [{ name: 'Rating', values: [{ type: 'number', raw: '5' }] }],
      }),
      reference,
    )

    expect(row).toEqual({
      id: 'list',
      content: 'Reading list',
      note: 'Bea lent me this',
      task: 'done',
      tags: ['book'],
      moreTags: 0,
      icon: '📚',
      rows: 2,
      fields: 1,
    })
  })

  it(`cuts a text to ${String(ROW_TEXT_MOST)} characters and a note to ${String(NOTE_MOST)}, each on one line, and says so`, () => {
    const row = rowOf(signed({ content: `First line\n* Heading ${'w'.repeat(10_000)}`, note: `A note\nwith a break ${'n'.repeat(3_000)}` }), reference)

    expect(chars(row.content)).toBe(ROW_TEXT_MOST + 1)
    expect(row.content.endsWith('…')).toBe(true)
    expect(row.content).not.toContain('\n')
    expect(chars(row.note ?? '')).toBe(NOTE_MOST + 1)
    expect(row.note).not.toContain('\n')
    expect(row.cut).toBe(true)
  })

  it('says which text was cut, the note’s apart from the row’s', () => {
    const noted = rowOf(signed({ note: 'n'.repeat(NOTE_MOST + 1) }), reference)
    expect(noted.noteCut).toBe(true)
    expect(noted.cut).toBeUndefined()
    expect(rowOf(signed({ note: 'n'.repeat(NOTE_MOST) }), reference).noteCut).toBeUndefined()
    expect(rowOf(signed({ note: `${'n'.repeat(NOTE_MOST - 1)}\u202e` }), reference).noteCut).toBeUndefined()
  })

  it(`draws ${String(TAGS_MOST)} tags of ${String(TAG_MOST)} characters at most, and counts the others`, () => {
    const tags = Array.from({ length: TAGS_MOST + 5 }, (_, n) => `tag ${String(n)} ${'t'.repeat(100)}`)

    const row = rowOf(signed({ tags }), reference)

    expect(row.tags).toHaveLength(TAGS_MOST)
    expect(row.moreTags).toBe(5)
    for (const tag of row.tags) expect(chars(tag)).toBe(TAG_MOST + 1)
  })

  it('keeps an icon only when it is one emoji', () => {
    const icon = (given: string) => rowOf(signed({ icon: given }), reference).icon

    expect(icon('📚')).toBe('📚')
    expect(icon('👍🏽')).toBe('👍🏽')
    expect(icon('🇵🇹')).toBe('🇵🇹')
    expect(icon('1️⃣')).toBe('1️⃣')
    expect(icon('📚📚')).toBeNull()
    expect(icon('ab')).toBeNull()
    expect(icon('📚a')).toBeNull()
  })

  it('shows a formula, a link to a file and an aleph address as words, and makes a link to the author’s node a reference', () => {
    const content = 'Sum {=SUM(1,2)} and [[file:/etc/hosts][a file]] and [[aleph://node/1][a node]] and [[id:book-1][a book]]'

    const row = rowOf(signed({ content }), reference)

    expect(row.content).not.toContain('{=')
    expect(row.content).not.toContain('file:')
    expect(row.content).not.toContain('aleph://')
    expect(row.content).toContain('a file')
    expect(row.content).toContain('a node')
    expect(row.content).toContain(`[[${referenceAddress({ ...reference, id: 'book-1' })}][a book]]`)
  })
})

describe('fieldsOf', () => {
  it(`gives ${String(FIELDS_MOST)} properties at most, each with ${String(VALUES_MOST)} values, each value and name within its limit`, () => {
    const values = Array.from({ length: VALUES_MOST + 10 }, () => ({ type: 'free' as const, raw: `A value\nover lines ${'v'.repeat(2_000)}` }))
    const properties = Array.from({ length: FIELDS_MOST + 10 }, (_, n) => ({ name: `Field ${String(n)} ${'f'.repeat(300)}`, values }))

    const fields = fieldsOf(signed({ properties }), reference)

    expect(fields).toHaveLength(FIELDS_MOST)
    for (const field of fields) {
      expect(chars(field.name)).toBe(FIELD_NAME_MOST + 1)
      expect(field.values).toHaveLength(VALUES_MOST)
      for (const value of field.values) {
        expect(chars(value)).toBe(VALUE_MOST + 1)
        expect(value).not.toContain('\n')
      }
    }
  })

  it('makes a value naming another block of the author’s a reference to it, named with its words, and starts no formula', () => {
    const fields = fieldsOf(
      signed({
        properties: [
          {
            name: 'Next',
            values: [
              { type: 'free', raw: 'The second book', refBlockId: 'book-2' },
              { type: 'free', raw: '{=1+1}' },
            ],
          },
        ],
      }),
      reference,
    )

    const [linked, formula] = fields[0]?.values ?? []
    const href = /^\[\[([^\]]+)\]\[The second book\]\]$/u.exec(linked ?? '')?.[1] ?? ''
    expect(parseReferenceAddress(href)).toEqual({ ...reference, id: 'book-2' })
    expect(formula).not.toContain('{=')
  })
  it('reads a date and a yes or no in words, a date with no type of its own too', () => {
    const properties = [
      { name: 'Out', values: [{ type: 'date' as const, raw: '2026-10-08' }] },
      { name: 'Seen', values: [{ type: 'free' as const, raw: '<2026-10-08 Thu>' }] },
      { name: 'Lent', values: [{ type: 'boolean' as const, raw: 'true' }] },
    ]
    // The label leaves out the year of the day it is read in, so the test holds what every year shows.
    const values = fieldsOf(signed({ properties }), reference).map((field) => field.values.join().slice(0, 19))
    expect(values).toEqual(['Thursday, 8 October', 'Thursday, 8 October', 'Yes'])
  })
})
