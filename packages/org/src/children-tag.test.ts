// A tag block's `:CHILDREN:` names the tag a row made under one of its
// blocks takes (TASKS.md, Properties & tags, 2026-10-18).

import { describe, expect, it } from 'vitest'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID, TAGS_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const TAG = 'bb000000-0000-4000-a000-000000000003'
const STAMP = '[2026-10-18 Sun 21:10]'
const AT = new Date(2026, 9, 18, 21, 10).getTime()

describe(':CHILDREN: on a tag block', () => {
  it('reads the name, and none when empty; it is no property', () => {
    const [named, empty, none] = parse(
      `* a\n:PROPERTIES:\n:ID: a\n:CHILDREN: meeting\n:END:\n` +
        `* b\n:PROPERTIES:\n:ID: b\n:CHILDREN:\n:END:\n` +
        `* c\n:PROPERTIES:\n:ID: c\n:END:\n`,
    )
    expect(named).toMatchObject({ tagChildren: 'meeting', properties: [] })
    expect(empty).toMatchObject({ tagChildren: null, properties: [] })
    expect(present(none).tagChildren).toBeNull()
  })

  it('writes after :EXTENDS:, only on a tag block, and reads back', () => {
    const data = emptySerializeData(ZONE)
    data.blocks.set(ROOT_BLOCK_ID, ['Root', AT])
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['project', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.tagExtends.set(TAG, ['work'])
    data.tagChildren.set(TAG, 'task')
    const out = serialize(data)
    expect(out).toContain(`:CREATED: ${STAMP}\n:EXTENDS: work\n:CHILDREN: task\n:END:\n`)
    expect(parse(out).find(b => b.id === TAG)).toMatchObject({ tagChildren: 'task' })
  })
})
