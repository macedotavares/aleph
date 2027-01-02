// The first Enter in a shared row of a fresh pair binds its new row in the first frame, as any other Enter does
// (macedotavares/aleph-backlog#2239). Enter is timed from the key to the frame that shows the new row's editor
// focused and the frame that shows it bound to the window's copy of the node (`pressEnter`, frames counted with
// requestAnimationFrame from a capture listener on the key; frame 1 is the frame after the key).
//
// Before #2349, what a row made under a block takes was read only once the caret had settled for 60 ms, so a first
// Enter soon after the caret landed went the main process's way: the new row showed in frame 2 or 3, and its editor
// bound only when the node's document came back from the main process, once 66 ms after the key. Each press here
// follows its click at once, the case that read races. A private row's first Enter in a fresh window is held to the
// first frame by `at-key.spec.ts` ("Enter within 20 ms of the click into a row").
//
// A timing: run it on the Mac alone, under the measuring lock while another run measures (docs/testing.md), with
// `--workers=1`. Every name and every row is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { CALL, FERRY, pressEnter, rowEditor, withPair, type TimedEnter } from './shared-node-support.js'

/** Presses Enter at the end of `row` straight after the click that puts the caret there, and times it. */
async function enterAfterClick(page: Page, row: string): Promise<TimedEnter> {
  const editor = rowEditor(page, row)
  const box = await editor.boundingBox()
  if (box === null) throw new Error('the row has no box')
  // The click lands past the text's end, so the caret stands at its end.
  return pressEnter(page, row, true, () => editor.click({ position: { x: box.width - 2, y: box.height / 2 } }))
}

test.describe('the first Enter in a shared row', () => {
  test.describe.configure({ timeout: 240_000 })

  test('in a fresh pair, Enter straight after the click at a shared row’s end binds its new row in the first frame in both apps, on the first press and the second', async () => {
    await withPair(async ({ a, b }) => {
      const presses: Array<[string, TimedEnter]> = [
        ['Ana’s first Enter', await enterAfterClick(a, FERRY)],
        ['Bea’s first Enter', await enterAfterClick(b, CALL)],
        ['Ana’s second Enter', await enterAfterClick(a, CALL)],
        ['Bea’s second Enter', await enterAfterClick(b, FERRY)],
      ]
      for (const [what, enter] of presses) {
        expect(enter.focused, `${what}: the frame its new row is focused in`).toBe(1)
        expect(enter.frames, `${what}: the frame its new row is bound in`).toBe(1)
      }
    })
  })
})
