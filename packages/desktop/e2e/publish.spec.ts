// Publishing a node, end to end (docs/plans/n4-publish.md, step 12): the row
// menu's entries, the flow from "Publish…" on a computer with no identity
// (N1's set-up, the sheet's check, the instance, the handle) to the dialog,
// the publish itself and what a reader sees on the instance, a change, a row
// added and one deleted, Unpublish, an instance that doesn't answer, and a
// relaunch. The instance is the test's own (`test-support/scratch-instance.ts`),
// started once, emptied before each test and stopped by its pid at the end.
//
// The page shows a row's parts as its author sees them (Q1, step 16): the
// published list carries an icon, a ticked task, a tag and a note, and a
// reader's window holds the task's box and the title's icon on their text's
// capitals, read from the pixels in both colour schemes.
//
// A day of the Calendar is named in the dialog and the toast as its page's
// title names it, with its year, since Settings keeps the name.
//
// The row's mark is step 13's, so a node's state is read here from the menu's
// entries (section 4.12's table) and from the main process's view.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { checkSignedBlock } from '@aleph/identity'
import { TAGS_BLOCK_ID, present } from '@aleph/shared'
import { publishingOn } from '../electron/main/published/gate.js'
import { drawer, heading } from '../test-support/org-headings.js'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { centreBelow, colourDistance, elementInk, mainColour, oklabLightness, pixelsIn, textInk, type Clip, type Rgb } from './ink.js'
import {
  ALL,
  BEA,
  BOOKS,
  LIST,
  NOTES,
  NOTE_TEXT,
  READING_LIST,
  TITLES,
  WITHIN,
  addressOf,
  bodyOf,
  buttonOf,
  choose,
  claimHandle,
  confirmInstance,
  dialogOf,
  envFor,
  pageStatus,
  personOf,
  publishList,
  publishingEntries,
  refusalOf,
  setUpIdentity,
  showRow,
  titleOf,
  toNotebook,
  toastOf,
  typeAtEnd,
} from './publishing.js'
import { CALENDAR_NOW, datetree, dayName } from './calendar-days.js'
import { HIDDEN_WINDOW, gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'

/**
 * The list's icon. Its picture fills the emoji's square, so its ink is the box
 * the page places. The books of 📚 fill less of theirs, 2 px short of its foot
 * and 1 px short of its top at the title's size, which puts their ink's middle
 * half a pixel higher, where no rule of the page can see it.
 */
const ICON = '🌒'
const TAG = 'fiction'
const NOTE = 'Borrowed from the harbour library'
const TAG_BLOCK = 'ae000009-0000-4000-a000-000000000001'

/** `source` with its one `from` taken for `to`, failing when the fixture no longer holds `from`. */
function dressed(source: string, from: string, to: string): string {
  if (source.split(from).length !== 2) throw new Error(`the fixture holds no single ${JSON.stringify(from)}`)
  return source.replace(from, to)
}

/** The ticked book, the tagged one, the one with a note and the one still to read. */
const TICKED = present(TITLES[0])
const TAGGED = present(TITLES[1])
const NOTED = present(TITLES[2])
const UNREAD = present(TITLES[3])

/** Ana's reading list with Q1's parts: the list's icon, the first book ticked, the second tagged, the third with a note, the fourth unticked. */
const DRESSED_LIST =
  [
    [`*** Reading list\n${drawer(LIST)}`, `*** Reading list\n${drawer(LIST, `:ICON: ${ICON}\n`)}`],
    [`**** ${TICKED}\n`, `**** DONE ${TICKED}\n`],
    [`**** ${TAGGED}\n`, `**** ${TAGGED}  :${TAG}:\n`],
    [`**** ${NOTED}\n${drawer(present(BOOKS[2]))}`, `**** ${NOTED}\n${drawer(present(BOOKS[2]))}${NOTE}\n`],
    [`**** ${UNREAD}\n`, `**** TODO ${UNREAD}\n`],
  ].reduce((source, [from, to]) => dressed(source, present(from), present(to)), READING_LIST) +
  heading(2, 'Tags', TAGS_BLOCK_ID) +
  heading(3, TAG, TAG_BLOCK)

/**
 * How far, in CSS px, the icon's middle may stand from the title's capitals':
 * 0.75 on the Mac, as for every mark beside text. Linux's Noto draws its
 * picture lower than Apple Color Emoji, by 1.5 to 2 px at a title's size
 * (`page-icons.spec.ts`), so it keeps the room that spec gives it.
 */
const ICON_ON_CAPITALS = process.platform === 'darwin' ? 0.75 : 2.5

/** The least distance from the ground, in OKLab, at which a mark reads. */
const READS = 0.07

/** An element's text colour, which the page takes from the reader's system: an opaque `rgb()`. */
async function textColour(element: Locator): Promise<Rgb> {
  const [r, g, b] = await element.evaluate((el) => (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number))
  return [present(r), present(g), present(b)]
}

/**
 * How far a mark stands from `ground`, in OKLab: the distance at least a tenth
 * of the pixels in `area` reach, so that a stray softened pixel counts for
 * nothing and a thin outline still counts.
 */
async function standsFrom(page: Page, box: Clip, ground: Rgb): Promise<number> {
  const pixels = await pixelsIn(page, box)
  const step = 1 / pixels.scale
  const distances: number[] = []
  for (let y = box.y + step / 2; y < box.y + box.height; y += step) {
    for (let x = box.x + step / 2; x < box.x + box.width; x += step) distances.push(colourDistance(pixels.at(x, y), ground))
  }
  distances.sort((a, b) => b - a)
  return present(distances[Math.floor(distances.length / 10)])
}

/** `box` without its outline and corners, where only a tick can draw. */
const insideOf = ({ x, y, width, height }: Clip): Clip => ({ x: x + width * 0.22, y: y + height * 0.22, width: width * 0.56, height: height * 0.56 })

/**
 * The page at `url` in a window of its own, as a stranger's browser opens it: a
 * session apart from Aleph's, with no preload. Hidden where the app's window
 * is (`HIDDEN_WINDOW`), with its painting kept going for the screenshots.
 */
async function readerOf(ws: Workspace, url: string): Promise<Page> {
  const opened = ws.app.waitForEvent('window')
  await ws.app.evaluate(
    ({ BrowserWindow }, { url, show }) => {
      const reader = new BrowserWindow({
        width: 900,
        height: 900,
        show,
        webPreferences: { partition: 'publish-reader', sandbox: true, contextIsolation: true, backgroundThrottling: false },
      })
      void reader.loadURL(url)
    },
    { url, show: HIDDEN_WINDOW !== '1' },
  )
  const reader = await opened
  await reader.waitForLoadState()
  return reader
}

let instance: ScratchInstance

test.beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
})

test.beforeEach(async () => {
  // Each test is a new person, who claims `ana` again on an empty instance.
  await instance.restart({ registration: 'open', wipe: true })
})

test.afterAll(async () => {
  await instance.stop()
})

/** The list's drawer holds the instance's domain. */
const markedIn = (ws: Workspace): boolean =>
  new RegExp(`:ID: ${LIST}\\n(?::[A-Z_]+: .*\\n)*:PUBLISHED: ${instance.domain.replace('.', '\\.')}\\n`).test(workspaceText(ws.dir))

/** Whether the main process counts the list as changed since it was published. */
async function changed(ws: Workspace): Promise<boolean> {
  const view = (await ws.page.evaluate(() => window.aleph.publishedState())) as { changed: string[] }
  return view.changed.includes(LIST)
}

/** A page's text with its tags taken out and its spaces joined. */
const textOf = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

test.describe('publishing a node', () => {
  test.setTimeout(180_000)

  test('1. without ALEPH_IDENTITY the menu offers Publish… only where the channel turns identity on', async () => {
    const ws = await launchWith(READING_LIST, { env: { ...envFor(instance), ALEPH_IDENTITY: '' } })
    try {
      const appName = await ws.app.evaluate(({ app }) => app.getName())
      await toNotebook(ws.page)
      // The view's first answer comes after the window paints: wait for it before reading the menu.
      await ws.page.waitForTimeout(1_000)
      expect(await publishingEntries(ws.page)).toEqual(publishingOn(appName, {}) ? ['Publish…'] : [])
    } finally {
      await ws.close()
    }
  })

  test('2. Publish… with no identity runs N1’s set-up, the sheet’s check, the instance and the handle, then the dialog', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await toNotebook(page)
      expect(await publishingEntries(page)).toEqual(['Publish…'])
      await choose(page, 'Publish…')
      await setUpIdentity(page)
      await confirmInstance(page, instance.domain)
      await expect(bodyOf(page)).toContainText(`Your handle is your address on ${instance.domain}`)
      await expect(dialogOf(page).locator('.publish-handle-affix')).toHaveText(['@', `@${instance.domain}`])
      await dialogOf(page).getByLabel('Handle', { exact: true }).fill('ana')
      await dialogOf(page).getByLabel('Name', { exact: true }).fill('Ana Lima')
      await expect(dialogOf(page).locator('.publish-handle-preview')).toHaveText(`Ana Lima (@ana@${instance.domain})`)
      await claimHandle(page)

      await expect(titleOf(page)).toHaveText('Publish “Reading list”?', { timeout: WITHIN })
      const body = bodyOf(page)
      await expect(body).toContainText('This node and the 39 nodes under it become public.', { timeout: WITHIN })
      await expect(body).toContainText(`Anyone can read them at ${instance.domain}/@ana/${LIST.slice(0, 4)}…`)
      await expect(body).toContainText('1 mention points to a node that stays private, so it’ll read as plain text: Bea.')
      await expect(body).toContainText(`Signed by this computer as Ana Lima (@ana@${instance.domain}).`)
      await expect(buttonOf(page, 'Publish')).toBeEnabled()
    } finally {
      await ws.close()
    }
  })

  test('3. Publish puts the node and every row on the instance, signed, with each row’s parts and the private node’s id nowhere', async () => {
    const ws = await launchWith(DRESSED_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      // The row's fact arrives with the mark's write, a moment after the toast.
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toEqual(['Copy public link', 'Unpublish…'])
      await expect.poll(() => markedIn(ws)).toBe(true)

      const answer = await fetch(addressOf(instance, LIST))
      expect(answer.status).toBe(200)
      const html = await answer.text()
      const text = textOf(html)
      expect(text).toContain('Reading list')
      for (const title of TITLES) expect(text).toContain(title)
      for (const note of NOTE_TEXT) expect(text).toContain(note)
      expect(text).toContain(`Published by Ana Lima (@ana@${instance.domain})`)
      // The parts a reader sees as the author does (step 16): the icon before the title, the ticked box
      // before its book, the tag after its book, and the note under its book.
      expect(text).toContain(`${ICON} Reading list`)
      expect(html).toContain(`<input type="checkbox" disabled checked /> ${TICKED}`)
      expect(text).toContain(`${TAGGED} #${TAG}`)
      expect(html).toContain(`${NOTED}<p class="note">${NOTE}</p>`)
      expect(html).toContain(`<input type="checkbox" disabled /> ${UNREAD}`)
      expect(html.match(/<input /g)).toHaveLength(2)

      const tree = await fetch(`${instance.origin}/v1/blocks/${await personOf(page)}/${LIST}/tree`)
      const json = await tree.text()
      const { blocks, truncated } = JSON.parse(json) as { blocks: Array<{ block: { id: string } }>; truncated: boolean }
      expect(truncated).toBe(false)
      expect(blocks.map((signed) => signed.block.id).sort()).toEqual([...ALL].sort())
      for (const signed of blocks) expect(checkSignedBlock(signed, { removals: [] }), signed.block.id).toMatchObject({ ok: true })
      expect(html).not.toContain(BEA)
      expect(json).not.toContain(BEA)

      await choose(page, 'Copy public link')
      await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(addressOf(instance, LIST))
    } finally {
      await ws.close()
    }
  })

  test('4. a typed word makes the node changed within 5 s, and Publish changes puts the word on its page', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await showRow(page, present(BOOKS[3]), [LIST])
      await typeAtEnd(page, present(BOOKS[3]), ' revisited')
      await expect.poll(() => publishingEntries(page), { timeout: 5_000 }).toEqual(['Publish changes…', 'Copy public link', 'Unpublish…'])

      await choose(page, 'Publish changes…')
      await expect(titleOf(page)).toHaveText('Publish changes to “Reading list”?', { timeout: WITHIN })
      await expect(bodyOf(page)).toContainText('Since you last published, 1 node changed.', { timeout: WITHIN })
      await expect(dialogOf(page).getByRole('button', { name: 'Unpublish…', exact: true })).toBeVisible()
      await buttonOf(page, 'Publish changes').click()
      await expect(toastOf(page)).toContainText('Published your changes to “Reading list”', { timeout: WITHIN })
      expect(textOf(await (await fetch(addressOf(instance, LIST))).text())).toContain('The Lantern Clerk revisited')
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toEqual(['Copy public link', 'Unpublish…'])
    } finally {
      await ws.close()
    }
  })

  test('5. a row added and a row deleted are both counted, and Publish quietly sends them: the new row’s address answers and the deleted one’s says it’s gone', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await showRow(page, present(NOTES[26]), [LIST, present(BOOKS[11])])
      await typeAtEnd(page, present(NOTES[26]), '')
      await page.keyboard.press('Enter')
      await page.keyboard.type('Margins and maps')
      await expect.poll(() => /\* Margins and maps\n:PROPERTIES:\n:ID: (\S+)/.exec(workspaceText(ws.dir))?.[1] ?? null).not.toBeNull()
      const fresh = present(/\* Margins and maps\n:PROPERTIES:\n:ID: (\S+)/.exec(workspaceText(ws.dir))?.[1])
      await choose(page, 'Delete block', present(NOTES[25]))
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toContain('Publish changes…')

      await choose(page, 'Publish changes…')
      const body = bodyOf(page)
      await expect(body).toContainText(/1 (node )?is new/, { timeout: WITHIN })
      await expect(body).toContainText(/1 (node )?is no longer under it, so it stops being public/)
      await expect(body).toContainText('Publish quietly and the people who follow you won’t be told.')
      await buttonOf(page, 'Publish quietly').click()
      await expect(toastOf(page)).toContainText('Quietly published your changes to “Reading list”', { timeout: WITHIN })
      expect(await pageStatus(instance, fresh)).toBe(200)
      expect(await pageStatus(instance, present(NOTES[25]))).toBe(410)
    } finally {
      await ws.close()
    }
  })

  test('6. Unpublish… asks, takes the mark out of the file, and every address says the node is gone', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await choose(page, 'Unpublish…')
      await expect(titleOf(page)).toHaveText('Unpublish “Reading list”?')
      await expect(bodyOf(page)).toContainText(
        'It and the 39 nodes under it stop being public. Anyone who opens their links is told they’re no longer published. Your notes stay as they are.',
        { timeout: WITHIN },
      )
      await buttonOf(page, 'Unpublish').click()
      await expect(toastOf(page)).toContainText('Unpublished “Reading list”', { timeout: WITHIN })
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toEqual(['Publish…'])
      await expect.poll(() => markedIn(ws)).toBe(false)
      expect(workspaceText(ws.dir)).not.toContain(':PUBLISHED:')
      for (const of of ALL) expect(await pageStatus(instance, of), of).toBe(410)
    } finally {
      await ws.close()
    }
  })

  test('7. an instance that doesn’t answer leaves the node changed and the file as it was, and Try again publishes once it is back', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishList(ws, instance)
      await showRow(page, present(BOOKS[3]), [LIST])
      await typeAtEnd(page, present(BOOKS[3]), ' revisited')
      await expect.poll(() => workspaceText(ws.dir)).toContain('The Lantern Clerk revisited')
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toContain('Publish changes…')
      const before = workspaceText(ws.dir)

      await instance.halt()
      await choose(page, 'Publish changes…')
      await expect(titleOf(page)).toHaveText('Publish changes to “Reading list”?', { timeout: WITHIN })
      await buttonOf(page, 'Publish changes').click()
      await expect(refusalOf(page)).toHaveText(`Can’t reach ${instance.domain}. Check your connection, then try again. Nothing was published.`, {
        timeout: WITHIN,
      })
      expect(await changed(ws)).toBe(true)
      expect(workspaceText(ws.dir)).toBe(before)

      await instance.restart({ registration: 'open' })
      await buttonOf(page, 'Try again').click()
      await expect(toastOf(page)).toContainText('Published your changes to “Reading list”', { timeout: WITHIN })
      await expect.poll(() => changed(ws)).toBe(false)
      expect(textOf(await (await fetch(addressOf(instance, LIST))).text())).toContain('The Lantern Clerk revisited')
    } finally {
      await ws.close()
    }
  })

  test('8. after a relaunch the node is published and changed as it was', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await publishList(ws, instance)
      await showRow(ws.page, present(BOOKS[3]), [LIST])
      await typeAtEnd(ws.page, present(BOOKS[3]), ' revisited')
      await expect.poll(() => publishingEntries(ws.page), { timeout: WITHIN }).toContain('Publish changes…')
      const page = await ws.relaunch()
      await toNotebook(page)
      await expect.poll(() => publishingEntries(page), { timeout: WITHIN }).toEqual(['Publish changes…', 'Copy public link', 'Unpublish…'])
      expect(markedIn(ws)).toBe(true)
    } finally {
      await ws.close()
    }
  })

  test('9. on the page, a task’s box reads ticked and unticked, and it and the title’s icon stand on their text’s capitals in both colour schemes', async () => {
    const ws = await launchWith(DRESSED_LIST, { env: envFor(instance) })
    try {
      await publishList(ws, instance)
      const reader = await readerOf(ws, addressOf(instance, LIST))
      const title = reader.locator('h1')
      const ticked = reader.locator('li:has(> input:checked)')
      const unticked = reader.locator('li:has(> input:not(:checked))')
      await expect(title).toHaveText(`${ICON} Reading list`)
      await expect(ticked).toContainText(TICKED)
      await expect(unticked).toContainText(UNREAD)
      await expect(reader.locator('.tag')).toHaveText(`#${TAG}`)
      await expect(reader.locator('.note')).toHaveText(NOTE)
      // A reader is told each box's state and can't change it: it is disabled, so Tab passes it by.
      await expect(reader.getByRole('checkbox', { checked: true, disabled: true })).toHaveCount(1)
      await expect(reader.getByRole('checkbox', { checked: false, disabled: true })).toHaveCount(1)

      const boxes = [
        { state: 'ticked', row: ticked, book: TICKED },
        { state: 'unticked', row: unticked, book: UNREAD },
      ]
      for (const scheme of ['light', 'dark'] as const) {
        // The page follows the reader's colour scheme: its ground shows which one it drew.
        await reader.emulateMedia({ colorScheme: scheme })
        const ground = await mainColour(reader, { x: 4, y: 4, width: 8, height: 8 })
        const lightness = oklabLightness(ground)
        expect(scheme === 'dark' ? lightness < 0.4 : lightness > 0.8, `${scheme} ground ${lightness.toFixed(2)}`).toBe(true)
        // Each mark's ink against the capital its text starts with, which has no ascender or descender.
        for (const { state, row, book } of boxes) {
          const mark = row.locator(':scope > input')
          const area = present(await mark.boundingBox())
          const distance = await standsFrom(reader, area, ground)
          const tick = await standsFrom(reader, insideOf(area), ground)
          if (state === 'ticked') expect.soft(tick, `${scheme}: the tick inside the box`).toBeGreaterThan(READS)
          else expect.soft(tick, `${scheme}: the inside of the unticked box`).toBeLessThan(READS)
          const below = centreBelow(await elementInk(reader, mark), await textInk(reader, row, book.slice(0, 1)))
          test.info().annotations.push({ type: 'ink', description: `${scheme} ${state}: ${distance.toFixed(3)} from the ground, ${below.toFixed(2)} px below` })
          expect.soft(distance, `${scheme}: the ${state} box's distance from the ground in OKLab`).toBeGreaterThan(READS)
          // A greyed box clears that floor and still reads pale beside its words, so the box also stands at least half as far as they do.
          const words = colourDistance(await textColour(row), ground)
          expect.soft(distance, `${scheme}: the ${state} box against its text's ${words.toFixed(3)}`).toBeGreaterThanOrEqual(words / 2)
          expect.soft(Math.abs(below), `${scheme}: the ${state} box's middle against the capitals'`).toBeLessThanOrEqual(0.75)
        }
        const icon = centreBelow(await textInk(reader, title, ICON), await textInk(reader, title, 'R'))
        test.info().annotations.push({ type: 'ink', description: `${scheme}: icon ${icon.toFixed(2)} px below` })
        expect(Math.abs(icon), `${scheme}: the icon's middle against the capitals'`).toBeLessThanOrEqual(ICON_ON_CAPITALS)
        await reader.screenshot({ path: test.info().outputPath(`page-${scheme}.png`), scale: 'device' })
      }
    } finally {
      await ws.close()
    }
  })

  test('10. a day of the Calendar is named in the dialog and the toast as its page’s title names it, with its year', async () => {
    const today = 'ae000009-0000-4000-a000-000000000001'
    const days = `${READING_LIST}** Calendar\n${drawer('00000000-0000-0000-0000-000000000003')}${datetree([{ offset: 0, id: today, rows: ['Seed potatoes in'] }])}`
    const ws = await launchWith(days, { env: envFor(instance), now: CALENDAR_NOW })
    const { page } = ws
    try {
      await gotoSection(page, 'Calendar')
      const title = page.locator('.app-main .section-title')
      await expect(title).toHaveText(dayName(0))
      await title.click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Publish…' }).click()
      await setUpIdentity(page)
      await confirmInstance(page, instance.domain)
      await claimHandle(page)
      // The page's title leaves this year's year out; publishing's name keeps it, as Settings keeps the name.
      const named = `${await title.innerText()} ${new Date(CALENDAR_NOW).getFullYear()}`
      await expect(titleOf(page)).toHaveText(`Publish “${named}”?`, { timeout: WITHIN })
      await buttonOf(page, 'Publish').click()
      await expect(toastOf(page)).toContainText(`Published “${named}”`, { timeout: WITHIN })
    } finally {
      await ws.close()
    }
  })

  test('11. a row’s link to a file goes public as its label, the dialog saying the file stays on this computer, and no file’s name travels', async () => {
    const withFile = READING_LIST.replace(/^(\*+) Note 2$/m, '$1 Scanned [[file:assets/receipt-2026-03-18.pdf][the receipt]] for the shelf')
    expect(withFile).not.toBe(READING_LIST)
    const ws = await launchWith(withFile, { env: envFor(instance) })
    const { page } = ws
    try {
      await toNotebook(page)
      await choose(page, 'Publish…')
      await setUpIdentity(page)
      await confirmInstance(page, instance.domain)
      await claimHandle(page)
      await expect(bodyOf(page)).toContainText('1 file stays on this computer, so readers see only its label: the receipt.', { timeout: WITHIN })
      await buttonOf(page, 'Publish').click()
      await expect(toastOf(page)).toContainText('Published', { timeout: WITHIN })

      const html = await (await fetch(addressOf(instance, LIST))).text()
      expect(textOf(html)).toContain('Scanned the receipt for the shelf')
      const json = await (await fetch(`${instance.origin}/v1/blocks/${await personOf(page)}/${LIST}/tree`)).text()
      expect(json).toContain('Scanned the receipt for the shelf')
      for (const answer of [html, json]) expect(answer).not.toContain('receipt-2026-03-18')
    } finally {
      await ws.close()
    }
  })
})
