// A field's later values as `:key+:` (docs/plans/emacs-org-file.md, decided
// 2026-10-08): Org's `org-entry-get` returns only the last of a repeated
// plain key, and adds a `:key+:` line to it. Aleph writes the first value
// as `:key:` and each later one as `:key+:`, and reads both forms, the plain
// repeat older files hold included.

import { describe, expect, it } from 'vitest'
import { hostTimeZone } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const MEETING = 'aa000000-0000-4000-a000-000000000001'

describe("a field's later values", () => {
  // Aleph writes a key's values as headings under its property heading
  // (docs/plans/fields-as-rows.md); `:key+:` is read, as Org writes it.
  it('are written as headings under their property, in order', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 9, 12, 12, 0).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(MEETING, ['Kick-off', at])
    data.children.set(ROOT_BLOCK_ID, [MEETING])
    data.propertyValues.set(MEETING, [
      { property: null, name: 'cliente', values: [['Acme Corp', null], ['Lardo', null], ['Northly', null]] },
      { property: null, name: 'local', values: [['Lisboa', null]] },
    ])
    const text = serialize(data)
    expect(text).not.toContain(':cliente')
    expect(text).toContain('*** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n**** cliente\n***** Acme Corp\n***** Lardo\n***** Northly\n**** local\n***** Lisboa\n')
  })

  it('read back as values of the key, in order', () => {
    const [block] = parse('* X\n:PROPERTIES:\n:cliente: Acme Corp\n:local: Lisboa\n:cliente+: Lardo\n:END:\n')
    expect(block!.properties).toEqual([
      ['cliente', 'Acme Corp'],
      ['local', 'Lisboa'],
      ['cliente', 'Lardo'],
    ])
  })

  it('round-trip', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 9, 12, 12, 0).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(MEETING, ['Kick-off', at])
    data.children.set(ROOT_BLOCK_ID, [MEETING])
    data.propertyValues.set(MEETING, [{ property: null, name: 'cliente', values: [['Acme Corp', null], ['Lardo', null]] }])
    const kickOff = parse(serialize(data)).find(b => b.content === 'Kick-off')!
    expect(kickOff.properties).toEqual([['cliente', 'Acme Corp'], ['cliente', 'Lardo']])
  })
})
