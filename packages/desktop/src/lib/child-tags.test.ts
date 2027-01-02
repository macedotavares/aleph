// What a row made under a block takes, as the window knows it (backlog
// #2447): under a block of a shared node a row takes nothing from tags (rule
// 35, #2409), so the window answers that without the read, and Enter there
// makes its row at the key however soon it follows the click. Before, the
// answer waited for the read (`made_under`), and an Enter that came first went
// the main process's way, its new row bound frames after the key. A workspace
// that shares nothing asks the window's copies nothing.

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MemberRole } from '@aleph/shared'
import { madeUnderKnown, readMadeUnder } from './child-tags.js'

const { madeUnder, roles, inNodeNow } = vi.hoisted(() => ({
  madeUnder: vi.fn((ids: string[]) => Promise.resolve(Object.fromEntries(ids.map((id) => [id, null])))),
  roles: { current: new Map<string, MemberRole>() },
  inNodeNow: vi.fn((_id: string) => false),
}))

vi.mock('../services/local-data-service.js', () => ({ localDataService: { madeUnder } }))
vi.mock('../services/shared-nodes.js', () => ({ windowSharedNodes: () => ({ roles: () => roles.current }) }))
vi.mock('../services/shared-replica.js', () => ({ windowReplica: () => ({ inNodeNow }) }))

/** "Trip plan", shared, with its row "Book the ferry"; "Garden jobs", a private block. */
const TRIP = 'trip-plan'
const FERRY = 'book-the-ferry'
const GARDEN = 'garden-jobs'

afterEach(() => {
  roles.current = new Map()
  inNodeNow.mockReset()
  inNodeNow.mockImplementation(() => false)
  madeUnder.mockClear()
})

describe('what a row made under a block takes', () => {
  it('in a shared node, is nothing before any read, and the read is not asked', () => {
    roles.current = new Map([[TRIP, 'edit']])
    inNodeNow.mockImplementation((id) => id === TRIP || id === FERRY)
    expect(madeUnderKnown(TRIP)).toBeNull()
    expect(madeUnderKnown(FERRY)).toBeNull()
    readMadeUnder([TRIP, FERRY, GARDEN])
    expect(madeUnder).toHaveBeenCalledTimes(1)
    expect(madeUnder).toHaveBeenCalledWith([GARDEN])
  })

  it('outside one, waits for the read, and a workspace that shares nothing asks the copies nothing', async () => {
    expect(madeUnderKnown('call-the-office')).toBeUndefined()
    readMadeUnder(['call-the-office'])
    expect(madeUnder).toHaveBeenCalledWith(['call-the-office'])
    await vi.waitFor(() => {
      expect(madeUnderKnown('call-the-office')).toBeNull()
    })
    expect(inNodeNow).not.toHaveBeenCalled()
  })
})
