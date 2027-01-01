// Rows of a node shared with people changed by other ways than typing in its rows, end to end in two apps
// (docs/plans/shared-node.md, SN2 step 5): a heading Bea adds, moves or deletes in her `shared/<id>.org` outside Aleph,
// as Emacs would, reaches Ana's window; a row Ana drags inside the node stands where she let it go in Bea's; and rows
// Bea pastes or duplicates in the node reach Ana's window, unless they carry a tag or Bea can only view (#2393).
// `electron/main/sharing/outside-rows.test.ts`, `connection-rows.test.ts` and `pasted-rows.test.ts` hold the other
// paths in one process.
// Bea places the node first where a case reads her file: it lands in Network alone, in none of her files. Every name is invented.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present, SHARED_NOT_YET, SHARED_VIEW_ONLY } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { lineEndKey } from './line-keys.js'
import { give } from './network-support.js'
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

/** Pastes `text` where the caret is, as Cmd+V does, without writing it to this computer's clipboard. */
async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
}

/** The caret at the end of the row `id`. */
async function caretAtEnd(page: Page, id: string): Promise<void> {
  await rowEditor(page, id).click()
  await page.keyboard.press(lineEndKey)
}

/** The place of the row `id` under the trip plan, in the app's index. */
const placeOf = async (page: Page, id: string): Promise<string> =>
  present(
    (await invokeIn<Array<{ block: { id: string }; placement: { id: string } }>>(page, 'get_children', { parentId: TRIP })).find((row) => row.block.id === id),
  ).placement.id

/** What the main process says to `channel` called with `args`: its refusal's message, or `went through`. */
const refusalOf = (page: Page, channel: string, args: Record<string, unknown>): Promise<string> =>
  invokeIn(page, channel, args).then(
    () => 'went through',
    (e: unknown) => (e instanceof Error ? e.message : String(e)),
  )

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
    await withPair(
      async (pair) => {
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
      },
      { placed: true },
    )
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

  test('Move to… in a row’s menu moves it inside the node for Bea too', async () => {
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
    })
  })

  test('two rows Bea pastes into the node, one with a row under it, and a row she duplicates in it, reach Ana’s window within a second', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await caretAtEnd(b, CALL)
      await paste(b, '* Check the tide\n** At six in the morning\n* Air the tent\n')
      await expect
        .poll(() => texts(b, TRIP))
        .toEqual(['Book the ferry', expect.stringContaining('Pack'), 'Call the harbour office', 'Check the tide', 'Air the tent'])
      const [tide, tent] = (await ids(b, TRIP)).slice(3)
      const bea = await ids(b, TRIP)
      const six = await ids(b, present(tide))
      await expect.poll(() => ids(a, TRIP), { timeout: 1_000 }).toEqual(bea)
      await expect.poll(() => ids(a, present(tide)), { timeout: 1_000 }).toEqual(six)
      for (const id of [present(tide), present(tent)]) await expect(rowEditor(a, id)).toBeVisible()

      // The packing row, duplicated from its menu: the copy stands right after it, for both.
      await rowEditor(b, PACK).click({ button: 'right' })
      await menuItem(b, 'Duplicate').click()
      await expect.poll(async () => (await ids(b, TRIP)).length).toBe(6)
      const copy = present((await ids(b, TRIP))[2])
      expect(await ids(b, TRIP)).toEqual([FERRY, PACK, copy, CALL, tide, tent])
      await expect.poll(() => ids(a, TRIP), { timeout: 1_000 }).toEqual(await ids(b, TRIP))
      await expect(rowEditor(a, copy)).toBeVisible()
      await expect(b.getByText(SHARED_NOT_YET)).toHaveCount(0)
    })
  })

  test('a tagged row Bea pastes into the node is refused in the toast’s words, and nothing is made for either', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const before = await ids(b, TRIP)
      await caretAtEnd(b, CALL)
      // Two rows, so that the paste is one of rows: a single line is pasted as the row's words.
      await paste(b, '* Pack the stove\n* Buy a rope  :errand:\n')
      await expect(b.getByText(SHARED_NOT_YET)).toBeVisible()
      await b.waitForTimeout(500)
      for (const page of [a, b]) expect(await ids(page, TRIP)).toEqual(before)
    })
  })

  test('Bea, who can only view, is offered no Duplicate, and a paste or a Duplicate asked of her app is refused', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await give(a, 'Can view')
      await expect(rowEditor(b, PACK)).toHaveAttribute('contenteditable', 'false', { timeout: 15_000 })
      const before = await ids(b, TRIP)
      await rowEditor(b, PACK).click({ button: 'right' })
      await expect(b.locator('.block-context-menu')).toBeVisible()
      await expect(menuItem(b, 'Duplicate')).toHaveCount(0)
      await b.keyboard.press('Escape')
      // The main process answers for every way in: the window's keys, a connection.
      const pasted = await refusalOf(b, 'paste_rows', { request: { target: { kind: 'end', parentId: TRIP }, payload: null, text: '* Check the tide\n' } })
      const duplicated = await refusalOf(b, 'duplicate_rows', { request: { rows: [{ placementId: await placeOf(b, PACK), blockId: PACK }] } })
      expect([pasted, duplicated].map((said) => said.includes(SHARED_VIEW_ONLY))).toEqual([true, true])
      await b.waitForTimeout(500)
      for (const page of [a, b]) expect(await ids(page, TRIP)).toEqual(before)
    })
  })
})
