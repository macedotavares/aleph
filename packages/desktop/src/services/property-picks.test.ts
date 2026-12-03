// A value picked for a field with fixed options (test audit RB10,
// docs/plans/select-property-picker.md): a pick is one undo step back to the
// pick before, a pick of a name typed there made in the same step, and typing on a
// pick is no step. The data service and the history are stand-ins that record
// what they were called with.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '@aleph/shared'
import {
  addOptionAndPick,
  createNodeAndPick,
  createTaggedAndPick,
  draftOverPick,
  isMadeEmpty,
  isOptionName,
  optionNamedBy,
  pickValue,
  restoreValue,
  tagAndPick,
} from './property-picks.js'

const mocks = vi.hoisted(() => ({
  rebind: vi.fn(),
  batch: vi.fn(),
  raw: { createBlock: vi.fn(), rebindPropertyValueRef: vi.fn() },
  local: { getOptionsContainer: vi.fn(), getChildren: vi.fn(), createBlock: vi.fn(), addTag: vi.fn() },
  resolve: vi.fn(),
}))
vi.mock('./history/index.js', () => ({ historyStore: { batch: mocks.batch }, recordRebindPropertyValueRef: mocks.rebind }))
vi.mock('./local-data-service.js', () => ({ localDataService: mocks.local, rawLocalDataService: mocks.raw }))
vi.mock('../lib/property-options.js', () => ({ resolveOptions: mocks.resolve }))

const block = (id: string, content = id): Block => ({ id, content, createdAt: 0, updatedAt: 0 }) as unknown as Block
const made = (id: string, content = id) => ({ block: block(id, content), placement: { position: 'a0' } })

beforeEach(() => {
  for (const m of [
    mocks.rebind,
    mocks.batch,
    mocks.raw.createBlock,
    mocks.raw.rebindPropertyValueRef,
    mocks.local.getOptionsContainer,
    mocks.local.getChildren,
    mocks.local.createBlock,
    mocks.local.addTag,
    mocks.resolve,
  ])
    m.mockReset()
  mocks.batch.mockImplementation(async (_label: string, run: () => Promise<void>) => {
    await run()
  })
})

describe('a pick', () => {
  it('rebinds the value onto the option as one step back to the pick before', async () => {
    await pickValue('v1', { id: 'old', label: 'Old' }, block('opt', 'Option'), 'entered')
    expect(mocks.rebind).toHaveBeenCalledWith('v1', 'old', 'Old', 'opt', 'Option', 'entered')
  })

  it('with no pick before makes an empty block for an undo to land on, and remembers it', async () => {
    mocks.raw.createBlock.mockResolvedValue(made('empty', ''))
    await pickValue('v1', undefined, block('opt', 'Option'))
    expect(mocks.raw.createBlock).toHaveBeenCalledWith('', null, null, expect.any(String))
    expect(mocks.rebind).toHaveBeenCalledWith('v1', 'empty', '', 'opt', 'Option', null)
    expect(isMadeEmpty('empty')).toBe(true)
    expect(isMadeEmpty('opt')).toBe(false)
  })
})

describe('a name picked in a cell', () => {
  it('is added at the end of the options and picked in one step', async () => {
    mocks.local.getOptionsContainer.mockResolvedValue('options')
    mocks.local.getChildren.mockResolvedValue([{ placement: { position: 'a0' } }, { placement: { position: 'a1' } }])
    mocks.local.createBlock.mockResolvedValue(made('new', 'Maybe'))
    expect(await addOptionAndPick('v1', 'def', 'Maybe', { id: 'old', label: 'Old' })).toBe(true)
    expect(mocks.batch).toHaveBeenCalledWith('add-option', expect.any(Function), 'v1')
    const [text, , parent, position] = mocks.local.createBlock.mock.calls[0] as [string, null, string, string]
    expect([text, parent]).toEqual(['Maybe', 'options'])
    expect(position > 'a1').toBe(true)
    expect(mocks.rebind).toHaveBeenCalledWith('v1', 'old', 'Old', 'new', 'Maybe', null)
  })

  it('is refused when the definition has no Options', async () => {
    mocks.local.getOptionsContainer.mockResolvedValue(null)
    expect(await addOptionAndPick('v1', 'def', 'Maybe', undefined)).toBe(false)
    expect(mocks.batch).not.toHaveBeenCalled()
  })

  it('makes a node carrying the tag and picks it in one step', async () => {
    mocks.local.createBlock.mockResolvedValue(made('node', 'Ana'))
    await createTaggedAndPick('v1', 'person', 'Ana', { id: 'old', label: 'Old' })
    expect(mocks.batch).toHaveBeenCalledWith('new-tagged-value', expect.any(Function), 'v1')
    expect(mocks.local.addTag).toHaveBeenCalledWith('node', 'person')
    expect(mocks.rebind).toHaveBeenCalledWith('v1', 'old', 'Old', 'node', 'Ana', null)
  })

  it('gives a node outside the results the tag and picks it in one step', async () => {
    await tagAndPick('v1', 'person', block('n', 'Ana'), { id: 'old', label: 'Old' })
    expect(mocks.batch).toHaveBeenCalledWith('tag-and-pick-value', expect.any(Function), 'v1')
    expect(mocks.local.addTag).toHaveBeenCalledWith('n', 'person')
    expect(mocks.rebind).toHaveBeenCalledWith('v1', 'old', 'Old', 'n', 'Ana', null)
  })

  it('makes a plain node, filed nowhere, and picks it in one step', async () => {
    mocks.local.createBlock.mockResolvedValue(made('node', 'Ana'))
    mocks.raw.createBlock.mockResolvedValue(made('empty', ''))
    await createNodeAndPick('v1', 'Ana', undefined)
    expect(mocks.batch).toHaveBeenCalledWith('new-node-value', expect.any(Function), 'v1')
    expect(mocks.local.addTag).not.toHaveBeenCalled()
  })
})

describe('typing on a pick', () => {
  it('starts over with a draft bound to the value outside history', async () => {
    mocks.raw.createBlock.mockResolvedValue(made('draft', 'x'))
    expect((await draftOverPick('v1', 'x')).id).toBe('draft')
    expect(mocks.raw.createBlock).toHaveBeenCalledWith('x', null, null, expect.any(String))
    expect(mocks.raw.rebindPropertyValueRef).toHaveBeenCalledWith('v1', 'draft', 'x')
    expect(mocks.rebind).not.toHaveBeenCalled()
  })

  it('puts back what the value held, outside history', async () => {
    await restoreValue('v1', { id: 'old', label: 'Old' })
    expect(mocks.raw.rebindPropertyValueRef).toHaveBeenCalledWith('v1', 'old', 'Old')
    expect(mocks.rebind).not.toHaveBeenCalled()
  })
})

describe('the option a finished edit names', () => {
  const options = [{ block: { block: block('o1', 'Low') } }, { block: { block: block('o2', 'High') } }, { block: { block: block('o3', '') } }]
  beforeEach(() => mocks.resolve.mockResolvedValue(options))

  it('is the one a link points at', async () => {
    expect((await optionNamedBy('def', 'free', 'fixed', '[[id:o2][High]]'))?.id).toBe('o2')
    expect(await optionNamedBy('def', 'free', 'fixed', '[[id:other][High]]')).toBeNull()
  })

  it('is the one its name is typed out as, whatever the case', async () => {
    expect((await optionNamedBy('def', 'free', 'fixed', '  high '))?.id).toBe('o2')
    expect(await optionNamedBy('def', 'free', 'fixed', 'medium')).toBeNull()
    expect(await optionNamedBy('def', 'free', 'fixed', '   ')).toBeNull()
  })

  it('is told apart from a name that is no option', () => {
    expect(isOptionName([block('o1', 'Low')], ' LOW')).toBe(true)
    expect(isOptionName([block('o1', 'Low')], 'High')).toBe(false)
  })
})
