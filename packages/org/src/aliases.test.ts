// `:ALIASES:`, a node's other names (docs/plans/other-names.md): org-roam's
// format, read into `aliases`, written after the times and only when the
// node has one.

import { describe, expect, it } from 'vitest'
import { hostTimeZone } from '@aleph/shared'
import { formatAliases, parseAliases } from './aliases.js'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const NODE = 'aa000000-0000-4000-a000-000000000001'
const STAMP = '[2026-10-06 Tue 12:00]'

describe('the :ALIASES: value', () => {
  it('quotes a name only when it holds whitespace, a quote or a backslash', () => {
    expect(formatAliases(['marta', 'Marta T.', 'say "hi"', 'a\\b'])).toBe(
      'marta "Marta T." "say \\"hi\\"" "a\\\\b"',
    )
  })

  it('reads back what it writes', () => {
    const names = ['marta', 'Marta T.', 'say "hi"', 'a\\b', 'mãe']
    expect(parseAliases(formatAliases(names))).toEqual(names)
  })

  it('reads what Emacs writes, spaces and all', () => {
    expect(parseAliases('  marta   "Marta Pereira"  Sofi ')).toEqual(['marta', 'Marta Pereira', 'Sofi'])
  })

  it('takes an unterminated quote to the end, and drops an empty one', () => {
    expect(parseAliases('a "" "b c')).toEqual(['a', 'b c'])
  })
})

describe(':ALIASES: on a block', () => {
  it('parses into aliases and stays out of the properties', () => {
    const [block] = parse(
      `* Marta Pereira\n:PROPERTIES:\n:ID: ${NODE}\n:CREATED: ${STAMP}\n:ALIASES: marta "Marta T."\n:spouse: yes\n:END:\n`,
    )
    expect(block).toMatchObject({ aliases: ['marta', 'Marta T.'], properties: [['spouse', 'yes']] })
  })

  it('a block without one has none', () => {
    const [block] = parse(`* a\n:PROPERTIES:\n:ID: ${NODE}\n:END:\n`)
    expect(block?.aliases).toEqual([])
  })

  it('a lower-case key is a user property', () => {
    const [block] = parse(`* a\n:PROPERTIES:\n:ID: a\n:aliases: yes\n:END:\n`)
    expect(block).toMatchObject({ aliases: [], properties: [['aliases', 'yes']] })
  })

  it('serializes after the times, before the kind', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 9, 6, 12, 0).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(NODE, ['Marta Pereira', at])
    data.children.set(ROOT_BLOCK_ID, [NODE])
    data.aliases.set(NODE, ['marta', 'Marta T.'])
    data.blockKinds.set(NODE, 'search')
    expect(serialize(data)).toContain(
      `** Marta Pereira\n:PROPERTIES:\n:ID: ${NODE}\n:CREATED: ${STAMP}\n:ALIASES: marta "Marta T."\n:KIND: search\n`,
    )
  })

  it('writes nothing for a node without one', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 9, 6, 12, 0).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(NODE, ['marta', at])
    data.children.set(ROOT_BLOCK_ID, [NODE])
    data.aliases.set(NODE, [])
    expect(serialize(data)).not.toContain(':ALIASES:')
  })
})
