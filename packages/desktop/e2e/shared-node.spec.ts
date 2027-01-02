// The shared node between two apps, end to end (docs/plans/shared-node.md, SN1 step 10): Ana
// shares "Trip plan" from its Share window, Bea joins it from ⌘K by the link, and from then on
// both type in the same rows through a relay of `packages/relay`. Each test starts a relay and
// two copies of the app with identity on (`shared-node-support.ts`), and stops them after.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { colourDistance, elementInk, inkIn, mainColour, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { gotoSection, workspaceFiles } from './workspace.js'
import {
  ANA,
  BEA,
  BEA_TREE,
  CALL,
  CAMPING,
  FERRY,
  MAIN,
  PACK,
  TRIP,
  agree,
  askToJoin,
  bothShow,
  caretLook,
  closeShare,
  indexed,
  listen,
  openTrip,
  ownCaret,
  placeTrip,
  pressEnter,
  reporting,
  rowEditor,
  rowText,
  sameCaret,
  selected,
  selectIn,
  shareTrip,
  stillCarets,
  tripRow,
  typeAt,
  unlockKey,
  withPair,
  type Pair,
} from './shared-node-support.js'

const THEMES = ['light', 'dark'] as const
const dialogOf = (page: Page) => page.locator('.confirm-dialog')

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(250)
}

/** Within 0.75 px, printed either way so a run shows each offset. */
function expectWithin(what: string, theme: string, dy: number): void {
  console.log(`[ink] ${what}, ${theme}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

/** Bea's or Ana's file of the node, or nothing until it is written. */
const sharedFileOf = (dir: string): string => {
  const file = join(dir, 'shared', `${TRIP}.org`)
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2

/** The box of the first run of `text` in `within`'s own text, as a range draws it. */
async function textBox(within: Locator, text: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await within.evaluate((el, wanted) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const at = (n.textContent ?? '').indexOf(wanted)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(n, at)
      range.setEnd(n, at + wanted.length)
      const b = range.getBoundingClientRect()
      return { x: b.x, y: b.y, width: b.width, height: b.height }
    }
    return null
  }, text)
  if (box === null) throw new Error(`no "${text}" in the element`)
  return box
}

/** The ink of a disc's letter: read inside the disc, where its colour is the ground, so the circle itself is no ink. */
async function discLetterInk(page: Page, disc: Locator) {
  const box = present(await disc.boundingBox())
  const side = box.width * 0.62
  const ink = await inkIn(page, { x: box.x + (box.width - side) / 2, y: box.y + (box.height - side) / 2, width: side, height: side })
  if (ink === null) throw new Error('the disc draws no letter')
  return ink
}

/** Both apps show "Book the ferry"'s row as `text`, with the stretches of `bold` and no other in bold. */
async function bothShowBold(pair: Pair, text: string, bold: readonly string[]): Promise<void> {
  await bothShow(pair, FERRY, text)
  for (const page of [pair.a, pair.b]) await expect.poll(() => rowEditor(page, FERRY).locator('.em-bold').allInnerTexts()).toEqual(bold)
}

test.describe('a shared node between two apps', () => {
  // Two launches with their identities, a share, a join and a relay: a minute or two on a busy Mac.
  test.describe.configure({ timeout: 300_000 })

  test('Ana shares and Bea joins: the node is in Bea’s Network and in none of her files until she places it, Ana’s private node a grey pill, and a used link is turned away', async () => {
    await withPair(async (pair) => {
      const { b, wb } = pair
      // Bea's page is the node, with its three rows.
      await expect(b.locator(`${MAIN} .block-editor-input[data-shared="bound"]`)).toHaveCount(3)
      expect(await rowText(b, FERRY)).toBe('Book the ferry')
      expect(await rowText(b, CALL)).toBe('Call the harbour office')

      // It stands in Network alone (docs/plans/network.md, rule 13): today's page has no row for it, and no file of hers
      // holds its heading, its rows or a line to it.
      await gotoSection(b, 'Network')
      await expect(b.getByRole('region', { name: 'With me', exact: true }).locator(`.outline-item-row[data-row-block-id="${TRIP}"]`)).toBeVisible()
      await gotoSection(b, 'Calendar')
      await expect(b.locator(`${MAIN} .section-title`).first()).toBeVisible()
      await expect(tripRow(b)).toHaveCount(0)
      await b.waitForTimeout(1500)
      const file = join(wb.dir, 'shared', `${TRIP}.org`)
      expect(existsSync(file)).toBe(false)
      expect([...workspaceFiles(wb.dir)].filter(([, body]) => body.includes(TRIP) || body.includes('Book the ferry')).map(([path]) => path)).toEqual([])

      // Placed from its page, it has its file in `shared/`, and a link line where she placed it.
      await openTrip(b)
      await placeTrip(pair)
      await expect.poll(() => readFileSync(file, 'utf8')).toContain('Call the harbour office')
      const text = readFileSync(file, 'utf8')
      expect(text).toContain('Trip plan')
      expect(text).toContain(`:ID: ${FERRY}`)
      const linking = [...workspaceFiles(wb.dir)].filter(([, body]) => body.includes(`[[id:${TRIP}]`)).map(([path]) => path)
      expect(linking, 'one file links the node, and no day').toHaveLength(1)
      expect(linking[0]?.startsWith('calendar/')).toBe(false)

      // Ana's "Camping list" is a grey "private node" pill for Bea, and her Library gains no node.
      const pill = rowEditor(b, PACK).locator('.inline-link')
      await expect(pill).toHaveCount(1)
      await expect(pill).toHaveAttribute('data-private', '')
      await expect(pill).toHaveText('private node')
      // Grey, with no line through it: the node is there, only not in Bea's workspace.
      expect(await pill.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe('none')
      expect(await rowText(b, PACK)).toBe('Pack [private node] and maps')
      expect(await rowText(pair.a, PACK)).toBe('Pack [Camping list] and maps')
      const library = Object.fromEntries(workspaceFiles(wb.dir))
      expect(JSON.stringify(library)).not.toContain(CAMPING)
      await gotoSection(b, 'Library')
      await expect(b.locator(`${MAIN} .outline-item-row`, { hasText: 'Camping list' })).toHaveCount(0)
      await expect(b.locator(`${MAIN} .outline-item-row`, { hasText: 'private node' })).toHaveCount(0)

      // Ana's Share window lists Bea, and its buttons sit on their rows' text in both themes.
      await shareTrip(pair.a, null)
      await expect(dialogOf(pair.a).locator('.share-person', { hasText: BEA })).toContainText('Can edit', { timeout: 15_000 })
      const waiting = dialogOf(pair.a).locator('.share-person').filter({ hasText: 'Invitation · not used yet' }).first()
      for (const theme of THEMES) {
        await setTheme(pair.a, theme)
        expectWithin(
          'the Cancel invitation button against "Invitation"',
          theme,
          centre(await textInk(pair.a, waiting, 'ancel')) - centre(await textInk(pair.a, waiting, 'nvitation')),
        )
      }
      await setTheme(pair.a, 'light')
      await closeShare(pair.a)

      // A third person, on a workspace like Bea's, with the link Bea used is told so, with Ana's name.
      const cai = await pair.third(BEA_TREE)
      await askToJoin(cai.page, pair.link, 'Cai Rocha')
      await expect(dialogOf(cai.page)).toContainText(`This invitation was used already. Ask ${ANA} for a new one.`, { timeout: 30_000 })
    })
  })

  test('text typed in one app appears in the other, both ways', async () => {
    await withPair(async (pair) => {
      await typeAt(pair.a, FERRY, 'Book the ferry'.length, ' on Friday')
      await bothShow(pair, FERRY, 'Book the ferry on Friday')
      await typeAt(pair.b, CALL, 'Call the harbour office'.length, ' soon')
      await bothShow(pair, CALL, 'Call the harbour office soon')
      // How long one letter takes to reach the other screen, as the test sees it (CDP's round trips included).
      await selectIn(pair.a, CALL, 'Call the harbour office soon'.length)
      const started = Date.now()
      await pair.a.keyboard.type('!')
      await expect.poll(() => rowText(pair.b, CALL), { intervals: [5] }).toBe('Call the harbour office soon!')
      console.log(`[shared] one letter from Ana's screen to Bea's: ${Date.now() - started} ms`)
      await agree(pair)
    })
  })

  test('Bea’s caret keeps its place for text Ana types before it, at it and after it', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(b, CALL, 'Call the '.length)
      await typeAt(a, CALL, 0, 'Now ')
      await expect.poll(() => rowText(b, CALL)).toBe('Now Call the harbour office')
      await b.keyboard.type('1')
      await bothShow(pair, CALL, 'Now Call the 1harbour office')
      // Exactly at Bea's caret, now after the "1": the caret stays before what arrives.
      await typeAt(a, CALL, 'Now Call the 1'.length, 'X')
      await expect.poll(() => rowText(b, CALL)).toBe('Now Call the 1Xharbour office')
      await b.keyboard.type('2')
      await bothShow(pair, CALL, 'Now Call the 12Xharbour office')
      await typeAt(a, CALL, 'Now Call the 12Xharbour office'.length, ' today')
      await expect.poll(() => rowText(b, CALL)).toBe('Now Call the 12Xharbour office today')
      await b.keyboard.type('3')
      await bothShow(pair, CALL, 'Now Call the 123Xharbour office today')
      await agree(pair)
    })
  })

  test('a word Bea selected stays selected while Ana types around it', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(b, FERRY, 'Book the '.length, 'Book the ferry'.length)
      expect(await selected(b)).toBe('ferry')
      await typeAt(a, FERRY, 0, 'Please ')
      await expect.poll(() => rowText(b, FERRY)).toBe('Please Book the ferry')
      expect(await selected(b)).toBe('ferry')
      await typeAt(a, FERRY, 'Please Book the '.length, 'big ')
      await expect.poll(() => rowText(b, FERRY)).toBe('Please Book the big ferry')
      expect(await selected(b)).toBe('ferry')
      await typeAt(a, FERRY, 'Please Book the big ferry'.length, ' today')
      await expect.poll(() => rowText(b, FERRY)).toBe('Please Book the big ferry today')
      expect(await selected(b)).toBe('ferry')
      await b.keyboard.type('boat')
      await bothShow(pair, FERRY, 'Please Book the big boat today')
      await agree(pair)
    })
  })

  // The tint's rules name the editor bound to the node's copy (`[data-shared]` in styles/shared.css), and the text
  // inside it takes the tint from the editor: a mention's label as well as the words around it.
  test('a stretch Bea selects shows in Ana’s row as a tint behind it, over a mention as over words, and goes when she lets it go', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const row = rowEditor(a, PACK)
      const grounds = async () => ({
        mention: await mainColour(a, present(await row.locator('.inline-link').boundingBox())),
        words: await mainColour(a, await textBox(row, ' and')),
        after: await mainColour(a, await textBox(row, 'maps')),
      })
      const before = await grounds()
      // From before the mention to past " and", as Bea's window shows it: "private node" is as long as "Camping list".
      await selectIn(b, PACK, 'Pack '.length, 'Pack private node and'.length)
      await expect(a.locator(`${MAIN} .outline-item-row[data-row-block-id="${PACK}"] .shared-caret`)).toHaveCount(1)
      await expect.poll(async () => colourDistance((await grounds()).words, before.words)).toBeGreaterThan(0.02)
      const tinted = await grounds()
      console.log(`[tint] words ${colourDistance(tinted.words, before.words).toFixed(3)}, mention ${colourDistance(tinted.mention, before.mention).toFixed(3)}`)
      expect(colourDistance(tinted.mention, before.mention), 'the mention takes the tint').toBeGreaterThan(0.02)
      expect(colourDistance(tinted.after, before.after), '"maps", past the selection, keeps its ground').toBeLessThan(0.005)
      // Bea's selection down to a caret: the tint goes.
      await selectIn(b, PACK, 'Pack'.length)
      await expect.poll(async () => colourDistance((await grounds()).words, before.words)).toBeLessThan(0.005)
      expect(colourDistance((await grounds()).mention, before.mention)).toBeLessThan(0.005)
    })
  })

  test('a mention stays one mention in both apps when each types on one side of it', async () => {
    await withPair(async (pair) => {
      await typeAt(pair.a, PACK, 'Pack '.length, 'the ')
      await bothShow(pair, PACK, 'Pack the [Camping list] and maps', 'Pack the [private node] and maps')
      // "private node" is as long as "Camping list": the same offset in both.
      await typeAt(pair.b, PACK, 'Pack the private node'.length, ' gear')
      await bothShow(pair, PACK, 'Pack the [Camping list] gear and maps', 'Pack the [private node] gear and maps')
      for (const page of [pair.a, pair.b]) {
        const pills = rowEditor(page, PACK).locator('.inline-link')
        await expect(pills).toHaveCount(1)
        await expect(pills).toHaveAttribute('data-link-id', CAMPING)
      }
      await expect(rowEditor(pair.b, PACK).locator('.inline-link')).toHaveAttribute('data-private', '')
      await expect(rowEditor(pair.a, PACK).locator('.inline-link[data-private]')).toHaveCount(0)
      await agree(pair)
    })
  })

  test('a day Ana mentions reads as that day to Bea, whose Calendar hasn’t made it, and opens there', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const year = new Date().getFullYear() + 2
      await typeAt(a, FERRY, 'Book the ferry'.length, ` for @15 January ${String(year)}`)
      const day = a.locator('.mention-autocomplete-item').filter({ hasText: '15 January' }).first()
      await expect(day).toBeVisible()
      // Everyone names a day alike, so the menu has nothing to say of who sees it.
      await expect(day.locator('.suggestion-row-note')).toHaveCount(0)
      await day.click()
      for (const page of [a, b]) {
        const pill = rowEditor(page, FERRY).locator('.inline-link')
        await expect(pill).toHaveText(/^\w+day, 15 January$/, { timeout: 15_000 })
        await expect(pill).toHaveAttribute('data-link-id', `00000000-0000-0000-0003-0000${String(year)}0115`)
        await expect(pill).not.toHaveAttribute('data-private', '')
        await expect(pill).not.toHaveAttribute('data-trashed', 'true')
        expect(await pill.evaluate((el) => getComputedStyle(el, '::after').content)).toBe(`" ${String(year)}"`)
      }
      await agree(pair)
      await rowEditor(b, FERRY).locator('.inline-link').click()
      await expect(b.locator(`${MAIN} .section-title`).first()).toContainText('15 January')
    })
  })

  test('a formula of Bea’s that reads a node of hers alone says so to Ana, and names Bea', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(b, FERRY, 'Book the ferry'.length, ' {=@Garden')
      const choice = b.locator('.formula-picker [role="option"]').filter({ hasText: 'Garden jobs' }).first()
      await expect(choice).toBeVisible()
      await expect(choice.locator('.suggestion-row-note')).toHaveText(`${ANA} sees: private node`)
      await choice.click()
      await b.keyboard.type('*2}', { delay: 40 })
      const chip = rowEditor(a, FERRY).locator('[data-formula-key]')
      await expect(chip).toHaveAttribute('data-formula-value', '#REF!', { timeout: 15_000 })
      await expect(chip).toHaveAttribute('data-formula-words', `This formula reads a node ${BEA} hasn’t shared.`)
      await expect(chip.locator('.inline-link')).toHaveAttribute('data-private', '')
      // Bea's caret stands after the formula, wherever its result ends: the row was measured before it came.
      const right = async (at: Locator) => at.evaluate((el) => el.getBoundingClientRect().right)
      await expect.poll(async () => (await right(a.locator('.shared-caret-line'))) - (await right(chip))).toBeGreaterThan(-3)
      await agree(pair)
    })
  })

  test('bold made by Ana while Bea types inside the same words holds Bea’s letters, in both apps', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(b, FERRY, 'Book the fer'.length)
      await selectIn(a, FERRY, 'Book '.length, 'Book the ferry'.length)
      // At once: Bea types two letters a little apart while Ana makes the words bold.
      await Promise.all([b.keyboard.type('XY', { delay: 60 }), a.keyboard.press('ControlOrMeta+b')])
      await bothShow(pair, FERRY, 'Book the ferXYry')
      for (const page of [a, b]) await expect.poll(() => rowEditor(page, FERRY).locator('.em-bold').allInnerTexts()).toEqual(['the ferXYry'])
      await expect.poll(() => indexed(b, FERRY)).toBe('Book *the ferXYry*')
      await expect.poll(() => indexed(a, FERRY)).toBe('Book *the ferXYry*')
    })
  })

  test('the title Ana types on the node’s page changes Bea’s title', async () => {
    await withPair(
      async (pair) => {
        const { a, b } = pair
        await tripRow(a).locator('.outline-item-bullet').first().dblclick()
        await expect(a.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
        await a.locator(`${MAIN} .hoist-title`).click()
        await a.keyboard.press(lineEndKey)
        await a.keyboard.type(' for June')
        await expect(a.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan for June'])
        await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan for June'])
        await expect.poll(() => sharedFileOf(pair.wb.dir)).toContain('Trip plan for June')
      },
      { placed: true },
    )
  })

  // From a composition's start to its end, the row holds text from elsewhere and sends none of its own; other rows don't wait.
  test('a dead-key accent holds Ana’s text in its row until it ends, while her text in another row shows at once', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(b, CALL, 'Call the harbour office'.length, ' caf')
      await bothShow(pair, CALL, 'Call the harbour office caf')
      const heard = await listen(b, CALL)
      await reporting(heard, async () => {
        const ime = await b.context().newCDPSession(b)
        await ime.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
        await expect.poll(() => rowText(b, CALL)).toBe('Call the harbour office caf´')
        await typeAt(a, CALL, 0, 'Now ')
        await typeAt(a, FERRY, 'Book the ferry'.length, ' early')
        await expect.poll(() => rowText(b, FERRY)).toBe('Book the ferry early')
        await expect.poll(() => indexed(b, CALL)).toBe('Now Call the harbour office caf')
        expect(await rowText(b, CALL)).toBe('Call the harbour office caf´')
        expect(await rowText(a, CALL)).toBe('Now Call the harbour office caf')
        await ime.send('Input.insertText', { text: 'é' })
        await bothShow(pair, CALL, 'Now Call the harbour office café')
        await agree(pair)
      })
    })
  })

  // A Japanese word through an input method: three steps, Ana typing between them in the row and in another.
  test('a composition in three steps holds Ana’s text in its row until the word is chosen', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(b, FERRY, 'Book the ferry'.length, ' to ')
      await bothShow(pair, FERRY, 'Book the ferry to ')
      const heard = await listen(b, FERRY)
      await reporting(heard, async () => {
        const ime = await b.context().newCDPSession(b)
        await ime.send('Input.imeSetComposition', { text: 'k', selectionStart: 1, selectionEnd: 1 })
        await typeAt(a, FERRY, 0, 'Please ')
        // The index keeps a row's text without its trailing spaces, as the file does.
        await expect.poll(() => indexed(b, FERRY)).toBe('Please Book the ferry to')
        expect(await rowText(b, FERRY)).toBe('Book the ferry to k')

        await ime.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 })
        await typeAt(a, CALL, 'Call the harbour office'.length, ' soon')
        await expect.poll(() => rowText(b, CALL)).toBe('Call the harbour office soon')
        await typeAt(a, FERRY, 'Please Book the '.length, 'big ')
        await expect.poll(() => indexed(b, FERRY)).toBe('Please Book the big ferry to')
        expect(await rowText(b, FERRY)).toBe('Book the ferry to か')

        await ime.send('Input.imeSetComposition', { text: 'かん', selectionStart: 2, selectionEnd: 2 })
        expect(await rowText(b, FERRY)).toBe('Book the ferry to かん')
        expect(await rowText(a, FERRY)).toBe('Please Book the big ferry to ')

        await ime.send('Input.insertText', { text: '漢' })
        await bothShow(pair, FERRY, 'Please Book the big ferry to 漢')
        await agree(pair)
      })
    })
  })

  // The `@` menu keeps a place in the row: text from elsewhere waits while it is open, and the pick lands where it was typed.
  test('a mention picked from the @ menu while Ana types before it lands where Bea typed it', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(b, FERRY, 'Book the ferry'.length, ' with @Ga')
      const choice = b.locator('.mention-autocomplete-item').filter({ hasText: 'Garden jobs' }).first()
      await choice.waitFor()
      // The menu says what Ana will see of a node she doesn't have.
      await expect(choice.locator('.suggestion-row-note')).toHaveText(`${ANA} sees: private node`)
      // While the menu is open the row sends none of its own text either: Ana has what Bea typed before it opened.
      await expect.poll(() => rowText(a, FERRY)).toMatch(/^Book the ferry with @?$/)
      await typeAt(a, FERRY, 0, 'Please ')
      await expect.poll(() => indexed(b, FERRY)).toMatch(/^Please Book the ferry with ?@?$/)
      expect(await rowText(b, FERRY)).toBe('Book the ferry with @Ga')
      await choice.click()
      // Bea's "Garden jobs" is hers alone: Ana sees a private node.
      await bothShow(pair, FERRY, 'Please Book the ferry with [private node]', 'Please Book the ferry with [Garden jobs]')
      for (const page of [a, b]) await expect(rowEditor(page, FERRY).locator('.inline-link')).toHaveCount(1)
      await agree(pair)
    })
  })

  test('Bea sees Ana’s caret with her name, each node’s bullet shows the other’s initial, and both sit on the text in both themes', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      // Ana's caret after "Book": its flag names her.
      await selectIn(a, FERRY, 'Book'.length)
      const caret = b.locator(`${MAIN} .outline-item-row[data-row-block-id="${FERRY}"] .shared-caret`)
      await expect(caret).toHaveCount(1)
      await expect(caret).toHaveAttribute('data-flag', '')
      await expect(caret.locator('.shared-flag')).toHaveText(ANA)
      // The flag goes 2 s after the caret last moved; the line stays.
      await expect(caret).not.toHaveAttribute('data-flag', '', { timeout: 5000 })
      await b.mouse.move(0, 0)
      const row = rowEditor(b, FERRY)
      for (const theme of THEMES) {
        await setTheme(b, theme)
        await stillCarets(b)
        expectWithin('Ana’s caret against the "B" beside it', theme, centre(await elementInk(b, caret, 1)) - centre(await textInk(b, row, 'B')))
      }
      await setTheme(b, 'light')

      // Bea's name stands whole over the first row under "Trip plan" in Ana's Notebook, whose list clips its rows (#2183).
      await selectIn(b, FERRY, 'Book'.length)
      const beas = a.locator(`${MAIN} .outline-item-row[data-row-block-id="${FERRY}"] .shared-caret`)
      await expect(beas).toHaveCount(1)
      // The name comes for the pointer beside the caret, which takes no press itself.
      await expect(beas).not.toHaveAttribute('data-flag', '', { timeout: 5000 })
      const line = present(await beas.boundingBox())
      await a.mouse.move(line.x + line.width / 2, line.y + line.height / 2)
      await expect(beas).toHaveAttribute('data-flag', '')
      await expect(beas.locator('.shared-flag')).toHaveCSS('opacity', '1')
      const flag = present(await beas.locator('.shared-flag').boundingBox())
      expect(flag.y, 'the name stands past its list’s edge').toBeLessThan(
        present(await beas.locator('xpath=ancestor::*[contains(@class,"outline-item-children")][1]').boundingBox()).y,
      )
      const strip = (y: number) => mainColour(a, { x: flag.x + flag.width / 4, y, width: flag.width / 2, height: 2 })
      expect(await strip(flag.y), 'its top edge is painted as its foot is').toEqual(await strip(flag.y + flag.height - 2))
      await a.mouse.move(0, 0)

      // Ana's bullet for the node shows Bea's initial, on Bea's colour while Bea has a caret in the node.
      await selectIn(b, CALL, 'Call'.length)
      const disc = tripRow(a).locator('.shared-disc')
      await expect(disc).toHaveText('B')
      await expect(disc).toHaveAttribute('data-here', '')
      await expect(tripRow(a).locator('.shared-discs')).toHaveAttribute('title', `Shared with ${BEA}`)
      for (const theme of THEMES) {
        await setTheme(a, theme)
        expectWithin(
          'Bea’s initial against the "T" of the title',
          theme,
          centre(await discLetterInk(a, disc)) - centre(await textInk(a, tripRow(a).locator('.block-editor-input').first(), 'T')),
        )
      }
      await setTheme(a, 'light')
    })
  })

  // Bea's caret is Aleph's own in her colour (#2343): measured against Ana's own caret, at the same letter of the same row.
  test('Bea’s caret has the look and the motion of Ana’s own, in Bea’s colour, and a press on it lands in the text', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      const at = 'Book'.length
      const beas = a.locator(`${MAIN} .outline-item-row[data-row-block-id="${FERRY}"] .shared-caret`)
      const own = a.locator('.drawn-caret')
      for (const theme of THEMES) {
        await setTheme(a, theme)
        await selectIn(a, FERRY, at)
        await expect(own).toBeVisible()
        await stillCarets(a)
        const mine = { look: await caretLook(own), box: present(await own.boundingBox()), ink: await elementInk(a, own, 1) }
        // Ana goes to another row, and Bea puts her caret where Ana's was.
        await selectIn(a, CALL, 0)
        await selectIn(b, FERRY, at)
        await expect(beas).toHaveCount(1)
        await expect(beas).not.toHaveAttribute('data-flag', '', { timeout: 5000 })
        await stillCarets(a)
        const line = beas.locator('.shared-caret-line')
        const hers = { look: await caretLook(line), box: present(await line.boundingBox()), ink: await elementInk(a, line, 1) }
        const { colour: myColour, ...myLook } = mine.look
        const { colour: herColour, ...herLook } = hers.look
        expect(herLook, `${theme}: the shape and the breath`).toEqual(myLook)
        expect(herColour, `${theme}: her colour`).not.toBe(myColour)
        for (const side of ['x', 'y', 'width', 'height'] as const)
          expect(Math.abs(hers.box[side] - mine.box[side]), `${theme}: ${side} of the box`).toBeLessThanOrEqual(0.5)
        for (const edge of ['left', 'right', 'top', 'bottom'] as const)
          expect(Math.abs(hers.ink[edge] - mine.ink[edge]), `${theme}: ${edge} of the ink`).toBeLessThanOrEqual(0.5)

        // A press on her caret puts Ana's own there.
        await a.mouse.click(hers.box.x + hers.box.width / 2, hers.box.y + hers.box.height / 2)
        await expect.poll(() => ownCaret(a)).toEqual({ row: FERRY, at })
        await b.locator(`${MAIN} .outline-item-row[data-row-block-id="${CALL}"] .block-editor-input`).click()
      }
      await setTheme(a, 'light')
    })
  })

  test('⌘Z in Ana’s app takes back her last words and leaves Bea’s', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(a, FERRY, 'Book the ferry'.length, ' on Friday')
      await bothShow(pair, FERRY, 'Book the ferry on Friday')
      await typeAt(b, FERRY, 'Book the ferry on Friday'.length, ' soon')
      await bothShow(pair, FERRY, 'Book the ferry on Friday soon')
      await rowEditor(a, FERRY).click()
      for (let press = 0; press < 3 && (await rowText(a, FERRY)).includes('Friday'); press++) {
        await a.keyboard.press('ControlOrMeta+z')
        await a.waitForTimeout(300)
      }
      await bothShow(pair, FERRY, 'Book the ferry soon')
      await agree(pair)
    })
  })

  // Each press is checked by itself: a mark that ends no step of its own leaves the typing before it out of reach (#2111).
  test('⌘Z in Ana’s app takes back a bold and then the words she typed before it, and redo brings both back in order', async () => {
    await withPair(async (pair) => {
      const { a } = pair
      await typeAt(a, FERRY, 'Book the ferry'.length, ' on Friday')
      await selectIn(a, FERRY, 0, 'Book'.length)
      await a.keyboard.press('ControlOrMeta+b')
      await bothShowBold(pair, 'Book the ferry on Friday', ['Book'])
      await a.keyboard.press('ControlOrMeta+z')
      await bothShowBold(pair, 'Book the ferry on Friday', [])
      await a.keyboard.press('ControlOrMeta+z')
      await bothShowBold(pair, 'Book the ferry', [])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothShowBold(pair, 'Book the ferry on Friday', [])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothShowBold(pair, 'Book the ferry on Friday', ['Book'])
      await agree(pair)
    })
  })

  test('⌘Z in Ana’s app takes back her bold and her words around what Bea typed between them, and Bea’s words stay', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await typeAt(a, FERRY, 'Book the ferry'.length, ' on Friday')
      await bothShow(pair, FERRY, 'Book the ferry on Friday')
      await typeAt(b, FERRY, 'Book the ferry on Friday'.length, ' soon')
      await bothShow(pair, FERRY, 'Book the ferry on Friday soon')
      await selectIn(a, FERRY, 0, 'Book'.length)
      await a.keyboard.press('ControlOrMeta+b')
      await bothShowBold(pair, 'Book the ferry on Friday soon', ['Book'])
      await a.keyboard.press('ControlOrMeta+z')
      await bothShowBold(pair, 'Book the ferry on Friday soon', [])
      await a.keyboard.press('ControlOrMeta+z')
      await bothShowBold(pair, 'Book the ferry soon', [])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothShowBold(pair, 'Book the ferry on Friday soon', [])
      await a.keyboard.press('ControlOrMeta+Shift+z')
      await bothShowBold(pair, 'Book the ferry on Friday soon', ['Book'])
      await agree(pair)
    })
  })

  // SN2 step 4: a row Enter makes is in Ana's copy of the node in the frame it shows, so its editor is bound from the start.
  test('Enter makes a row both apps show, its editor bound in the frame it appears, and a split’s two halves reach Bea', async () => {
    await withPair(
      async (pair) => {
        const { a, b } = pair
        // Measured beside Enter in Ana's own row, outside the node, three times each.
        for (let i = 0; i < 3; i++) {
          await selectIn(a, CAMPING, 'Camping list'.length)
          await pressEnter(a, CAMPING, false)
          await a.keyboard.press('Backspace')
        }
        const timed = []
        for (let i = 0; i < 3; i++) {
          await selectIn(a, PACK, 'Pack Camping list and maps'.length)
          timed.push(await pressEnter(a, PACK))
          await a.keyboard.press('Backspace')
        }
        await selectIn(a, FERRY, 'Book the ferry'.length)
        const made = await pressEnter(a, FERRY)
        for (const enter of [...timed, made]) expect(enter.frames).toBe(enter.focused)
        await a.keyboard.type('Bring the tickets')
        await bothShow(pair, made.id, 'Bring the tickets')
        // In the middle of a row, the words after the caret go to the new row.
        await selectIn(a, CALL, 'Call the'.length)
        const tail = await pressEnter(a, CALL)
        await bothShow(pair, CALL, 'Call the')
        await bothShow(pair, tail.id, 'harbour office')
        // Bea's new row, at the end of hers, reaches Ana.
        await selectIn(b, tail.id, 'harbour office'.length)
        const hers = await pressEnter(b, tail.id)
        await b.keyboard.type('Ask about bikes')
        await bothShow(pair, hers.id, 'Ask about bikes')
        await agree(pair)
        for (const dir of [pair.wa.dir, pair.wb.dir]) await expect.poll(() => sharedFileOf(dir).match(/^\* /gm)?.length).toBe(6)
        expect(sharedFileOf(pair.wb.dir)).toContain('Bring the tickets\n')
      },
      { placed: true },
    )
  })

  // #2342: a caret at a row's start went to the other app as held by the row's first letter, and was drawn after it.
  test('a caret stands at the same letter in both apps after a split, at a row’s start, when Ana splits the row before Bea’s caret and types before it', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      // Ana splits "Call the harbour office" after "Call the": her caret starts the new row, and Bea sees it there.
      await selectIn(a, CALL, 'Call the'.length)
      const tail = await pressEnter(a, CALL)
      await bothShow(pair, tail.id, 'harbour office')
      await sameCaret(a, b, tail.id, 0)
      // Bea's caret after the new row's first letter, at its start and at a word's end: Ana sees each where Bea has it.
      for (const at of [1, 0, 'harbour'.length]) {
        await selectIn(b, tail.id, at)
        await sameCaret(b, a, tail.id, at)
      }
      // Ana splits the row before Bea's caret, after "harbour": Bea's letters go to the new row, and her caret goes with them (#2356).
      await selectIn(b, tail.id, 'harbour off'.length)
      await sameCaret(b, a, tail.id, 'harbour off'.length)
      await selectIn(a, tail.id, 'harbour'.length)
      const office = await pressEnter(a, tail.id)
      await bothShow(pair, tail.id, 'harbour')
      await bothShow(pair, office.id, 'office')
      await sameCaret(b, a, office.id, 'off'.length)
      // Ana types before Bea's caret: it keeps its letter in both apps, and Bea types on from it.
      await typeAt(a, office.id, 0, 'the ')
      await bothShow(pair, office.id, 'the office')
      await sameCaret(b, a, office.id, 'the off'.length)
      await b.keyboard.type('-')
      await bothShow(pair, office.id, 'the off-ice')

      // The other way round: Bea splits before Ana's caret. A caret before the split stays.
      await selectIn(a, FERRY, 'Book the fer'.length)
      await sameCaret(a, b, FERRY, 'Book the fer'.length)
      await selectIn(b, FERRY, 'Book'.length)
      const ferry = await pressEnter(b, FERRY)
      await bothShow(pair, ferry.id, 'the ferry')
      await sameCaret(a, b, ferry.id, 'the fer'.length)
      await selectIn(a, ferry.id, 'th'.length)
      await sameCaret(a, b, ferry.id, 'th'.length)
      await selectIn(b, ferry.id, 'the'.length)
      const last = await pressEnter(b, ferry.id)
      await bothShow(pair, last.id, 'ferry')
      await sameCaret(a, b, ferry.id, 'th'.length)
      await agree(pair)
    })
  })

  // D45: an undo of Enter takes the row away where nobody else changed it since, and leaves it where Bea has typed in it.
  test('Ana’s undo of Enter takes the new row away in both apps, and once Bea has typed in it the row stays and a toast says why', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await selectIn(a, FERRY, 'Book the ferry'.length)
      const first = await pressEnter(a, FERRY)
      await expect(rowEditor(b, first.id)).toHaveCount(1, { timeout: 15_000 })
      await a.keyboard.press('ControlOrMeta+z')
      for (const page of [a, b]) await expect(rowEditor(page, first.id)).toHaveCount(0, { timeout: 15_000 })

      await selectIn(a, FERRY, 'Book the ferry'.length)
      const second = await pressEnter(a, FERRY)
      await expect(rowEditor(b, second.id)).toHaveCount(1, { timeout: 15_000 })
      await rowEditor(b, second.id).click()
      await b.keyboard.type('Bring the tickets')
      await bothShow(pair, second.id, 'Bring the tickets')
      await a.keyboard.press('ControlOrMeta+z')
      await expect(a.getByText('Undo left Bea Sousa’s later changes as they are.')).toBeVisible()
      await a.waitForTimeout(1000)
      for (const page of [a, b]) await expect(rowEditor(page, second.id)).toHaveCount(1)
      await bothShow(pair, second.id, 'Bring the tickets')
      await agree(pair)
    })
  })

  test('Bea quits, Ana types, and Bea opens again with the text in her row and her file', async () => {
    await withPair(
      async (pair) => {
        const { wb } = pair
        await wb.relaunch(async () => {
          await typeAt(pair.a, FERRY, 'Book the ferry'.length, ' on Friday')
          await expect.poll(() => indexed(pair.a, FERRY)).toBe('Book the ferry on Friday')
        })
        const opened = Date.now()
        // The passphrase store keeps her key locked until she opens it.
        await unlockKey(pair.b)
        await expect.poll(() => indexed(pair.b, FERRY), { timeout: 60_000 }).toBe('Book the ferry on Friday')
        console.log(`[shared] Bea's index caught up ${Date.now() - opened} ms after she opened again`)
        await expect.poll(() => sharedFileOf(wb.dir)).toContain('Book the ferry on Friday\n')
        await openTrip(pair.b)
        await expect.poll(() => rowText(pair.b, FERRY)).toBe('Book the ferry on Friday')
        // And her app still shares: her words reach Ana.
        await typeAt(pair.b, FERRY, 'Book the ferry on Friday'.length, ' early')
        await bothShow(pair, FERRY, 'Book the ferry on Friday early')
      },
      { placed: true },
    )
  })

  test('while the relay is down Ana’s app shows “not yet sent”, and Bea has the text within 5 s of its return', async () => {
    await withPair(async (pair) => {
      const { a, b } = pair
      await pair.relay.halt()
      await typeAt(a, CALL, 'Call the harbour office'.length, ' soon')
      await expect.poll(() => indexed(a, CALL)).toBe('Call the harbour office soon')
      const unsent = tripRow(a).locator('.shared-unsent[data-shown]')
      await expect(unsent).toHaveCount(1, { timeout: 10_000 })
      await expect(unsent).toHaveAttribute('title', /not yet sent/)
      expect(await rowText(b, CALL)).toBe('Call the harbour office')
      await pair.relay.resume()
      const back = Date.now()
      await expect.poll(() => rowText(b, CALL), { intervals: [20], timeout: 5000 }).toBe('Call the harbour office soon')
      console.log(`[shared] Bea had Ana's text ${Date.now() - back} ms after the relay was back`)
      await expect(unsent).toHaveCount(0, { timeout: 10_000 })
      await typeAt(b, CALL, 'Call the harbour office soon'.length, '!')
      await bothShow(pair, CALL, 'Call the harbour office soon!')
    })
  })

  test('an edit of Bea’s shared file made outside Aleph reaches Ana’s row', async () => {
    await withPair(
      async (pair) => {
        const file = join(pair.wb.dir, 'shared', `${TRIP}.org`)
        await expect.poll(() => sharedFileOf(pair.wb.dir)).toContain('Call the harbour office\n')
        writeFileSync(file, readFileSync(file, 'utf8').replace('Call the harbour office\n', 'Call the harbour office twice\n'), 'utf8')
        await bothShow(pair, CALL, 'Call the harbour office twice')
        await agree(pair)
      },
      { placed: true },
    )
  })
})
