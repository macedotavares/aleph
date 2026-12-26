// What the publishing specs share (docs/plans/n4-publish.md, step 12): Ana's
// reading list, a node of 40 (twelve books and 27 notes) with one note that
// mentions a friend outside it; the environment that turns identity and
// publishing on and points the set-up at the test's own instance; and the
// flow from "Publish…" through N1's set-up, the sheet's check, the instance
// and the handle to the dialog. Every name and title is invented, and the
// instance is `test-support/scratch-instance.ts`, which the spec starts and
// stops by its pid.

import { expect, type Locator, type Page } from '@playwright/test'
import { RECOVERY_WORD_COUNT, present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import type { ScratchInstance } from '../test-support/scratch-instance.js'
import { editorOf, exactly, rowOf } from './rows.js'
import { gotoSection, type Workspace } from './workspace.js'

const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const id = (group: number, n: number) => `ae${String(group).padStart(6, '0')}-0000-4000-a000-${String(n).padStart(12, '0')}`

/** The node Ana publishes. */
export const LIST = id(0, 1)
/** The twelve books, in the list's order. */
export const BOOKS = Array.from({ length: 12 }, (_, i) => id(1, i + 1))
/** The 27 notes under the books: three under each of the first three books, two under each of the others. */
export const NOTES = Array.from({ length: 27 }, (_, i) => id(2, i + 1))
/** A friend the first note mentions, outside the list: she stays private. */
export const BEA = id(3, 1)
/** The node and every node under it. */
export const ALL = [LIST, ...BOOKS, ...NOTES]

export const TITLES = [
  'The Salt Road',
  'A Map of Small Rivers',
  'Winter Orchard',
  'The Lantern Clerk',
  'Paper Harbours',
  'North of the Quiet',
  'The Glass Almanac',
  'Seven Bridges Down',
  'A Field of Clocks',
  'The Last Ferry',
  'Borrowed Weather',
  'The Keeper of Tides',
]

/** Each note's text as the page shows it: the mention reads as its label. */
export const NOTE_TEXT = NOTES.map((_, n) => (n === 0 ? 'Lent by Bea in the spring' : `Note ${n + 1}`))

const heading = (level: number, title: string, of: string): string => `${'*'.repeat(level)} ${title}\n${drawer(of)}`

function notesOf(b: number): string {
  const first = b < 3 ? b * 3 : 9 + (b - 3) * 2
  const count = b < 3 ? 3 : 2
  let out = ''
  for (let n = first; n < first + count; n++) out += heading(5, n === 0 ? `Lent by [[id:${BEA}][Bea]] in the spring` : `Note ${n + 1}`, present(NOTES[n]))
  return out
}

export const READING_LIST =
  heading(1, 'Root', ROOT) +
  heading(2, 'Home', HOME) +
  heading(3, 'Reading list', LIST) +
  TITLES.map((title, b) => heading(4, title, present(BOOKS[b])) + notesOf(b)).join('') +
  heading(3, 'Bea', BEA)

/** Identity and publishing on, the set-up's instance the test's own. */
export const envFor = (instance: ScratchInstance): Record<string, string> => ({ ALEPH_IDENTITY: '1', ALEPH_INSTANCE: instance.domain })

export const HANDLE = 'ana'
export const NAME = 'Ana Lima'
/** The publish flow's calls wait on the instance; a dialog's next state comes within this. */
export const WITHIN = 15_000

export const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
export const titleOf = (page: Page): Locator => dialogOf(page).locator('.confirm-title')
export const bodyOf = (page: Page): Locator => dialogOf(page).locator('.confirm-body')
export const buttonOf = (page: Page, name: string): Locator => dialogOf(page).getByRole('button', { name, exact: true })
export const refusalOf = (page: Page): Locator => dialogOf(page).locator('.publish-refusal')
export const toastOf = (page: Page): Locator => page.locator('.toast')

/** The four entries publishing adds to a row's menu. */
const PUBLISHING = ['Publish…', 'Publish changes…', 'Copy public link', 'Unpublish…']

/** The Notebook, where the list's row is. */
export async function toNotebook(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await expect(rowOf(page, LIST)).toBeVisible()
}

/** The publishing entries the row of `of`'s menu offers, in order; the menu is closed again. */
export async function publishingEntries(page: Page, of: string = LIST): Promise<string[]> {
  await rowOf(page, of).click({ button: 'right' })
  const items = page.locator('.block-context-menu-item')
  await expect(items.first()).toBeVisible()
  const labels = (await items.allInnerTexts()).map((label) => label.split('\n')[0]?.trim() ?? '')
  await page.keyboard.press('Escape')
  await expect(items).toHaveCount(0)
  return labels.filter((label) => PUBLISHING.includes(label))
}

/** Chooses `label` on the row of `of`'s menu. */
export async function choose(page: Page, label: string, of: string = LIST): Promise<void> {
  await rowOf(page, of).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: exactly(label) }).click()
}

/** The row of `of` on screen in the Notebook, each of `parents` (the outermost first) expanded by its bullet where it is folded. */
export async function showRow(page: Page, of: string, parents: readonly string[]): Promise<void> {
  for (const [i, parent] of parents.entries()) {
    const next = parents[i + 1] ?? of
    if (!(await rowOf(page, next).isVisible())) await rowOf(page, parent).locator('.outline-item-bullet').first().click()
    await expect(rowOf(page, next)).toBeVisible()
  }
}

/** Types `text` at the end of the row of `of`'s text, the caret put there first. */
export async function typeAtEnd(page: Page, of: string, text: string): Promise<void> {
  const editor = editorOf(page, of)
  await editor.click()
  await editor.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
  if (text !== '') await page.keyboard.type(text)
}

/** The 24 words of N1's sheet on screen, in order. */
async function sheetWords(page: Page): Promise<string[]> {
  await expect(dialogOf(page).locator('.recovery-sheet-text')).toHaveCount(RECOVERY_WORD_COUNT)
  return (await dialogOf(page).locator('.recovery-sheet-text').allInnerTexts()).map((w) => w.trim())
}

/** N1's check of three words: types the asked ones from the sheet, and confirms. */
async function checkSheet(page: Page, words: readonly string[]): Promise<void> {
  await expect(titleOf(page)).toHaveText('Check your recovery sheet')
  const body = await bodyOf(page).innerText()
  const places = present((/Type words ([\d, and]+) from your sheet\./.exec(body)?.[1] ?? '').match(/\d+/g)).map(Number)
  for (const place of places)
    await dialogOf(page)
      .getByLabel(`Word ${place}`, { exact: true })
      .fill(present(words[place - 1]))
  await buttonOf(page, 'Confirm').click()
}

/** N1's set-up as Publish opens it on a computer with no identity: the sheet, then its check. The sheet's words. */
export async function setUpIdentity(page: Page): Promise<string[]> {
  await expect(titleOf(page)).toHaveText('Your recovery sheet', { timeout: WITHIN })
  const words = await sheetWords(page)
  await buttonOf(page, 'Continue').click()
  await checkSheet(page, words)
  return words
}

/** The set-up's instance step, its field filled with `domain`, continued. */
export async function confirmInstance(page: Page, domain: string): Promise<void> {
  await expect(titleOf(page)).toHaveText('Where do you want to publish?', { timeout: WITHIN })
  await expect(dialogOf(page).getByLabel('Instance', { exact: true })).toHaveValue(domain)
  await buttonOf(page, 'Continue').click()
  await expect(titleOf(page)).toHaveText('What’s your handle?', { timeout: WITHIN })
}

/** The handle step: `handle` and `name` typed, and the handle claimed. */
export async function claimHandle(page: Page, handle: string = HANDLE, name: string = NAME): Promise<void> {
  await dialogOf(page).getByLabel('Handle', { exact: true }).fill(handle)
  await dialogOf(page).getByLabel('Name', { exact: true }).fill(name)
  await buttonOf(page, 'Claim handle').click()
}

/** From "Publish…" on a computer with no identity to the Publish dialog on the list: set-up, sheet, instance, handle. The sheet's words. */
export async function flowToDialog(ws: Workspace, instance: ScratchInstance): Promise<string[]> {
  await toNotebook(ws.page)
  await choose(ws.page, 'Publish…')
  const words = await setUpIdentity(ws.page)
  await confirmInstance(ws.page, instance.domain)
  await claimHandle(ws.page)
  await expect(titleOf(ws.page)).toHaveText('Publish “Reading list”?', { timeout: WITHIN })
  await expect(buttonOf(ws.page, 'Publish')).toBeEnabled({ timeout: WITHIN })
  return words
}

/** The list published from a fresh computer through the whole flow, its toast seen. */
export async function publishList(ws: Workspace, instance: ScratchInstance): Promise<void> {
  await flowToDialog(ws, instance)
  await buttonOf(ws.page, 'Publish').click()
  await expect(toastOf(ws.page)).toContainText('Published “Reading list”', { timeout: WITHIN })
  await expect(dialogOf(ws.page)).toHaveCount(0)
}

/** This computer's person key, which the instance files Ana's blocks under. */
export async function personOf(page: Page): Promise<string> {
  const view = (await page.evaluate(() => window.aleph.identityState())) as { person?: string }
  return present(view.person)
}

/** The public address of `of` on the instance. */
export const addressOf = (instance: ScratchInstance, of: string): string => `${instance.origin}/@${HANDLE}/${of}`

/** The status a reader's open of `of`'s page gets. */
export async function pageStatus(instance: ScratchInstance, of: string): Promise<number> {
  return (await fetch(addressOf(instance, of))).status
}
