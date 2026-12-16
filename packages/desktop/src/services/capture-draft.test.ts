// Quick capture's draft (docs/plans/capture-draft.md): the window answers
// the calls about the draft from the draft, before the main process, and the
// data service above it runs as for any row: a checkbox or a tag set on the
// draft refreshes the row's topics (the checkbox showed only after the
// window opened again, 2026-10-11).

import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { newCaptureDraft, type BlockTag } from '@aleph/shared'
import { answerForDraft, captureDraft, draftRow, installCaptureDraft } from './capture-draft.js'
import { setBumpBridge } from './data-version-bridge.js'
import { rawLocalDataService } from './local-data-service.js'

let bumped: string[] = []
beforeAll(() => {
  installCaptureDraft()
  setBumpBridge({ bump: (topics) => { bumped.push(...(topics ?? ['*'])) }, hear: () => {}, notify: () => {}, landEdit: () => null, settleEdit: () => {}, editRows: () => undefined, shownList: () => undefined })
})
afterEach(() => {
  captureDraft.set(null)
  bumped = []
})

describe("quick capture's draft", () => {
  it('answers for the draft from the draft', async () => {
    captureDraft.set(newCaptureDraft('d1', 0))
    await rawLocalDataService.updateBlock('d1', 'almoço com', null)
    await rawLocalDataService.addTag('d1', 'reunião')
    await rawLocalDataService.setBlockNote('d1', 'at noon')
    await rawLocalDataService.setTaskState('d1', 'todo')
    expect(captureDraft.get()).toMatchObject({ content: 'almoço com', tags: ['reunião'], note: 'at noon', task: 'todo' })
    const block = await rawLocalDataService.getBlock('d1')
    expect(block).toMatchObject({ content: 'almoço com', task: 'todo' })
    expect((await rawLocalDataService.getBlockTags('d1')).map((t: BlockTag) => t.tag)).toEqual(['reunião'])
    expect(await rawLocalDataService.getBlockProperties('d1')).toEqual([])
    await rawLocalDataService.removeTag('d1', 'reunião')
    expect(captureDraft.get()?.tags).toEqual([])
  })

  it("refreshes the row's topics after a write, as for any row", async () => {
    captureDraft.set(newCaptureDraft('d1', 0))
    await rawLocalDataService.setTaskState('d1', 'todo')
    expect(bumped).toContain('block:d1')
    bumped = []
    await rawLocalDataService.addTag('d1', 'idea')
    expect(bumped).toEqual(expect.arrayContaining(['tags:d1', 'block:d1']))
  })

  it("leaves another block's calls to the main process", () => {
    captureDraft.set(newCaptureDraft('d1', 0))
    expect(answerForDraft('get_block', { id: 'b2' })).toBeUndefined()
    expect(answerForDraft('get_children_of', { parentIds: ['b2', 'd1'] })).toBeUndefined()
    expect(answerForDraft('search_blocks', { query: 'x' })).toBeUndefined()
  })

  it('refuses a call about the draft it has no answer for, and answers nothing with no draft', async () => {
    captureDraft.set(newCaptureDraft('d1', 0))
    await expect(answerForDraft('move_placement', { placementId: 'd1' })).rejects.toThrow(/NotFound/)
    captureDraft.set(null)
    expect(answerForDraft('get_block', { id: 'd1' })).toBeUndefined()
  })

  it('shows the draft as one row of its own, under nothing, with its text, tags and checkbox', () => {
    const row = draftRow({ ...newCaptureDraft('d1', 5_000), content: 'almoço com', note: 'at noon', tags: ['reunião'], task: 'todo' })
    expect(row.block).toEqual({ id: 'd1', content: 'almoço com', type: null, kind: null, createdAt: 5_000, updatedAt: 5_000, note: 'at noon', task: 'todo' })
    expect(row.placement).toMatchObject({ id: 'd1', blockId: 'd1', parentId: null, createdAt: 5_000 })
    expect(row.placementCount).toBe(1)
    expect(row.tags).toEqual(['reunião'])
    expect(row.isClone).toBe(false)
  })

  it('leaves the checkbox off the row when the draft has none', () => {
    const row = draftRow(newCaptureDraft('d1', 0))
    expect('task' in row.block).toBe(false)
    expect(row.tags).toEqual([])
  })
})

