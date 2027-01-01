// Rows of a node shared with people changed by other ways than typing in its rows, end to end in two apps
// (docs/plans/shared-node.md, SN2 step 5): a heading Bea adds, moves or deletes in her `shared/<id>.org` outside Aleph,
// as Emacs would, reaches Ana's window; and a row Ana drags inside the node stands where she let it go in Bea's.
// `electron/main/sharing/outside-rows.test.ts` and `connection-rows.test.ts` hold the other paths in one process.
// Every name is invented.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present, SHARED_NOT_YET } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { CALL, FERRY, MAIN, PACK, rowEditor, TRIP, withPair, type Pair } from './shared-node-support.js'

/** The rows under `parent`, as the app's index holds them: each one's id and text. */
const under = async (page: Page, parent: string): Promise<Array<{ id: string; text: string }>> =>
  (await invokeIn<Array<{ block: { id: string; content: string } }>>(page, 'get_children', { parentId: parent })).map((row) => ({
    id: row.block.id,
    text: row.block.content,
  }))

const ids = async (page: Page, parent: string): Promise<string[]> => (await under(page, parent)).map((row) => row.id)
const texts = async (page: Page, parent: string): Promise<string[]> => (await under(page, parent)).map((row) => row.text)

/** Bea's shared file, as her app last wrote it. */
const fileOf = (pair: Pair): string => join(pair.wb.dir, 'shared', `${TRIP}.org`)
const sharedText = (pair: Pair): string => (existsSync(fileOf(pair)) ? readFileSync(fileOf(pair), 'utf8') : '')

/** The heading whose drawer holds `id`, from its star line to the next heading, in `text`. */
function headingOf(text: string, id: string): string {
  const at = text.indexOf(`:ID: ${id}\n`)
  const start = text.lastIndexOf('\n*', at) + 1
  const next = text.indexOf('\n*', at)
  return text.slice(start, next === -1 ? text.length : next + 1)
}

/** The stars of a heading's line. */
const starsOf = (held: string): string => present(/^\*+/.exec(held))[0]

/** Bea's shared file edited outside Aleph, as Emacs saves it, once her app has written the file. */
async function editOutside(pair: Pair, edit: (text: string) => string): Promise<void> {
  await expect.poll(() => sharedText(pair)).toContain(`:ID: ${CALL}\n`)
  const before = sharedText(pair)
  const after = edit(before)
  expect(after).not.toBe(before)
  writeFileSync(fileOf(pair), after, 'utf8')
}

/** A row's bullet in the page's own outline, and its centre. */
async function bulletOf(page: Page, id: string): Promise<{ x: number; y: number }> {
  const bullet = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`).first()
  const box = present(await bullet.boundingBox())
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Which row the pointer would press at `at`: the row a press there lands in. */
const rowAt = (page: Page, at: { x: number; y: number }): Promise<string | null> =>
  page.evaluate(({ x, y }) => (document.elementFromPoint(x, y)?.closest('.outline-item-row') as HTMLElement | null)?.dataset['rowBlockId'] ?? null, at)

/**
 * The row's bullet once it stands still and a press there lands in it: a row a drop moved slides to its place over a
 * few frames, and its row of before can be drawn for a moment where another row now stands.
 */
async function stillBullet(page: Page, id: string): Promise<{ x: number; y: number }> {
  let last = await bulletOf(page, id)
  await expect
    .poll(async () => {
      const now = await bulletOf(page, id)
      const still = now.x === last.x && now.y === last.y && (await rowAt(page, now)) === id
      last = now
      return still
    })
    .toBe(true)
  return last
}

/** Ana presses the row's bullet and lets it go at `to`, the pointer moving in steps as a hand does. */
async function drag(page: Page, id: string, to: { x: number; y: number }): Promise<void> {
  const from = await stillBullet(page, id)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y + 8, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await expect(page.locator('.outliner-dnd-ghost')).toBeVisible()
  await expect(page.locator('.outliner-dnd-indicator')).toHaveCount(1)
  await page.mouse.up()
  await expect(page.locator('.outliner-dnd-ghost')).toHaveCount(0)
}

/** An entry of the row menu open now. */
const menuItem = (page: Page, label: string) => page.locator('.block-context-menu-item', { hasText: label })

/** The node's rows Bea's window draws, in order, by their ids. */
const drawnOrder = (page: Page): Promise<string[]> =>
  page
    .locator(`${MAIN} .block-editor-input[data-block-id]`)
    .evaluateAll((editors, rows) => editors.map((e) => (e as HTMLElement).dataset['blockId'] ?? '').filter((id) => rows.includes(id)), [CALL, FERRY, PACK])

/** Just above the row `id`, as its sibling. */
async function above(page: Page, id: string): Promise<{ x: number; y: number }> {
  await stillBullet(page, id)
  const row = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`).first()
  const box = present(await row.boundingBox())
  return { x: (await stillBullet(page, id)).x, y: box.y + 3 }
}

/** Just under the row `id`, one step in, as its first row. */
async function into(page: Page, id: string): Promise<{ x: number; y: number }> {
  await stillBullet(page, id)
  const row = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`).first()
  const box = present(await row.boundingBox())
  return { x: (await stillBullet(page, id)).x + 20, y: box.y + box.height - 3 }
}

test.describe('rows of a shared node changed outside its rows, between two apps', () => {
  // Two launches with their identities, a share, a join and a relay: a minute or two on a busy Mac.
  test.describe.configure({ timeout: 300_000 })

  test('a heading Bea adds, moves and deletes in her shared file outside Aleph reaches Ana’s window', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      // Added after the ferry, with no drawer, as a person types it in Emacs.
      await editOutside(pair, (text) => {
        const ferry = headingOf(text, FERRY)
        return text.replace(ferry, `${ferry}${starsOf(ferry)} Check the tide\n`)
      })
      await expect
        .poll(() => texts(a, TRIP), { timeout: 15_000 })
        .toEqual(['Book the ferry', 'Check the tide', expect.stringContaining('Pack'), 'Call the harbour office'])
      const tide = present((await under(a, TRIP))[1]).id
      await expect(rowEditor(a, tide)).toBeVisible()
      await expect.poll(() => ids(b, TRIP)).toEqual(await ids(a, TRIP))

      // The harbour office goes to the top.
      await editOutside(pair, (text) => {
        const call = headingOf(text, CALL)
        const ferry = headingOf(text, FERRY)
        return text.replace(call, '').replace(ferry, `${call}${ferry}`)
      })
      await expect.poll(() => ids(a, TRIP), { timeout: 15_000 }).toEqual([CALL, FERRY, tide, PACK])
      await expect.poll(() => ids(b, TRIP)).toEqual([CALL, FERRY, tide, PACK])

      // The ferry goes.
      await editOutside(pair, (text) => text.replace(headingOf(text, FERRY), ''))
      await expect.poll(() => ids(a, TRIP), { timeout: 15_000 }).toEqual([CALL, tide, PACK])
      await expect(rowEditor(a, FERRY)).toHaveCount(0)
      await expect.poll(() => ids(b, TRIP)).toEqual([CALL, tide, PACK])
    })
  })

  test('a row Ana drags inside the node stands where she let it go in Bea’s window too', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      // The harbour office to the top of the plan: Bea's window draws it first.
      await drag(a, CALL, await above(a, FERRY))
      await expect.poll(() => ids(a, TRIP), { timeout: 15_000 }).toEqual([CALL, FERRY, PACK])
      await expect.poll(() => ids(b, TRIP), { timeout: 15_000 }).toEqual([CALL, FERRY, PACK])
      await expect.poll(() => drawnOrder(b), { timeout: 15_000 }).toEqual([CALL, FERRY, PACK])
      // Then the maps under the harbour office, as its row.
      await drag(a, PACK, await into(a, CALL))
      await expect.poll(() => ids(a, CALL), { timeout: 15_000 }).toEqual([PACK])
      await expect.poll(() => ids(b, CALL), { timeout: 15_000 }).toEqual([PACK])
      for (const page of [a, b]) await expect.poll(() => ids(page, TRIP)).toEqual([CALL, FERRY])
    })
  })

  test('Move to… in a row’s menu moves it inside the node for Bea too, and Duplicate says why it waits', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      // The harbour office under the ferry, picked by name.
      await rowEditor(a, CALL).click({ button: 'right' })
      await menuItem(a, 'Move to…').click()
      await expect(a.locator('.picker-search')).toBeFocused()
      await a.keyboard.type('Book the fer')
      await expect(a.locator('.picker-item .suggestion-row-title').first()).toHaveText('Book the ferry')
      await a.keyboard.press('Enter')
      await expect(a.locator('.picker-popover')).toHaveCount(0)
      for (const page of [a, b]) {
        await expect.poll(() => ids(page, FERRY), { timeout: 15_000 }).toEqual([CALL])
        await expect.poll(() => ids(page, TRIP)).toEqual([FERRY, PACK])
      }

      // Duplicate is offered, and says in the toast why a shared node doesn't take it yet; nothing is made.
      await rowEditor(a, PACK).click({ button: 'right' })
      await menuItem(a, 'Duplicate').click()
      await expect(a.getByText(SHARED_NOT_YET)).toBeVisible()
      await a.waitForTimeout(500)
      for (const page of [a, b]) expect(await ids(page, TRIP)).toEqual([FERRY, PACK])
    })
  })
})
