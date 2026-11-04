// The drawer trimmed (EA12c, docs/plans/ea12-the-folder-of-org-files.md): a
// block whose id holds its creation writes no `:CREATED:`, and `:UPDATED:` is
// written only when its minute is not the creation's. A load reads both back.

import { hostTimeZone, newBlockId } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { splitText } from './folder.js'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

const OLD = 'aa000000-0000-4000-a000-000000000001'
const made = new Date(2026, 10, 4, 10, 14, 33).getTime()

/** The drawer the writer gives one block under Root. */
function drawerOf(id: string, createdAt: number, updatedAt: number): string {
  const data = emptySerializeData(ZONE)
  data.blocks.set(ROOT_BLOCK_ID, ['Root', made])
  data.blocks.set(id, ['A row', createdAt, updatedAt])
  data.children.set(ROOT_BLOCK_ID, [id])
  const text = serialize(data)
  const at = text.indexOf('** A row\n')
  return text.slice(at + '** A row\n'.length, text.indexOf(':END:\n', at) + ':END:\n'.length)
}

describe('the drawer trimmed (EA12c)', () => {
  it('writes the id alone for a row made at its id and not edited in another minute', () => {
    const id = newBlockId(made)
    expect(drawerOf(id, made, made + 20_000)).toBe(`:PROPERTIES:\n:ID: ${id}\n:END:\n`)
  })

  it('writes :UPDATED: once an edit lands in another minute', () => {
    const id = newBlockId(made)
    expect(drawerOf(id, made, new Date(2026, 10, 5, 9, 0).getTime())).toBe(
      `:PROPERTIES:\n:ID: ${id}\n:UPDATED: [2026-11-05 Thu 09:00]\n:END:\n`,
    )
  })

  it('writes :CREATED: when the row keeps another date than its id, as an import or a copy does', () => {
    const id = newBlockId(made)
    expect(drawerOf(id, new Date(2024, 0, 2, 8, 30).getTime(), made)).toBe(
      `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2024-01-02 Tue 08:30]\n:UPDATED: [2026-11-04 Wed 10:14]\n:END:\n`,
    )
  })

  it('keeps :CREATED: on a row whose id holds no time', () => {
    expect(drawerOf(OLD, made, made)).toBe(`:PROPERTIES:\n:ID: ${OLD}\n:CREATED: [2026-11-04 Wed 10:14]\n:END:\n`)
  })

  it('reads a creation from the id, to the minute as the drawer writes one, and no last edit, where the drawer has neither', () => {
    const id = newBlockId(made)
    const [block] = parse(`* A row\n:PROPERTIES:\n:ID: ${id}\n:END:\n`)
    expect(block).toMatchObject({ createdAt: new Date(2026, 10, 4, 10, 14).getTime(), updatedAt: null })
  })

  it('reads :CREATED: over the id where the drawer has it', () => {
    const [block] = parse(`* A row\n:PROPERTIES:\n:ID: ${newBlockId(made)}\n:CREATED: [2024-01-02 Tue 08:30]\n:END:\n`)
    expect(block?.createdAt).toBe(new Date(2024, 0, 2, 8, 30).getTime())
  })

  it('files a Library page with no :CREATED: in the month its id holds', () => {
    const page = newBlockId(new Date(2025, 2, 9, 12, 0).getTime())
    const files = splitText(
      [
        '* Root',
        ':PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000001\n:END:',
        '** Home',
        ':PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000008\n:END:',
        '** Library',
        ':PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000002\n:END:',
        '*** A page',
        `:PROPERTIES:\n:ID: ${page}\n:END:`,
        '',
      ].join('\n'),
      ZONE,
      made,
    )
    expect(files.get('library/2025-03.org')).toBe(`* A page\n:PROPERTIES:\n:ID: ${page}\n:END:\n`)
  })
})
