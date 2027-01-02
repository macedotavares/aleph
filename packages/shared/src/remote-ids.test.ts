// The ids in the index of another person's node.

import { describe, expect, it } from 'vitest'
import {
  isRemoteId,
  namesRemoteId,
  remoteAuthorOf,
  remoteNamedId,
  remotePartId,
  remotePlaceId,
  remotePropertiesId,
  remotePropertiesOf,
  remoteRowOf,
} from './remote-ids.js'
import { remoteRowId } from './remote-reference.js'

const ANA = 'a'.repeat(64)
const walks = { domain: 'pub.example', author: ANA, id: 'walks' }
const row = remoteRowId(walks)
const tag = remoteNamedId(walks, 'tag', 'long walk/day]')

describe('the ids of another person’s node', () => {
  it('each name their author, and none can be one of another’s', () => {
    const ids = [row, tag, remotePartId(row, '0'), remotePartId(tag, 'fields'), remotePlaceId(row, 'x'), remotePropertiesId(row)]
    expect(ids.map(remoteAuthorOf)).toEqual(ids.map(() => ({ domain: 'pub.example', author: ANA })))
    expect(new Set(ids).size).toBe(ids.length)
    expect(remoteNamedId({ ...walks, author: 'b'.repeat(64) }, 'tag', 'long walk/day]')).not.toBe(tag)
    // A name can't end the id early, as a link's bracket or a path's slash would.
    expect(tag.slice(row.length - 'walks'.length)).toBe('~tag:long%20walk%2Fday%5D')
  })

  it('know the row they are about', () => {
    for (const id of [
      row,
      remotePartId(row, 'end'),
      remotePlaceId(row, remoteRowId({ ...walks, id: 'day' })),
      remotePropertiesId(row),
      remotePartId(row, `value:${remoteNamedId(walks, 'property', 'date:From')}:0`),
    ])
      expect(remoteRowOf(id)).toEqual(walks)
    expect(remotePropertiesOf(remotePropertiesId(row))).toBe(row)
    expect([remoteRowOf(tag), remotePropertiesOf(row), remotePropertiesOf('x/~properties')]).toEqual([null, null, null])
  })

  it('are told from every id and text of the reader’s', () => {
    const own = ['remote: work on Fridays', 'remote:pub.example/walks', `remote:/${ANA}/x`, '0195e4b2-0000-7000-8000-000000000001', '']
    expect(own.map(isRemoteId)).toEqual(own.map(() => false))
    expect(own.map(namesRemoteId)).toEqual(own.map(() => false))
  })
})

describe('namesRemoteId', () => {
  it('finds one wherever the arguments hold it', () => {
    const named: unknown[] = [
      row,
      { id: tag },
      { ids: ['a', row] },
      { request: { rows: [{ at: { blockId: remotePartId(row, '0') } }] } },
      { places: { [row]: 1 } },
      { content: `See [[id:${row}][the walks]]` },
      { text: `* Walks\n:PROPERTIES:\n:ID: ${row}\n:END:` },
      { payload: JSON.stringify({ org: row }) },
    ]
    expect(named.map(namesRemoteId)).toEqual(named.map(() => true))
  })

  it('finds none in the arguments of the reader’s own calls', () => {
    expect([undefined, null, 3, true, {}, { a: [null, { b: 'remote:x' }] }, { content: 'https://pub.example/@' + ANA + '/walks' }].map(namesRemoteId)).toEqual(
      new Array(7).fill(false),
    )
  })

  it('reads no byte of a file', () => {
    const bytes = new Uint8Array(20_000_000)
    const started = performance.now()
    expect(namesRemoteId([bytes, bytes.buffer])).toBe(false)
    expect(performance.now() - started).toBeLessThan(50)
  })
})
