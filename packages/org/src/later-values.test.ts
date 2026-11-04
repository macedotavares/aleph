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
  it('are written as :key+:', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 9, 12, 12, 0).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(MEETING, ['Kick-off', at])
    data.children.set(ROOT_BLOCK_ID, [MEETING])
    data.blockProps.set(MEETING, [
      ['cliente', 'Acme Corp'],
      ['local', 'Lisboa'],
      ['cliente', 'Lardo'],
      ['cliente', 'Northly'],
    ])
    expect(serialize(data)).toContain(':cliente: Acme Corp\n:local: Lisboa\n:cliente+: Lardo\n:cliente+: Northly\n:END:\n')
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
    const props: Array<[string, string]> = [['cliente', 'Acme Corp'], ['cliente', 'Lardo']]
    data.blockProps.set(MEETING, props)
    const kickOff = parse(serialize(data)).find(b => b.content === 'Kick-off')!
    expect(kickOff.properties).toEqual(props)
  })
})
