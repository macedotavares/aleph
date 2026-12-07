// `:COLOR:` on a tag block (docs/plans/tag-colours.md): a reserved drawer
// key, read into `color`, written after the times and only under Tags.

import { describe, expect, it } from 'vitest'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID, TAGS_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const TAG = 'bb000000-0000-4000-a000-000000000001'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const STAMP = '[2026-09-29 Tue 23:40]'

describe(':COLOR: on a tag block', () => {
  it('parses into color and stays out of the properties', () => {
    const [tag] = parse(`* pessoa\n:PROPERTIES:\n:ID: ${TAG}\n:CREATED: ${STAMP}\n:COLOR: teal\n:role: r\n:END:\n`)
    expect(tag).toMatchObject({ id: TAG, color: 'teal', properties: [['role', 'r']] })
  })

  it('reads as unset when the line is blank, and a lower-case key is a user property', () => {
    const [blank, user] = parse(
      `* a\n:PROPERTIES:\n:ID: a\n:COLOR:\n:END:\n* b\n:PROPERTIES:\n:ID: b\n:color: teal\n:END:\n`,
    )
    expect(present(blank).color).toBeNull()
    expect(user).toMatchObject({ color: null, properties: [['color', 'teal']] })
  })

  it('serializes after the times on the tag block', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 8, 29, 23, 40).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(TAGS_BLOCK_ID, ['Tags', at])
    data.blocks.set(TAG, ['pessoa', at])
    data.children.set(ROOT_BLOCK_ID, [TAGS_BLOCK_ID])
    data.children.set(TAGS_BLOCK_ID, [TAG])
    data.tagColors.set(TAG, 'teal')
    expect(serialize(data)).toContain(
      `*** pessoa\n:PROPERTIES:\n:ID: ${TAG}\n:CREATED: ${STAMP}\n:COLOR: teal\n:END:\n`,
    )
  })

  it('writes no :COLOR: on a heading that is not a tag block', () => {
    const data = emptySerializeData(ZONE)
    const at = new Date(2026, 8, 29, 23, 40).getTime()
    data.blocks.set(ROOT_BLOCK_ID, ['Root', at])
    data.blocks.set(NOTE, ['A note', at])
    data.children.set(ROOT_BLOCK_ID, [NOTE])
    // The map is keyed by tag block id; an entry for any other block is
    // never reached, since only the Tags writer reads it.
    data.tagColors.set(NOTE, 'teal')
    expect(serialize(data)).not.toContain(':COLOR:')
  })
})
