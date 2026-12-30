// Repeat of a tag reaches the rows the toolbar's Add tag does (backlog
// #2177): a value row takes none. Every example is invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { effectiveKeys } from '../lib/keymap.js'
import { rememberAction } from '../lib/last-action.js'
import type { KnownRow } from '../lib/visible-rows.js'
import { localDataService } from '../services/local-data-service.js'
import { mockedMethod } from '../../test-support/mocked-method.js'
import { useRepeatLast } from './useRepeatLast.js'

const row = (key: string, blockId: string, extra: Partial<KnownRow> = {}) =>
  ({ key, blockId, placementId: key, propertyValueId: null, el: null, parent: null, ...extra }) as KnownRow

const ROWS = [row('a', 'soup'), row('value:v1', 'grandmother', { placementId: null, propertyValueId: 'v1' })]

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { searchTags: vi.fn(), addTagToBlocks: vi.fn() },
}))
vi.mock('../services/history/index.js', () => ({
  historyStore: { batch: (_name: string, work: () => unknown) => work() },
  recordMovePlacement: vi.fn(),
}))
vi.mock('../contexts/DataVersion.js', () => ({ useDataVersion: () => ({ bump: () => {} }) }))
vi.mock('../contexts/OutlinerContext.js', () => ({
  useOutlinerContext: () => ({ rows: { known: () => ROWS, rowAt: () => null, visible: () => [] } }),
}))
vi.mock('../contexts/SelectionContext.js', () => ({
  useSelectionContext: () => ({ selectedIds: new Set(['a', 'value:v1']), clear: () => {} }),
}))

mockedMethod(localDataService, 'searchTags').mockResolvedValue(['season'])
const add = mockedMethod(localDataService, 'addTagToBlocks')
add.mockResolvedValue([])

afterEach(cleanup)

describe('Repeat of a tag on a selection', () => {
  it('leaves a value row out', async () => {
    renderHook(() => {
      useRepeatLast({ current: document.body as HTMLDivElement })
    })
    rememberAction({ kind: 'tag', tag: 'season' })
    // The default key, Mod+Shift+Y, on either system's modifier.
    const mac = effectiveKeys('row.repeat') !== undefined && navigator.platform.includes('Mac')
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', code: 'KeyY', shiftKey: true, metaKey: mac, ctrlKey: !mac, bubbles: true }))
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(add.mock.calls).toEqual([['season', ['soup']]])
  })
})
