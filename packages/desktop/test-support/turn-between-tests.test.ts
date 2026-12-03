// The event loop turns between two tests (`turn-between-tests.ts`,
// macedotavares/aleph-backlog#1268): what the first test leaves queued for
// the loop has run when the second starts.
import { describe, expect, it } from 'vitest'

describe('between two tests', () => {
  let turned = false

  it('a test leaves work queued for the loop', () => {
    setImmediate(() => {
      turned = true
    })
    expect(turned).toBe(false)
  })

  it('and the loop has turned before the next one starts', () => {
    expect(turned).toBe(true)
  })
})
