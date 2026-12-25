// Removing a field's value takes one path, whatever the window has read of it
// (backlog #2000). A value's row can ask for a value the read of its fields
// doesn't hold yet: one set a moment ago, or by another computer. Before, the
// hook and the rows' selection removed such a value bare, with no undo step
// and no rule for its node, so a node the field alone held, with rows, was
// left with no place, and the next open dropped it with its rows.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { present, type FieldAddress } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { historyStore } from '../services/history/history-store.js'
import { setRawForRecord } from '../services/history/record.js'
import { recordingService } from '../../test-support/recording-service.js'
import { useBlockProperties } from './useBlockProperties.js'

const FIELD: FieldAddress = { id: 'row', blockId: 'holder', propertyId: 'prop' }

// The read holds no value yet: the one removed was set after it.
vi.mock('../services/local-data-service.js', () => {
  const read = { getBlockProperties: () => Promise.resolve([]) }
  return { localDataService: read, rawLocalDataService: read }
})

afterEach(() => {
  historyStore.clear()
})

function setup() {
  // The main process, as the recorded removal and the undo reach it.
  const main = recordingService((method) => {
    if (method === 'removePropertyValue') return { removed: { field: FIELD, value: 'Wren', refBlockId: 'node' }, trashed: 'node' }
    if (method === 'restoreRemovedValue') return { id: 'back' }
    return undefined
  })
  setRawForRecord(main.service)
  historyStore.setRawService(main.service)
  let hook: ReturnType<typeof useBlockProperties> | null = null
  function Probe() {
    hook = useBlockProperties('holder')
    return null
  }
  render(
    <DataVersionProvider>
      <Probe />
    </DataVersionProvider>,
  )
  return { hook: () => present(hook), calls: main.calls }
}

describe('a value removed that the read of its fields lacks', () => {
  it('goes by the user’s rule for its node, and the undo writes it back with its node out of the Trash', async () => {
    const { hook, calls } = setup()
    await act(async () => {
      await hook().removeValue('unread', 'row')
    })
    expect(calls).toEqual([{ method: 'removePropertyValue', args: ['unread', true] }])
    await act(async () => {
      await historyStore.undo()
    })
    expect(calls.slice(1)).toEqual([{ method: 'restoreRemovedValue', args: [FIELD, 'Wren', 'node', 'node'] }])
  })
})

/** The source files under `dir`, tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => join(dir, f))
}

describe('every removal of a value in the window', () => {
  it('goes through the recorded removal: no component or hook calls the bare one', () => {
    const src = join(import.meta.dirname, '..')
    const bare = [...sources(join(src, 'components')), ...sources(join(src, 'hooks'))].filter((f) => readFileSync(f, 'utf8').includes('.removePropertyValue('))
    expect(bare.map((f) => f.slice(src.length + 1))).toEqual([])
  })
})
