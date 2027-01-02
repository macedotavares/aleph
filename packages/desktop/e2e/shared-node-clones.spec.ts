// A node someone shares, in two places of this person's outline, is a clone as any node of theirs is (Miguel's words on the
// prototype's round 6, macedotavares/aleph-backlog#2228, #2227, #2226 and #2196). Bea places Ana's "Trip plan" by Move to…, by a
// paste of its link and by an @, and holds a clone of her own, "Herb bed", beside it: each step is made on both, so the shared
// one is held to what the outline does with hers. Every name is invented.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { heading } from '../test-support/org-headings.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { PEOPLE_BUTTON } from '../src/lib/network-words.js'
import { centreBelow, colourDistance, inkIn, pixelsIn, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { BEA_TREE, FERRY, GARDEN, MAIN, TRIP, notebookRoot, placeTrip, setTheme, tripRow, withPair, type Pair } from './shared-node-support.js'
import { workspaceText } from './workspace.js'

const HERBS = '7b000000-0000-4000-8000-000000000010'
const SHEDS = '7b000000-0000-4000-8000-000000000011'
const BERRY = '7b000000-0000-4000-8000-000000000012'
/** Where a look at the pictures wants them; unset, none is taken. */
const SHOTS = process.env['SHOTS']

/** Bea's Notebook: "Garden jobs", her own "Herb bed" and "Sheds", which holds the second place of "Herb bed", and a tagged row. */
const TREE = `${BEA_TREE}${heading(3, 'Herb bed', HERBS)}${heading(3, 'Sheds', SHEDS)}**** [[id:${HERBS}][Herb bed]]\n${heading(3, 'Bed of berry  :outdoors:', BERRY)}`

const rows = (page: Page, id: string): Locator => page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`)
const editor = (page: Page, id: string): Locator => page.locator(`${MAIN} .block-editor-input[data-block-id="${id}"]`).first()
const files = (pair: Pair): string => withoutPropertyDrawers(workspaceText(pair.wb.dir))

/** A new empty row after the row `id`, the caret in it. */
async function newRowAfter(page: Page, id: string): Promise<void> {
  await editor(page, id).click()
  await page.keyboard.press(lineEndKey)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent.replace(/\u200B/g, ''))).toBe('')
}

/** Types `@` and the start of the node's name, and picks it. */
async function mention(page: Page, typed: string, title: string): Promise<void> {
  await page.keyboard.type(`@${typed}`, { delay: 30 })
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText(title)
  await page.keyboard.press('Enter')
  await expect(page.locator('.block-editor-input:focus .inline-link')).toHaveText(title)
}

/** Takes `row`'s pill as a person does: a click selects it, a double click puts the caret in its text. */
async function clickThenEdit(row: Locator): Promise<void> {
  const pill = row.locator('.clone-pill')
  await pill.click()
  await expect(row.locator('.pill-widget')).toBeFocused()
  await expect(pill).toBeVisible()
  await pill.dblclick()
  await expect(row.locator('.block-editor-input')).toBeFocused()
}

async function leave(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator(`${MAIN} .block-editor-input:focus`)).toHaveCount(0)
}

/** How far from its centre, across and down alike, the badge is read: inside the disc, past the diamond's edge. */
const SLANT = 5.35

/** How far below the title's capital the badge's letter stands, in pixels, by their ink's centres. */
async function letterDrop(page: Page, row: Locator): Promise<number> {
  const box = present(await row.locator('.shared-disc').boundingBox())
  // A square inside the diamond, which the letter fits.
  const side = box.width * 0.55
  const letter = await inkIn(page, { x: box.x + (box.width - side) / 2, y: box.y + (box.height - side) / 2, width: side, height: side })
  return centreBelow(present(letter), await textInk(page, row.locator('.clone-pill'), 'T'))
}

/** Whether the page's own colour comes right up to the badge: no ring, no glow. */
async function standsBare(page: Page, row: Locator): Promise<boolean> {
  const box = present(await row.locator('.shared-disc').boundingBox())
  const y = box.y + box.height / 2
  const { at } = await pixelsIn(page, { x: box.x - 8, y: box.y - 4, width: box.width + 12, height: box.height + 8 })
  // On the slant, a ring of 2 px round the disc or the diamond would be drawn here.
  const ground = at(box.x - 7, box.y - 3)
  return colourDistance(at(box.x + box.width / 2 - 6.2, y - 6.2), ground) === 0
}

/** Whether anything fills the slant of the badge on the row's bullet, as a disc does. A diamond leaves the page there, folded or open. */
async function fillsItsSlant(page: Page, row: Locator): Promise<boolean> {
  const box = present(await row.locator('.shared-disc').boundingBox())
  const { at } = await pixelsIn(page, { x: box.x - 8, y: box.y - 4, width: box.width + 12, height: box.height + 8 })
  const slant = at(box.x + box.width / 2 + SLANT, box.y + box.height / 2 + SLANT)
  return colourDistance(slant, at(box.x - 7, box.y - 3)) > 0
}

test('a shared node in two places is a clone: its badge is a diamond, each place takes a click and a double click, and its page lists the other place and the link', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { b } = pair
      await placeTrip(pair)
      // Placed, its title line offers People… alone: the node moves as any row does (#2226).
      await expect(b.locator(`${MAIN} .shared-page-line button`)).toHaveText([PEOPLE_BUTTON])

      await notebookRoot(b)
      await editor(b, GARDEN).click()
      await b.keyboard.press('ControlOrMeta+ArrowDown')
      await expect(rows(b, TRIP)).toHaveCount(1)
      await leave(b)
      await expect.poll(() => fillsItsSlant(b, rows(b, TRIP).first())).toBe(true)
      expect(await standsBare(b, rows(b, TRIP).first()), 'nothing glows round a lone place either').toBe(true)

      await newRowAfter(b, SHEDS)
      await mention(b, 'Trip', 'Trip plan')
      await b.keyboard.press('Enter')
      await expect(rows(b, TRIP)).toHaveCount(2)
      await b.keyboard.type('see ')
      await mention(b, 'Trip', 'Trip plan')
      await expect.poll(() => files(pair)).toContain(`*** see [[id:${TRIP}][Trip plan]]`)
      await leave(b)

      for (const theme of ['light', 'dark']) {
        await setTheme(b, theme)
        for (const row of await rows(b, TRIP).all()) {
          await expect(row.locator('.shared-disc')).toHaveText('A')
          expect(await fillsItsSlant(b, row), `the badge is a diamond, ${theme}`).toBe(false)
          expect(await standsBare(b, row), `nothing glows round it, ${theme}`).toBe(true)
          expect(Math.abs(await letterDrop(b, row)), `the letter stands on the title's line, ${theme}`).toBeLessThanOrEqual(0.75)
        }
        if (SHOTS !== undefined) await b.screenshot({ path: `${SHOTS}/badge-${theme}.png` })
      }
      await setTheme(b, 'light')

      // Her own clone first, then both places of the shared one.
      await editor(b, SHEDS).click()
      await b.keyboard.press('ControlOrMeta+ArrowDown')
      await expect(rows(b, HERBS)).toHaveCount(2)
      for (const row of [...(await rows(b, HERBS).all()), ...(await rows(b, TRIP).all())]) {
        await clickThenEdit(row)
        await leave(b)
      }
      const second = rows(b, TRIP).nth(1)
      await clickThenEdit(second)
      await b.keyboard.press(lineEndKey)
      await b.keyboard.type('s')
      await leave(b)
      await expect(rows(b, TRIP)).toContainText(['Trip plans', 'Trip plans'])
      await expect(tripRow(pair.a)).toContainText('Trip plans')

      await rows(b, TRIP).first().locator('.outline-item-bullet').first().dblclick()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plans'])
      const main = b.locator(MAIN)
      await expect(main.locator('.references-subsection', { hasText: 'Mentioned in' })).toContainText('see Trip plans')
      await expect(main.locator('.references-subsection', { hasText: 'Cloned in' })).toContainText('Notebook')
    },
    { beaTree: TREE },
  )
})

test('a tag on a row of a shared node stands after its last word, as on a row of her own', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { b } = pair
      // Tags don't travel yet: one typed in Emacs is how a row of Ana's node comes to have one here.
      const file = join(pair.wb.dir, 'shared', `${TRIP}.org`)
      await expect.poll(() => readFileSync(file, 'utf8')).toContain('Book the ferry\n')
      writeFileSync(file, readFileSync(file, 'utf8').replace('Book the ferry\n', 'Book the ferry  :outdoors:\n'), 'utf8')
      await expect(rows(b, FERRY).locator('.block-tag')).toHaveText(['outdoors'])
      const gaps: Record<string, Array<{ gap: number; drop: number }>> = { light: [], dark: [] }
      const measure = async (row: Locator, last: string, capital: string): Promise<void> => {
        await b.mouse.move(0, 0)
        for (const theme of ['light', 'dark']) {
          await setTheme(b, theme)
          const text = row.locator('.block-editor-input').first()
          const word = await textInk(b, text, last)
          const chip = await textInk(b, row.locator('.block-tag').first(), 'outdoors')
          present(gaps[theme]).push({ gap: chip.left - word.right, drop: centreBelow(chip, await textInk(b, text, capital)) })
          if (SHOTS !== undefined) await row.screenshot({ path: `${SHOTS}/tag-${capital}-${theme}.png` })
        }
      }
      await measure(rows(b, FERRY).first(), 'ferry', 'B')
      await notebookRoot(b)
      await measure(rows(b, BERRY).first(), 'berry', 'B')
      for (const [theme, read] of Object.entries(gaps)) {
        const [hers, own] = [present(read[0]), present(read[1])]
        expect(Math.abs(hers.gap - own.gap), `the space before the tag, ${theme}: ${JSON.stringify(read)}`).toBeLessThanOrEqual(0.75)
        expect(Math.abs(hers.drop - own.drop), `the tag's height on the line, ${theme}: ${JSON.stringify(read)}`).toBeLessThanOrEqual(0.75)
      }
    },
    // The harness's bare load files any tagged row in the Library, this one too, where the app keeps it in the node, a
    // restart and Rebuild Index included (macedotavares/aleph-backlog#2394; 1c settles where such a row is written).
    { beaTree: TREE, placed: true, checkReloads: false },
  )
})
