import { describe, expect, it } from 'vitest'
import { firstPosition, lastPosition, nextPosition, previousPosition } from './outline-keys.js'
import { splitEdit } from './outline-edits.js'
import { facts, row } from './outline-test-rows.js'

// A list as a view shows it: Apple, Medlar, Pear, where the file holds Pear, Apple, Medlar.
const pear = row('pear', 'home', 'a0', { facts: facts(0) })
const apple = row('apple', 'home', 'a1', { facts: facts(0) })
const medlar = row('medlar', 'home', 'a2', { facts: facts(0) })
const shown = [apple, medlar, pear]

describe("a row's neighbours in the file, whatever order the list is in (backlog #2153)", () => {
  it('are the nearest positions on each side', () => {
    expect(nextPosition(shown, 'a0')).toBe('a1')
    expect(nextPosition(shown, 'a2')).toBeNull()
    expect(previousPosition(shown, 'a2')).toBe('a1')
    expect(previousPosition(shown, 'a0')).toBeNull()
  })

  it('are none where two rows share a position: no key goes between them', () => {
    const twice = [...shown, row('other', 'home', 'a1')]
    expect(nextPosition(twice, 'a1')).toBe('a1')
    expect(previousPosition(twice, 'a1')).toBe('a1')
  })

  it('and the ends of the list are its lowest and highest positions', () => {
    expect(firstPosition(shown)).toBe('a0')
    expect(lastPosition(shown)).toBe('a2')
    expect(firstPosition([])).toBeNull()
    expect(lastPosition([])).toBeNull()
  })

  it.each([
    ['its end', pear, 'after', 'a0', 'a1'],
    ['its start', medlar, 'above', 'a1', 'a2'],
  ] as const)('Enter at %s makes a row between the two, where the rows shown around it are others', (_, at, where, low, high) => {
    const text = at.block.id
    const [head, tail] = where === 'after' ? [text, ''] : ['', text]
    const made = splitEdit({
      row: at,
      list: shown,
      children: null,
      head,
      tail,
      before: text,
      where,
      made: { blockId: 'new', placementId: 'p-new', at: 1 },
      task: null,
    })
    const op = made?.edit.ops.find((o) => o.kind === 'create')
    expect(op).toBeDefined()
    if (op?.kind !== 'create') return
    expect(op.position > low && op.position < high).toBe(true)
  })
})
