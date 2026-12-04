// Aleph's own rows read back from the clipboard (`readRowsClipboardPayload`):
// the renderer and the main process read them with the one reader.

import { describe, expect, it } from 'vitest'
import { readRowsClipboardPayload, ROWS_CLIPBOARD_VERSION, type RowsClipboardPayload } from './rows-clipboard.js'

const PAYLOAD: RowsClipboardPayload = {
  version: ROWS_CLIPBOARD_VERSION,
  workspace: 'w1',
  mode: 'copy',
  org: '* Pack the tent\n',
  rows: [{ placementId: 'p1', blockId: 'b1', clone: false }],
  placements: ['p1'],
}

describe("reading Aleph's rows from the clipboard", () => {
  it('reads a payload of this version whole', () => {
    expect(readRowsClipboardPayload(JSON.stringify(PAYLOAD))).toEqual(PAYLOAD)
  })

  it('reads nothing from an empty flavour, text that is no JSON, another version, or rows with no org text', () => {
    expect(readRowsClipboardPayload(null)).toBeNull()
    expect(readRowsClipboardPayload('')).toBeNull()
    expect(readRowsClipboardPayload('* Pack the tent')).toBeNull()
    expect(readRowsClipboardPayload(JSON.stringify({ ...PAYLOAD, version: ROWS_CLIPBOARD_VERSION + 1 }))).toBeNull()
    expect(readRowsClipboardPayload(JSON.stringify({ ...PAYLOAD, org: 3 }))).toBeNull()
    expect(readRowsClipboardPayload('null')).toBeNull()
  })
})
