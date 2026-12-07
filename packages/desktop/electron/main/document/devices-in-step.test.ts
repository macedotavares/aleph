// Whether a device has taken every log it has heard of (backlog #1353): Clean up and the Storage list ask it,
// because an index that lags the folder names no file another device attached.

import { describe, expect, it } from 'vitest'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { updateBlock } from '../services/block-edits.js'
import { exchange, settled, withDevices } from '../../../test-support/devices.js'

describe('a device in step (#1353)', () => {
  it('is in step with no log of another device unheard, out of step while one waits, and in step again once taken', async () => {
    await withDevices((a, b) => {
      expect(b.doc.inStep()).toBe(true)
      updateBlock(a.ctx, HOME_BLOCK_ID, 'Written on a', null)
      settled(a)
      // a's log is in the folder and b has not read it.
      expect(b.doc.inStep()).toBe(false)
      exchange([a, b])
      expect(b.doc.inStep()).toBe(true)
      expect(a.doc.inStep()).toBe(true)
    })
  })

  it('is not in step once closed', async () => {
    await withDevices((a) => {
      a.doc.close()
      expect(a.doc.inStep()).toBe(false)
    })
  })
})
