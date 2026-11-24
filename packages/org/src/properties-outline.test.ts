// A node's Properties outline read into its values
// (docs/plans/fields-as-rows.md, Part 1).

import { describe, expect, it } from 'vitest'
import { parse } from './parse.js'

const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-11-24 Tue 09:00]\n${extra}:END:\n`
const FILM = '01a00000-0000-7000-8000-000000000001'
const LENA = '01a00000-0000-7000-8000-000000000009'
const DUE = '01a00000-0000-7000-8000-0000000000e2'
const RATING = '01a00000-0000-7000-8000-0000000000e3'
const DEF_DUE = '01a00000-0000-7000-8000-0000000000d2'

const props = (lines: string) => `** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n${lines}`

describe('a Properties outline', () => {
  it('reads each value into its holder, a value heading as FD5 reads one', () => {
    const text =
      `* A film\n${d(FILM)}A note on the film.\n` +
      props(
        `*** director\n**** [[id:${LENA}][Lena Varga]]\n` +
          `*** due\n:PROPERTIES:\n:PROPERTY: ${DEF_DUE}\n:END:\n**** <2026-11-26 Thu>\n${d(DUE)}` +
          `*** rating\n**** 4\n${d(RATING)}***** a row under the value\n${d('01a00000-0000-7000-8000-0000000000e4')}` +
          `*** mood\n**** calm\n`,
      ) +
      `** A row of notes\n${d('01a00000-0000-7000-8000-000000000002')}`
    const blocks = parse(text, 'UTC')
    expect(blocks.map(b => [b.level, b.content, b.kind])).toEqual([
      [1, 'A film', null],
      [2, '<2026-11-26 Thu>', 'value'],
      [2, '4', 'value'],
      [3, 'a row under the value', null],
      [2, 'A row of notes', null],
    ])
    expect(blocks[0]!.properties).toEqual([
      ['director', `[[id:${LENA}][Lena Varga]]`],
      [`prop@${DEF_DUE}`, `[[id:${DUE}][<2026-11-26 Thu>]]`],
      ['rating', `[[id:${RATING}][4]]`],
      ['mood', 'calm'],
    ])
    expect(blocks[0]!.note).toBe('A note on the film.')
    // The value's own times, from its heading.
    expect(blocks[1]!.id).toBe(DUE)
    expect(blocks[1]!.createdAt).toBe(Date.UTC(2026, 10, 24, 9, 0))
  })

  it('reads the same after a child, beside drawer values', () => {
    const text = `* A film\n${d(FILM, ':rating: 3\n')}** A row of notes\n${d('01a00000-0000-7000-8000-000000000002')}` + props('*** rating\n**** 4\n')
    const [film, row] = parse(text, 'UTC')
    expect(film!.properties).toEqual([['rating', '3'], ['rating', '4']])
    expect(row!.content).toBe('A row of notes')
  })

  it('reads a value’s own outline, a node held as a value holding values', () => {
    const text = `* A film\n${d(FILM)}` + props(`*** director\n**** Lena Varga\n${d(LENA)}***** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n****** born\n******* 1970\n`)
    const blocks = parse(text, 'UTC')
    expect(blocks.map(b => [b.level, b.content])).toEqual([[1, 'A film'], [2, 'Lena Varga']])
    expect(blocks[1]!.properties).toEqual([['born', '1970']])
  })

  it('is told by its marker and no id: a heading named Properties, holding ::, or with an id, is a row', () => {
    const text =
      `* A film\n${d(FILM)}** Properties\n${d('01a00000-0000-7000-8000-000000000005')}** due :: soon\n${d('01a00000-0000-7000-8000-000000000006')}` +
      `** Marked, with an id\n${d('01a00000-0000-7000-8000-000000000007', ':KIND: properties\n')}*** rating\n${d('01a00000-0000-7000-8000-000000000008')}`
    const blocks = parse(text, 'UTC')
    expect(blocks.map(b => b.content)).toEqual(['A film', 'Properties', 'due :: soon', 'Marked, with an id', 'rating'])
    expect(blocks[0]!.properties).toEqual([])
  })

  it('leaves a Properties node with no heading above it as a row', () => {
    const text = props('*** rating\n**** 4\n').replace(/^\*\*/u, '*').replace('*** rating', '** rating').replace('**** 4', '*** 4')
    expect(parse(text, 'UTC').map(b => b.content)).toEqual(['Properties', 'rating', '4'])
  })
})
