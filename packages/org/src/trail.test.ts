// Trails in the file (docs/plans/trails.md, TR1): a trail is a heading with
// `:KIND: trail` whose children are its stops, and a tag block's `:TRAILS: on`
// adds the tag to every new trail.

import { describe, expect, it } from 'vitest'
import { parse } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID, TAGS_BLOCK_ID } from './types.js'

const TRAIL = 'cc000000-0000-4000-a000-000000000001'
const STOP = 'cc000000-0000-4000-a000-000000000002'
const TAG = 'bb000000-0000-4000-a000-000000000001'
const STAMP = '[2026-10-07 Wed 21:10]'
const AT = new Date(2026, 9, 7, 21, 10).getTime()

describe(':KIND: trail', () => {
  it('reads as the kind, with no property of its own', () => {
    const [trail] = parse(`* Why step 3 loses people\n:PROPERTIES:\n:ID: ${TRAIL}\n:KIND: trail\n:END:\n`)
    expect(trail).toMatchObject({ id: TRAIL, kind: 'trail', properties: [] })
  })

  it('writes :KIND: trail after the times, and reads it back', () => {
    const data = emptySerializeData()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', AT])
    data.blocks.set(TRAIL, ['Why step 3 loses people', AT])
    data.blocks.set(STOP, ['The funnel', AT])
    data.blockKinds.set(TRAIL, 'trail')
    data.children.set(ROOT_BLOCK_ID, [TRAIL])
    data.children.set(TRAIL, [STOP])
    const out = serialize(data)
    expect(out).toContain(
      `** Why step 3 loses people\n:PROPERTIES:\n:ID: ${TRAIL}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:KIND: trail\n:END:\n`,
    )
    expect(parse(out).find(b => b.id === TRAIL)).toMatchObject({ kind: 'trail' })
  })
})

describe(':TRAILS: on a tag block', () => {
  it('reads "on" as on, anything else as off, and stays out of the properties', () => {
    const [on, other, none] = parse(
      `* a\n:PROPERTIES:\n:ID: a\n:TRAILS: on\n:END:\n` +
        `* b\n:PROPERTIES:\n:ID: b\n:TRAILS: yes\n:END:\n` +
        `* c\n:PROPERTIES:\n:ID: c\n:END:\n`,
    )
    expect(on).toMatchObject({ tagTrails: true, properties: [] })
    expect(other).toMatchObject({ tagTrails: false, properties: [] })
    expect(none!.tagTrails).toBe(false)
  })

  it('serializes after the task keys, only when on, only on a tag block', () => {
    const data = emptySerializeData()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', AT])
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', AT])
    data.blocks.set(TAG, ['claim', AT])
    data.blocks.set(TRAIL, ['Not a tag', AT])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID, TRAIL])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.tagTasks.set(TAG, { mode: 'on', field: null, done: null, todo: null })
    data.tagTrails.add(TAG)
    data.tagTrails.add(TRAIL)
    const out = serialize(data)
    expect(out).toContain(`:UPDATED: ${STAMP}\n:TASK: on\n:TRAILS: on\n:END:\n`)
    expect(out.match(/:TRAILS:/gu)).toHaveLength(1)
  })
})
