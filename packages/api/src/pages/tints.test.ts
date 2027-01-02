// The sheet of a page's tag colours, and what it makes of a block whose colours nobody judged.

import { describe, expect, it } from 'vitest'
import { colorsByTag, makeTints, rowColors } from './tint-sets.js'
import { tintsAddress, tintsAt } from './tints.js'

const START = /^\/assets\/tints-[0-9a-f]{8}\//
/** A block whose `tag_colors` hold anything, as an instance from before the format named them stored it. */
const blockWith = (colors: unknown, tags = ['ferry', 'script']) => ({ tags, tag_colors: colors })
const sheetOf = (...sets: string[][]): string => {
  const tints = makeTints()
  for (const set of sets) tints.of(set)
  return String(tintsAt(tintsAddress(tints) ?? '')?.body)
}
/** The address of a sheet whose colours are `keys`, as they stand. */
const addressOf = (keys: string): string => {
  const tints = makeTints()
  tints.of(['green'])
  return (tintsAddress(tints) ?? '').replace('green', keys)
}

describe('the colours of a row', () => {
  it('follow the order of its tags, and leave out a tag with none', () => {
    const colors = [
      { name: 'script', color: '#3a7bd5' },
      { name: 'ferry', color: 'green' },
    ]
    expect(rowColors(blockWith(colors, ['ferry', 'plain', 'script']))).toEqual(['green', '#3a7bd5'])
    expect(rowColors({})).toEqual([])
  })

  it.each([
    ['no list', 'green'],
    ['an object', { ferry: 'green' }],
    ['null inside', [null, 'green', 7]],
    ['an object as a name', [{ name: {}, color: 'green' }]],
    ['no colour', [{ name: 'ferry' }]],
    ['a word nobody knows', [{ name: 'ferry', color: 'ultramarine' }]],
    ['CSS', [{ name: 'ferry', color: 'red;}body{display:none' }]],
    ['a colour in capitals', [{ name: 'ferry', color: '#3A7BD5' }]],
    ['a list as a colour', [{ name: 'ferry', color: ['green'] }]],
  ])('are none for %s', (_what, colors) => {
    expect(rowColors(blockWith(colors))).toEqual([])
    expect(colorsByTag(blockWith(colors)).size).toBe(0)
  })

  it('take the first colour a tag is given', () => {
    const twice = ['green', 'blue'].map((color) => ({ name: 'ferry', color }))
    expect(rowColors(blockWith(twice))).toEqual(['green'])
  })
})

describe('a page’s sheet of colours', () => {
  it('has no address when nothing on the page has a colour', () => {
    const tints = makeTints()
    expect(tints.of([])).toBe('')
    expect(tintsAddress(tints)).toBeNull()
  })

  it('names its colours in its address, sorted and each set once', () => {
    const tints = makeTints()
    expect([['green'], ['#3a7bd5'], ['green', '#3a7bd5'], ['green']].map((set) => tints.of(set))).toEqual([
      ' tint-green',
      ' tint-3a7bd5',
      ' tint-green-3a7bd5',
      ' tint-green',
    ])
    expect(tintsAddress(tints)).toMatch(START)
    expect(tintsAddress(tints)?.replace(START, '')).toBe('3a7bd5,green,green-3a7bd5.css')
    expect(tintsAt(tintsAddress(tints) ?? '')).toMatchObject({
      status: 200,
      headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' },
    })
  })

  it('gives a lone colour its tint and its ink', () => {
    expect(sheetOf(['green'])).toBe('.tint-green{--tag-tint:var(--tag-green);--tag-ink:var(--tag-green-ink)}')
    expect(sheetOf(['#3a7bd5'])).toMatch(/^\.tint-3a7bd5\{--tag-tint:light-dark\(oklch\(from #3a7bd5 .*;--tag-ink:light-dark\(/)
  })

  it('gives several their blend and the gradient of the folded disc', () => {
    const sheet = sheetOf(['green', 'purple'])
    expect(sheet).toContain('.tint-green-purple{--tag-tint:color-mix(in oklch, var(--tag-green), var(--tag-purple));--halo-fill:conic-gradient(in oklab')
    expect(sheet).not.toContain('--tag-ink')
    // Two tags of one colour are two tags, as in the app.
    expect(sheetOf(['green', 'green'])).toContain('.tint-green-green{')
  })

  it('holds 64 sets of 8 colours, whose address is one it reads, and draws the rest with no colour', () => {
    const tints = makeTints()
    const hex = (at: number) => `#${at.toString(16).padStart(6, '0')}`
    const sets = Array.from({ length: 64 }, (_, set) => Array.from({ length: 9 }, (_color, at) => hex(set * 9 + at)))
    const names = sets.map((set) => tints.of(set))
    expect(names.every((name) => name.split('-').length === 9)).toBe(true)
    expect(tints.of(['green'])).toBe('')
    expect(tints.of(sets[0] ?? [])).toBe(names[0])
    const answer = tintsAt(tintsAddress(tints) ?? '')
    expect(String(answer?.body).match(/\.tint-/g)).toHaveLength(64)
  })

  it('is at no other address', () => {
    expect(tintsAt(addressOf('green,blue'))?.status).toBe(200)
    const wrong = [
      '',
      'green,',
      'Green',
      '3A7BD5',
      '#3a7bd5',
      '3a7bd',
      'ultramarine',
      'green-',
      'green}body{display:none',
      Array.from({ length: 9 }, () => 'green').join('-'),
      Array.from({ length: 65 }, () => 'green').join(),
    ]
    for (const keys of wrong) expect(tintsAt(addressOf(keys)), keys).toBeNull()
    expect(tintsAt(addressOf('green').replace(/tints-.{8}/, 'tints-00000000'))).toBeNull()
    expect(tintsAt(addressOf('green').replace('.css', ''))).toBeNull()
    expect(tintsAt(addressOf(Array.from({ length: 800 }, () => 'green').join('-')))).toBeNull()
  })
})
