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
// A row made under a shared node takes nothing from tags (rule 35, #2409), so the window knows it without the read
// (macedotavares/aleph-backlog#2447): the second case holds that read unanswered in Bea's app, and every gesture that
// makes a row in the node still makes it at the key, with one call to the main process. Enter, Shift+Enter and the +
// row focus and bind their new row in frame 1; Cmd+D binds its copy in the frame it focuses it; a paste of lines is
// held to the key's path alone. Before, each of them went the main process's way: Enter's new row in frame 3,
// Shift+Enter's and Cmd+D's in frame 2. Tab and Shift+Tab read no such answer: they are timed beside them.
//
// A timing: run it on the Mac alone, under the measuring lock while another run measures (docs/testing.md), with
// `--workers=1`. Every name and every row is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { CALL, FERRY, MAIN, PACK, pressEnter, rowEditor, timeGesture, withPair, type Gesture, type TimedEnter } from './shared-node-support.js'
import { invokedCalls, tapInvokes } from './workspace.js'

/** The main process's writes a gesture can make: its one call at the key, or its own way's. */
const WRITES = ['apply_outline_edit', 'create_block', 'paste_rows', 'duplicate_rows']

/** Clicks past the end of `row`'s text, so the caret stands at its end. */
async function clickEnd(page: Page, row: string): Promise<void> {
  const editor = rowEditor(page, row)
  const box = await editor.boundingBox()
  if (box === null) throw new Error('the row has no box')
  await editor.click({ position: { x: box.width - 2, y: box.height / 2 } })
}

/** `keys` pressed at the end of `row` straight after the click that puts the caret there, timed from the key `on`. */
const afterClick = (page: Page, row: string, what: string, on: string, keys: string, same = false): Gesture => ({
  what,
  on,
  same,
  act: async () => {
    await clickEnd(page, row)
    await page.keyboard.press(keys)
  },
})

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

  test('with what a row made there takes never read, each gesture that makes a row in a shared node makes it at the key, its new row bound as it is focused', async () => {
    await withPair(async ({ b, wb }) => {
      // Bea's app never hears what a row made under a block takes, from here on: every read of it is held. Each
      // gesture's frames and calls are checked softly, so one run reports them all.
      await tapInvokes(wb.app, 'held', { record: ['made_under', ...WRITES], delay: { channels: ['made_under'], ms: 600_000 } })
      const made = new Map<string, TimedEnter>()
      /** Times the gesture and checks its calls: one, at the key. A gesture that puts the caret in no new row is a failure, and the run goes on. */
      const timed = async (from: string, gesture: Gesture): Promise<void> => {
        // The tap keeps one list from its start: the gesture's calls are those after the ones it held before.
        const before = (await invokedCalls(wb.app, 'held')).length
        const row = await timeGesture(b, from, gesture).catch((e: unknown) => {
          expect.soft(String(e), `${gesture.what}: a row made takes the caret`).toBe('')
          return null
        })
        await b.waitForTimeout(1000)
        const writes = (await invokedCalls(wb.app, 'held'))
          .slice(before)
          .map((c) => c.channel)
          .filter((c) => WRITES.includes(c))
        expect.soft(writes, `${gesture.what}: its calls to the main process`).toEqual(['apply_outline_edit'])
        if (row !== null) made.set(gesture.what, row)
      }
      const inFirstFrame = (what: string) => {
        expect.soft(made.get(what)?.focused, `${what}: the frame its new row is focused in`).toBe(1)
        expect.soft(made.get(what)?.frames, `${what}: the frame its new row is bound in`).toBe(1)
      }

      await timed(CALL, afterClick(b, CALL, 'Enter at a shared row’s end', 'Enter', 'Enter'))
      inFirstFrame('Enter at a shared row’s end')
      await b.keyboard.type('Bring the map')
      await timed(FERRY, afterClick(b, FERRY, 'Shift+Enter at a shared row’s end', 'Enter', 'Shift+Enter'))
      inFirstFrame('Shift+Enter at a shared row’s end')
      await b.keyboard.type('Check the times')
      const add = b.locator(`${MAIN} .outline-item-add-row`).last()
      await timed(CALL, { what: 'the + row of a shared page', on: 'mouse', act: () => add.click() })
      inFirstFrame('the + row of a shared page')
      await b.keyboard.type('Buy the tickets')

      // A Duplicate puts the caret in its copy a frame after the copy shows, in any row (`landAtKey` waits a frame for
      // the row it may replace), so in frame 2 or 3: here it is held to the key's path and its copy bound as it is focused.
      await timed(CALL, afterClick(b, CALL, 'Cmd+D in a shared row', 'd', 'ControlOrMeta+d'))
      const copy = made.get('Cmd+D in a shared row')
      expect.soft(copy?.frames, 'Cmd+D: the frame its copy is bound in, the one it is focused in').toBe(copy?.focused)

      // A paste of lines goes the key's way too, and is held to it alone: the main process refuses a paste of lines in a
      // shared node whichever way it comes (filed with #2447's report), so its new row doesn't stay.
      await wb.app.evaluate(({ clipboard }, text) => clipboard.writeText(text), 'and sun cream\nBuy a map')
      await timed(PACK, afterClick(b, PACK, 'a paste of two lines at a shared row’s end', 'v', 'ControlOrMeta+v'))

      // Tab and Shift+Tab move a row, and read no answer about a row made: the row is drawn anew under its new parent, bound.
      const tab = await timeGesture(b, CALL, afterClick(b, CALL, 'Tab at a shared row’s end', 'Tab', 'Tab', true))
      const back = await timeGesture(b, CALL, { what: 'Shift+Tab in a shared row', on: 'Tab', same: true, act: () => b.keyboard.press('Shift+Tab') })
      for (const [what, moved] of [
        ['Tab', tab],
        ['Shift+Tab', back],
      ] as const) {
        expect.soft(moved.focused, `${what}: the frame its row is focused in`).toBe(1)
        expect.soft(moved.frames, `${what}: the frame its row is bound in`).toBe(1)
      }
    })
  })
})
