// A shared node put on the row its link was pasted on: in the row's place,
// after it once something was written in it, and nowhere once it was emptied.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveRow, pastedLinkAt, putNodeAtRow, rowsWaitingFor, waitAtRow, type PastedLink } from './pasted-links.js'

const service = vi.hoisted(() => ({ getBlockRow: vi.fn(), pasteRows: vi.fn(), updateBlock: vi.fn() }))
const asClone = vi.hoisted(() => vi.fn())
vi.mock('./local-data-service.js', () => ({ localDataService: service }))
vi.mock('./history/index.js', () => ({ recordAddressAsClone: asClone }))
vi.mock('./data-version-bridge.js', () => ({ bridgeBump: vi.fn() }))

const ROOM = 'c'.repeat(64)
const NODE = { node: '7c000000-0000-4000-8000-000000000001' }
const TYPED = '[[https://pub.example/@ana/7c000000-0000-4000-8000-000000000001][@ana’s node]]'
const link = (over: Partial<PastedLink> = {}): PastedLink => ({
  blockId: 'row',
  typed: TYPED,
  room: ROOM,
  at: 0,
  refused: null,
  pasteHere: () => undefined,
  ...over,
})
const reads = (content: string) => service.getBlockRow.mockResolvedValue({ placement: { id: 'place' }, block: { content } })

beforeEach(() => {
  vi.resetAllMocks()
  service.pasteRows.mockResolvedValue({ rows: ['new'] })
  asClone.mockImplementation((_step: unknown, _at: unknown, place: () => Promise<boolean>) => place())
  waitAtRow(link())
})

describe('a node come to the row its link was pasted on', () => {
  it('takes the row’s place, and the row waits no longer', async () => {
    reads(TYPED)
    expect(rowsWaitingFor(ROOM)).toHaveLength(1)
    expect(await putNodeAtRow(link(), NODE, 'Trip plan')).toBe(true)
    expect(service.pasteRows).toHaveBeenCalledWith(expect.objectContaining({ target: { kind: 'replace', placementId: 'place' }, asClones: true }))
    expect(pastedLinkAt('row')).toBeNull()
  })

  it('comes after a row that was written in meanwhile', async () => {
    reads(`${TYPED} for Sunday`)
    expect(await putNodeAtRow(link(), NODE, 'Trip plan')).toBe(true)
    expect(service.pasteRows).toHaveBeenCalledWith(expect.objectContaining({ target: { kind: 'after', placementId: 'place' } }))
  })

  it('comes nowhere once the row was emptied or taken away', async () => {
    reads('')
    expect(await putNodeAtRow(link(), NODE, 'Trip plan')).toBe(false)
    service.getBlockRow.mockResolvedValue(null)
    expect(await putNodeAtRow(link(), NODE, 'Trip plan')).toBe(false)
    expect(service.pasteRows).not.toHaveBeenCalled()
  })

  it('is a link to the node where it can’t stand', async () => {
    reads(TYPED)
    asClone.mockResolvedValue(false)
    expect(await putNodeAtRow(link(), NODE, 'Trip plan')).toBe(true)
    expect(service.updateBlock).toHaveBeenCalledWith('row', `[[id:${NODE.node}][Trip plan]]`, null)
  })

  it('leaves a row the person gave up on', () => {
    leaveRow('row')
    expect(rowsWaitingFor(ROOM)).toEqual([])
  })
})
