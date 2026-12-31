// The rows held on the pages open in this window (#2153): what lets them go.

import { NO_VIEW, type BlockWithPlacement, type ListPlacing } from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { heldRows, type OpenPage } from './held-rows.js'

const PLACING: ListPlacing = { view: '{"groupPropertyId":null}', filter: null }
const read = (placing: ListPlacing | null) => {
  heldRows.heard(
    [{ parentId: 'list', at: { index: 0 }, count: 50, within: [['list']] }],
    [{ rows: [], start: 0, length: 0, ...(placing === null ? {} : { placing }) }],
  )
}
const shown = ['a', 'b'].map(
  (id, i): BlockWithPlacement => ({
    block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
    placement: { id: `p-${id}`, blockId: id, parentId: 'list', position: `a${i}`, createdAt: 0, isReference: false },
    placementCount: 1,
    referenceCount: 1,
    view: { rank: i, group: null, sorted: true },
  }),
)
const ids = (key = 'list') => heldRows.runsOf(key).flatMap((run) => run.ids)
const page = (...lists: string[]): OpenPage => {
  const open: OpenPage = { id: lists.join(), lists: new Map(lists.map((key) => [key, true])) }
  heldRows.open(open)
  return open
}

let first: OpenPage

beforeEach(() => {
  first = page('list')
  read(PLACING)
  heldRows.hold({ list: 'list', ids: ['new'], beside: { after: 'a' } }, shown)
  return () => {
    heldRows.close(first)
  }
})

describe('rows held where they were made', () => {
  it('are sent with every read, and stay while the list is placed as it was', () => {
    expect(heldRows.sent()).toMatchObject([{ parentId: 'list', placing: PLACING, runs: [{ ids: ['new'] }] }])
    read(PLACING)
    expect(ids()).toEqual(['new'])
  })

  it('go when the view is another one, is taken off, or is set here', () => {
    read({ view: 'by date', filter: null })
    expect(ids()).toEqual([])
    read(PLACING)
    heldRows.hold({ list: 'list', ids: ['new'], beside: { after: 'a' } }, shown)
    heldRows.viewSet('list')
    expect(ids()).toEqual([])
    read(null)
    heldRows.hold({ list: 'list', ids: ['new'], beside: { after: 'a' } }, shown)
    expect(ids()).toEqual([])
  })

  it('take the value of the group they stand in, by the rows around them, and none among the rows with no value', () => {
    const grouped = (key: string) => shown.map((row) => ({ ...row, view: { rank: 0, sorted: false, group: { key, label: key, nodeId: null } } }))
    read({ view: JSON.stringify({ groupPropertyId: 'status' }), filter: null })
    expect(heldRows.hold({ list: 'list', ids: ['one'], beside: { after: 'a' } }, grouped('text:Open'))).toEqual({
      propertyId: 'status',
      blockIds: ['one'],
      value: '',
      refBlockId: null,
      group: { key: 'text:Open', like: ['a', 'b'] },
    })
    expect(heldRows.hold({ list: 'list', ids: ['two'], beside: { after: 'one' } }, grouped('text:Open'))?.group?.like).toEqual(['a', 'b', 'one'])
    heldRows.viewSet('list')
    read({ view: JSON.stringify({ groupPropertyId: 'status' }), filter: null })
    expect(heldRows.hold({ list: 'list', ids: ['one'], beside: { after: 'a' } }, grouped(''))).toBeNull()
    // A list that groups nothing gives nothing.
    read({ view: JSON.stringify({ groupPropertyId: null }), filter: null })
    expect(heldRows.hold({ list: 'list', ids: ['three'], beside: { after: 'a' } }, shown)).toBeNull()
  })

  it('take the group of a closed list no page has read by its own view, and keep a wrapper turned back into its node', () => {
    const view = { ...NO_VIEW, groupPropertyId: 'status' }
    const group = { key: 'open', label: 'Open', nodeId: 'open' }
    const grouped = shown.map((row, i) => ({ ...row, view: { rank: 1 - i, sorted: false, group } }))
    const { runs, taken } = heldRows.plannedFor([{ list: 'closed', ids: ['one'], beside: { end: 'last' }, view }], [], () => grouped)
    expect(taken).toEqual([{ propertyId: 'status', blockIds: ['one'], value: '', refBlockId: null, group: { key: 'open', like: ['a', 'b'] } }])
    // Last as the view shows them: b, then a.
    expect(runs.get('closed')?.[0]?.above).toEqual(['a', 'b'])
    heldRows.keep('closed', runs.get('closed') ?? [])
    heldRows.swapped('a', 'node')
    expect(heldRows.runsOf('closed')[0]?.above).toEqual(['a', 'node', 'b'])
    heldRows.viewSet('closed')
  })

  it('go with the last page that shows the list', () => {
    const second = page('list')
    expect(heldRows.close(first)).toEqual([])
    expect(ids()).toEqual(['new'])
    expect(heldRows.close(second)).toEqual(['list'])
    expect(ids()).toEqual([])
  })

  it('are left out of the read of a page about to open, unless another page is open', () => {
    expect(heldRows.asOpened(() => heldRows.sent())).toEqual([])
    const second = page('other')
    expect(heldRows.asOpened(() => heldRows.sent())).toHaveLength(1)
    heldRows.close(second)
  })

  it('keep their place as another block: a clone made a wrapper, and back', () => {
    heldRows.swapped('new', 'wrapper')
    expect(ids()).toEqual(['new', 'wrapper'])
    heldRows.swapped('wrapper', 'new')
    expect(ids()).toEqual(['new', 'wrapper'])
  })
})
