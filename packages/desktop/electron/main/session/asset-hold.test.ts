// When this computer may tell which attachments nothing names (backlog #1353): only the one that writes
// the folder's files, in step with the others, and not apart from the workspace's document.

import { describe, expect, it } from 'vitest'
import { assetHold } from './asset-hold.js'

const doc = (inStep: boolean) => ({ inStep: () => inStep })

describe('assetHold', () => {
  it('holds nothing for the writer in step', () => {
    expect(assetHold({ writing: true, apart: false }, doc(true))).toBeNull()
    expect(assetHold({ writing: true, apart: false }, null)).toBeNull()
  })

  it('holds a computer that does not write the files', () => {
    expect(assetHold({ writing: false, apart: false }, doc(true))).toBe('not-writer')
    expect(assetHold({ writing: false, apart: true }, doc(false))).toBe('not-writer')
  })

  it('holds the writer while it has logs to take, or while its document is apart', () => {
    expect(assetHold({ writing: true, apart: false }, doc(false))).toBe('not-in-step')
    expect(assetHold({ writing: true, apart: true }, doc(true))).toBe('not-in-step')
  })
})
