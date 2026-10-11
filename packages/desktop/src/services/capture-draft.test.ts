// Quick capture's draft (docs/plans/capture-draft.md): the window's data
// service answers for the draft from the draft, and passes every other call
// through to the main process.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { newCaptureDraft, type BlockWithPlacement } from '@aleph/shared'
import type { LocalDataService } from './local-data-service.js'
import { captureDraft, withCaptureDraft } from './capture-draft.js'

const other: BlockWithPlacement[] = []
function service() {
  const inner = {
    getBlock: vi.fn(async (id: string) => ({ id, content: 'elsewhere' })),
    updateBlock: vi.fn(async () => ({})),
    addTag: vi.fn(async () => ({ tagBlockCreated: null, seeded: [] })),
    getChildrenOf: vi.fn(async (ids: string[]) => ids.map(() => other)),
    searchBlocks: vi.fn(async () => []),
  }
  return { inner, draft: withCaptureDraft(inner as unknown as LocalDataService) }
}

afterEach(() => captureDraft.set(null))

describe("the capture window's data service", () => {
  it('answers for the draft from the draft', async () => {
    const { inner, draft } = service()
    captureDraft.set(newCaptureDraft('d1', 0))
    await draft.updateBlock('d1', 'almoço com', null)
    await draft.addTag('d1', 'reunião')
    await draft.setBlockNote('d1', 'at noon')
    await draft.setTaskState('d1', 'todo')
    expect(captureDraft.get()).toMatchObject({ content: 'almoço com', tags: ['reunião'], note: 'at noon', task: 'todo' })
    expect((await draft.getBlock('d1')).content).toBe('almoço com')
    expect((await draft.getBlockTags('d1')).map((t) => t.tag)).toEqual(['reunião'])
    expect(await draft.getBlockProperties('d1')).toEqual([])
    await draft.removeTag('d1', 'reunião')
    expect(captureDraft.get()?.tags).toEqual([])
    expect(inner.updateBlock).not.toHaveBeenCalled()
    expect(inner.addTag).not.toHaveBeenCalled()
  })

  it('passes every other call through', async () => {
    const { inner, draft } = service()
    captureDraft.set(newCaptureDraft('d1', 0))
    expect((await draft.getBlock('b2')).content).toBe('elsewhere')
    await draft.addTag('b2', 'idea')
    expect(inner.addTag).toHaveBeenCalledWith('b2', 'idea')
    await draft.searchBlocks('x')
    expect(inner.searchBlocks).toHaveBeenCalledWith('x')
  })

  it("lists no children for the draft among others' children", async () => {
    const { inner, draft } = service()
    captureDraft.set(newCaptureDraft('d1', 0))
    expect(await draft.getChildrenOf(['b2', 'd1', 'b3'])).toEqual([other, [], other])
    expect(inner.getChildrenOf).toHaveBeenCalledWith(['b2', 'b3'])
  })

  it('passes everything through with no draft', async () => {
    const { inner, draft } = service()
    await draft.getBlock('d1')
    expect(inner.getBlock).toHaveBeenCalledWith('d1')
  })
})
