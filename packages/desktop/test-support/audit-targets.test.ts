// The efficiency probes' finder of "the node the most values name" reads the
// Properties outlines (fields as rows, 2026-11-25), on an invented folder.
import { describe, expect, it } from 'vitest'
import { findTargets } from '../audit/targets.js'

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n${extra}:END:\n`

function folder(holders: string[]): string {
  const rows = holders.join('')
  return [
    '* Home\n',
    '** Calendar\n',
    '*** 2026-01-02 Fri\n' + drawer('d1'),
    '** Tags\n',
    '*** topic\n' + drawer('t1'),
    '** Library\n',
    rows,
  ].join('')
}

// A holder with a Properties outline: one property, its values as given.
const holder = (id: string, values: string[]) =>
  `*** Holder ${id}\n${drawer(id)}**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n` +
  `***** [[id:def-1][Related]]\n${values.map(v => `****** ${v}\n`).join('')}`

describe('findTargets, the node the most values name', () => {
  it('counts the holders whose Properties outlines name a node, by link line or full heading', () => {
    const text = folder([
      // Alpha is written in full under its first holder, a link line in the others.
      `*** Holder a\n${drawer('a')}**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n` +
        `***** [[id:def-1][Related]]\n****** Alpha\n${drawer('alpha')}****** [[id:beta][Beta]]\n`,
      holder('b', ['[[id:alpha][Alpha]]', '[[id:beta][Beta]]']),
      holder('c', ['[[id:alpha][Alpha]]']),
      // A drawer line naming a node (a made-at link) is no value.
      `*** Holder d\n${drawer('d', ':MADE_AT: [[id:gamma][Place]]\n')}`,
      `*** Holder e\n${drawer('e', ':MADE_AT: [[id:gamma][Place]]\n')}`,
      `*** Holder f\n${drawer('f', ':MADE_AT: [[id:gamma][Place]]\n')}`,
    ])
    const t = findTargets(text).named
    expect(t.id).toBe('alpha')
    expect(t.values).toBe(3)
    expect(t.title).toBe('Alpha')
  })

  it('leaves out the definitions the property headings link', () => {
    const text = folder([
      holder('a', ['[[id:beta][Beta]]']),
      holder('b', ['[[id:beta][Beta]]']),
      holder('c', ['[[id:beta][Beta]]']),
    ])
    const t = findTargets(text).named
    expect(t.id).toBe('beta')
    expect(t.values).toBe(3)
  })
})
