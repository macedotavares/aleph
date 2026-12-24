// Cmd+Shift+Backspace and the row menu's Delete take a row nothing else
// holds at the key (#1951): the first frame after the key or the click shows
// the row gone and the caret on the stop above, as ↑ finds it, at its end.
// That stop is the row above's text, a pill row's right slot, or the title of
// a hoisted node, as Backspace on an empty row lands it (#1941). The caret
// went up a frame after the main process's answer, and only to a row with an
// editor, so a pill or the title above waited for the focus keeper.

import { expect, test } from '@playwright/test'
import { caretAtEnd, firstFrameAndAfter, firstFrameAndAfterClick, focusMark, editorOf, readCaret, withHome, withPills } from './at-key-frames.js'

const DELETE_KEY = 'ControlOrMeta+Shift+Backspace'

/** The rows' texts in a `readCaret` read, the caret's and the focus's marks left out. */
const texts = (lines: string[]) => lines.map((l) => l.replace(/ \[(caret \d+ of \d+|pill \w*)\]$/, '').trim())

test.describe('a row deleted at its key', () => {
  test('Cmd+Shift+Backspace takes the row, the caret at the end of the row above in the same frame', async () => {
    await withHome(async (page) => {
      await caretAtEnd(page, 'Delta')
      const gone = await firstFrameAndAfter(page, DELETE_KEY, readCaret)
      expect(texts(gone.first)).not.toContain('Delta')
      expect(gone.first.filter(focusMark)).toEqual(['Charlie [caret 7 of 7]'])
      expect(gone.after).toEqual(gone.first)
    })
  })

  test('Cmd+Shift+Backspace under a pill takes the row, the pill at its right slot in the same frame', async () => {
    await withPills('Alpha', async (page) => {
      await caretAtEnd(page, 'Alpha')
      const gone = await firstFrameAndAfter(page, DELETE_KEY, readCaret)
      expect(texts(gone.first)).not.toContain('Alpha')
      expect(gone.first.filter(focusMark)).toEqual(['Pinned [pill caretRight]'])
      expect(gone.after).toEqual(gone.first)
    })
  })

  test('Cmd+Shift+Backspace on the first row under the title takes the row, the title at its end in the same frame', async () => {
    await withHome(async (page) => {
      await caretAtEnd(page, 'Bravo')
      await page.keyboard.press('ControlOrMeta+.')
      await expect(page.locator('.hoist-title')).toHaveText(['Bravo'])
      await caretAtEnd(page, 'b1')
      const gone = await firstFrameAndAfter(page, DELETE_KEY, readCaret)
      expect(texts(gone.first)).not.toContain('b1')
      expect(gone.first.filter(focusMark)).toEqual(['title Bravo [caret 5 of 5]'])
      expect(gone.after).toEqual(gone.first)
    })
  })

  test("the row menu's Delete takes the row, the caret at the end of the row above in the same frame", async () => {
    await withHome(async (page) => {
      await editorOf(page, 'Delta').click({ button: 'right' })
      await expect(page.locator('.block-context-menu')).toBeVisible()
      const gone = await firstFrameAndAfterClick(page, page.locator('.block-context-menu-item', { hasText: 'Delete block' }), readCaret)
      expect(texts(gone.first)).not.toContain('Delta')
      expect(gone.first.filter(focusMark)).toEqual(['Charlie [caret 7 of 7]'])
      expect(gone.after).toEqual(gone.first)
    })
  })
})
