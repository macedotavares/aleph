// A relaunch after a tag deleted from more rows than a turn of the open
// settles (E104, docs/plans/e104-relaunch-fields-owed.md): the fields the
// last session owed are settled in turns before the window serves the
// workspace, and the window reads each field as a load of the files gives
// it. The rows are read through the window's own call into the main
// process: 1,100 rows put a row past the Library's rendered window.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const ROWS = 1_100
const rowId = (i: number) => `aa000000-0000-4000-a000-0002${String(i).padStart(8, '0')}`

/** The fixture's `Write the thing` and its drawer, once a row, each with its own id and title, all naming `in progress`. */
function manyRows(): string {
  const start = ONE_PROPERTY_ONE_TAG.indexOf('*** Write the thing  :task:')
  const end = ONE_PROPERTY_ONE_TAG.indexOf('*** in progress')
  const one = ONE_PROPERTY_ONE_TAG.slice(start, end)
  const rows = Array.from({ length: ROWS }, (_, i) =>
    one
      .replace('Write the thing', `Write the thing ${String(i + 1)}`)
      .replace('aa000000-0000-4000-a000-000100000001', rowId(i + 1)),
  ).join('')
  return ONE_PROPERTY_ONE_TAG.slice(0, start) + rows + ONE_PROPERTY_ONE_TAG.slice(end)
}

type Invoke = (command: string, args: unknown) => Promise<unknown>

/** The source a row's `status` field reads with, through the window's call. */
async function statusSource(page: Page, blockId: string): Promise<string | undefined> {
  return page.evaluate(async (id) => {
    const fields = (await (window as unknown as { aleph: { invoke: Invoke } }).aleph.invoke('get_block_properties', { blockId: id })) as Array<{
      key: string
      source: string
    }>
    return fields.find((f) => f.key === 'status')?.source
  }, blockId)
}

test.describe('a relaunch after a tag deleted from many rows', () => {
  test('settles the fields the last session owed before the window serves', async () => {
    test.setTimeout(120_000)
    const ws = await launchWith(manyRows())
    try {
      const page = ws.page
      expect(await statusSource(page, rowId(1))).toBe('tag')
      await page.evaluate(async () => {
        await (window as unknown as { aleph: { invoke: Invoke } }).aleph.invoke('delete_tag', { tag: 'task' })
      })
      // The session keeps the field as given by a tag no longer there.
      await expect.poll(() => statusSource(page, rowId(1)), { timeout: 30_000 }).toBe('trashed')
      await page.waitForTimeout(900)

      const again = await ws.relaunch()
      await expect(again.locator('.sidebar-item-label').first()).toBeVisible()
      // The open settled it as a load of the files reads it.
      expect(await statusSource(again, rowId(1))).toBe('adhoc')
      expect(await statusSource(again, rowId(ROWS))).toBe('adhoc')
    } finally {
      await ws.close()
    }
  })
})
