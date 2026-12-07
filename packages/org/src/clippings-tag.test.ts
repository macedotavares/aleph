// A tag block's `:CLIPPINGS: on` adds the tag to every new clipping from a
// PDF (Settings › PDFs, TASKS.md 2026-10-18).

import { describe, expect, it } from 'vitest'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID, TAGS_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const TAG = 'bb000000-0000-4000-a000-000000000002'
const OTHER = 'cc000000-0000-4000-a000-000000000003'
const STAMP = '[2026-10-18 Sun 21:10]'
const AT = new Date(2026, 9, 18, 21, 10).getTime()

describe(':CLIPPINGS: on a tag block', () => {
  it('reads "on" as on, anything else as off, and stays out of the properties', () => {
    const [on, other, none] = parse(
      `* a\n:PROPERTIES:\n:ID: a\n:CLIPPINGS: on\n:END:\n` +
        `* b\n:PROPERTIES:\n:ID: b\n:CLIPPINGS: yes\n:END:\n` +
        `* c\n:PROPERTIES:\n:ID: c\n:END:\n`,
    )
    expect(on).toMatchObject({ tagClippings: true, properties: [] })
    expect(other).toMatchObject({ tagClippings: false, properties: [] })
    expect(present(none).tagClippings).toBe(false)
  })

  it('serializes after the task setting, only when on, only on a tag block, and reads back', () => {
    const data = emptySerializeData(ZONE)
    data.blocks.set(ROOT_BLOCK_ID, ['Root', AT])
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['quote', AT])
    data.blocks.set(OTHER, ['Not a tag', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID, OTHER])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.tagTasks.set(TAG, { mode: 'on', field: null, done: null, todo: null })
    data.tagClippings.add(TAG)
    data.tagClippings.add(OTHER)
    const out = serialize(data)
    expect(out).toContain(`:CREATED: ${STAMP}\n:TASK: on\n:CLIPPINGS: on\n:END:\n`)
    expect(out.match(/:CLIPPINGS:/gu)).toHaveLength(1)
    expect(parse(out).find(b => b.id === TAG)).toMatchObject({ tagClippings: true })
  })
})
