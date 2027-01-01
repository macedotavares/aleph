// Undo and redo of the row gestures in a node shared with people, end to end in two apps
// (docs/plans/shared-node.md, SN2 step 4 and D45): Ana's Tab, Shift+Tab and Backspace on an empty
// row reach Bea, and so do their undo and redo. An undo whose rows Bea changed since leaves them as
// they are, and a toast says so. These are the two-app cases of `undo-gestures.spec.ts`, which
// holds the gestures in one app. A row Ana's Shift+Tab takes out of the node gets an id of its own,
// and her undo gives it the node's id again (docs/plans/moved-out-row.md, step 9). Every name is
// invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present, type ListWindow } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import {
  agree,
  bothShow,
  CALL,
  CAMPING,
  FERRY,
  indexed,
  ownCaret,
  PACK,
  pressEnter,
  rowEditor,
  selectIn,
  TRIP,
  typeAt,
  withPair,
} from './shared-node-support.js'

/** Ana's Notebook, which holds "Trip plan" and "Camping list" (`ANA_TREE`). */
const NOTEBOOK = '00000000-0000-0000-0000-000000000008'

/** The rows under `parent`, as the app's index holds them. */
const under = async (page: Page, parent: string): Promise<string[]> =>
  (await invokeIn<Array<{ block: { id: string } }>>(page, 'get_children', { parentId: parent })).map((row) => row.block.id)

/** Both apps hold `rows` under `parent`. */
async function bothHold(pages: readonly Page[], parent: string, rows: readonly string[]): Promise<void> {
  for (const page of pages) await expect.poll(() => under(page, parent), { timeout: 15_000 }).toEqual(rows)
}

/** The blocks the app's Trash lists, by their ids. */
const inTrash = async (page: Page): Promise<string[]> =>
  (await invokeIn<Array<ListWindow<{ ids: string[] }>>>(page, 'read_trash_windows', { windows: [[0, 50]] })).flatMap((list) =>
    list.rows.flatMap((entry) => entry.ids),
  )

/** Waits for Ana's Notebook to hold, after "Trip plan", one row under an id that isn't the call's, and gives that id. */
async function takenOutRow(page: Page): Promise<string> {
  await expect.poll(() => under(page, NOTEBOOK), { timeout: 15_000 }).toEqual([TRIP, expect.not.stringMatching(CALL), CAMPING])
  return present((await under(page, NOTEBOOK))[1])
}

test.describe('undo in a shared node between two apps', () => {
  // Two launches with their identities, a share, a join and a relay: a minute or two on a busy Mac.
  test.describe.configure({ timeout: 300_000 })

  test('Ana’s Tab and Shift+Tab reach Bea, and so do their undo and redo', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(a, CALL, 0)
      await a.keyboard.press('Tab')
      await bothHold([a, b], PACK, [CALL])
      await a.keyboard.press('ControlOrMeta+z')
      await bothHold([a, b], TRIP, [FERRY, PACK, CALL])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothHold([a, b], PACK, [CALL])
      await selectIn(a, CALL, 0)
      await a.keyboard.press('Shift+Tab')
      await bothHold([a, b], TRIP, [FERRY, PACK, CALL])
      await a.keyboard.press('ControlOrMeta+z')
      await bothHold([a, b], PACK, [CALL])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothHold([a, b], TRIP, [FERRY, PACK, CALL])
      await agree(pair)
    })
  })

  test('Backspace on an empty row Ana made takes it away for Bea, and its undo brings it back to both', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(a, FERRY, 'Book the ferry'.length)
      const made = await pressEnter(a, FERRY)
      await expect(rowEditor(b, made.id)).toHaveCount(1, { timeout: 15_000 })
      await a.keyboard.press('Backspace')
      for (const page of [a, b]) await expect(rowEditor(page, made.id)).toHaveCount(0, { timeout: 15_000 })
      await a.keyboard.press('ControlOrMeta+z')
      for (const page of [a, b]) await expect(rowEditor(page, made.id)).toHaveCount(1, { timeout: 15_000 })
      await bothHold([a, b], TRIP, [FERRY, made.id, PACK, CALL])
      await agree(pair)
    })
  })

  test('Ana’s undo of a Tab leaves the row where it went once Bea has typed in it, and a toast says why', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(a, CALL, 0)
      await a.keyboard.press('Tab')
      await bothHold([a, b], PACK, [CALL])
      // Bea opens "Pack … and maps", where the row went, and types in it.
      await selectIn(b, PACK, 0)
      await b.keyboard.press('ControlOrMeta+ArrowDown')
      await expect(rowEditor(b, CALL)).toBeVisible()
      await typeAt(b, CALL, 'Call the harbour office'.length, ' today')
      await bothShow(pair, CALL, 'Call the harbour office today')
      await rowEditor(a, CALL).click()
      await a.keyboard.press('ControlOrMeta+z')
      await expect(a.getByText('Undo left Bea Sousa’s later changes as they are.')).toBeVisible()
      await a.waitForTimeout(1000)
      await bothHold([a, b], PACK, [CALL])
      await bothShow(pair, CALL, 'Call the harbour office today')
      await agree(pair)
    })
  })

  test('Ana’s Shift+Tab takes the call out of Trip plan under an id of its own, keeps the letter she types at once, and the row Bea restores from her Trash comes back to both', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const typed = 'Call the harbour office today'
      await selectIn(a, CALL, 'Call the harbour office'.length)
      await a.keyboard.press('Shift+Tab')
      await a.keyboard.type(' today')
      const own = await takenOutRow(a)
      await expect.poll(() => indexed(a, own)).toBe(typed)
      await expect.poll(() => ownCaret(a)).toEqual({ row: own, at: typed.length })
      await bothHold([a, b], TRIP, [FERRY, PACK])
      await expect.poll(() => inTrash(b), { timeout: 15_000 }).toContain(CALL)
      // The Trash view has its own specs: Bea restores by the call its Restore makes.
      await invokeIn(b, 'restore_block', { blockId: CALL })
      await bothHold([a, b], TRIP, [FERRY, PACK, CALL])
      await agree(pair)
      expect(await under(a, NOTEBOOK)).toEqual([TRIP, own, CAMPING])
      expect(await indexed(a, own)).toBe(typed)
    })
  })

  test('Ana’s undo of that Shift+Tab puts the row back in Trip plan for both under its old id, and her redo takes it out under the same new one, the caret going with the row each time', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const end = 'Call the harbour office'.length
      await selectIn(a, CALL, end)
      await a.keyboard.press('Shift+Tab')
      const own = await takenOutRow(a)
      await expect.poll(() => ownCaret(a)).toEqual({ row: own, at: end })
      await expect.poll(() => inTrash(b), { timeout: 15_000 }).toContain(CALL)
      await a.keyboard.press('ControlOrMeta+z')
      await bothHold([a, b], TRIP, [FERRY, PACK, CALL])
      await expect.poll(() => under(a, NOTEBOOK)).toEqual([TRIP, CAMPING])
      // The caret stays in the row it was in, now under its old id, at the offset it had.
      await expect.poll(() => ownCaret(a)).toEqual({ row: CALL, at: end })
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await expect.poll(() => under(a, NOTEBOOK), { timeout: 15_000 }).toEqual([TRIP, own, CAMPING])
      await expect.poll(() => ownCaret(a)).toEqual({ row: own, at: end })
      await expect.poll(() => inTrash(b), { timeout: 15_000 }).toContain(CALL)
    })
  })
})
