// A published node's page looks as Aleph does (docs/plans/published-page.md,
// step 7). The same node is open in the app, every row unfolded, and on its
// page in the app's own engine, as a stranger's browser opens it. Each part of
// each row stands where the app puts it and is drawn in the same colour, size,
// weight and face; each mark stands on its text, read from the pixels in both
// colour schemes; and rows fold from the bullet and from the keyboard, with no
// script on the page. Every name and every line is invented.

import { expect, test, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { drawer, heading } from '../test-support/org-headings.js'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import {
  addressOf,
  buttonOf,
  chooseEveryone,
  choose,
  claimHandle,
  confirmInstance,
  envFor,
  readerOf,
  setUpIdentity,
  titleOf,
  toastOf,
  WITHIN,
} from './publishing.js'
import { centreBelow, inkIn, textInk } from './ink.js'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const id = (n: number): string => `1c000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const WALK = id(1)
const LIGHTHOUSE = id(2)
const LEAVING = id(3)
const BOTH = id(4)
const BOTH_TEXT = 'A cabin with two tags'
const TITLE = 'Walking the harbour towns'
const MAIN = '.app-main:not(.app-main--side)'

let next = 100
const row = (level: number, text: string, extra = '', own = id(next++)): string => heading(level, text, own, extra)
const PROPERTIES = `:where: the harbour\n:when: <2026-03-20 Fri>\n:nights: 3\n:booked: true\n:with: Aunt Vera\n:with+: Uncle Rui\n`
const FIELDS = { where: id(21), when: id(22), booked: id(23), nights: id(24), with: id(25) }

const ORG = [
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}`,
  row(2, 'Notebook', '', '00000000-0000-0000-0000-000000000008'),
  `${row(3, `${TITLE}  :stay:quiet:`, `:ICON: ⛵\n${PROPERTIES}`, WALK)}A note on the whole walk, in small words.\n`,
  row(4, 'Before leaving', '', LEAVING),
  row(5, 'TODO Book the ferry'),
  row(5, 'DONE Pack the boots', ':ICON: 🥾\n'),
  row(5, 'DONE Print the map'),
  row(4, 'Day one  :stay:', PROPERTIES),
  row(5, 'Words in *bold*, /italic/, _underline_, +struck+ and ~code~'),
  `${row(5, 'Sleeps here  :quiet:', ':ICON: 🟦\n')}A note under a row, with 123 in it.\n`,
  row(6, 'Under the row with a note'),
  row(5, 'The tides are in [[https://example.org/tides][the tide table]]'),
  row(
    5,
    'A long row that wraps over several lines, since it keeps on saying how the path goes along the sea wall past the boat sheds and the old crane, then up the steps to the chapel where the view opens over the whole bay, and then it goes on a little more so that it surely wraps twice at this width  :stay:',
  ),
  row(
    5,
    'TODO Another long row, a task this time, so that its second line starts under its box, as it keeps on saying how the path goes along the sea wall past the boat sheds and the old crane and up the steps to the chapel',
    ':ICON: 🟦\n',
  ),
  `${row(5, '', ':KIND: code\n')}#+begin_src python\ndef tide(hour):\n    return hour < 6\n#+end_src\n`,
  `${row(5, '', ':KIND: quote\n')}#+begin_quote\nThe sea is the same from every quay.\n#+end_quote\n`,
  row(6, 'A thought under the quote'),
  row(5, `${BOTH_TEXT}  :quiet:stay:`, '', BOTH),
  row(6, 'The key is under the mat'),
  row(5, `[[id:${BOTH}][The cabin]] is a day’s walk from here`),
  row(5, 'Every stay', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["album"]}]}}\n'),
  row(5, 'Every quiet place  :quiet:', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["album"]}]}}\n'),
  row(5, 'The lighthouse', ':ICON: 🗼\n', LIGHTHOUSE),
  row(6, 'Its keeper is away on Mondays'),
  row(5, 'Seen again from the bay'),
  `****** [[id:${LIGHTHOUSE}][The lighthouse]]\n`,
  row(2, 'Tags', '', '00000000-0000-0000-0000-000000000004'),
  row(3, 'stay', ':COLOR: green\n'),
  row(3, 'quiet', ':COLOR: #3a7bd5\n'),
  row(2, 'Properties', '', '00000000-0000-0000-0000-000000000005'),
  row(3, 'where', ':TYPE: free\n:MULTI: false\n', FIELDS.where),
  row(3, 'when', ':TYPE: date\n:MULTI: false\n', FIELDS.when),
  row(3, 'booked', ':TYPE: boolean\n:MULTI: false\n', FIELDS.booked),
  row(3, 'nights', ':TYPE: number\n:MULTI: false\n', FIELDS.nights),
  row(3, 'with', ':TYPE: free\n:MULTI: true\n', FIELDS.with),
].join('')

let instance: ScratchInstance

test.beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open' })
})
test.beforeEach(async () => {
  await instance.restart({ registration: 'open', wipe: true })
})
test.afterAll(async () => {
  await instance.stop()
})

/** The walk open in the app with every row unfolded, and its page in a reader's window as wide. */
async function bothOpen(ws: Workspace): Promise<Page> {
  const { page } = ws
  await gotoSection(page, 'Notebook')
  await choose(page, 'Share…', WALK)
  await setUpIdentity(page)
  await confirmInstance(page, instance.domain)
  await claimHandle(page)
  await expect(titleOf(page)).toHaveText(`Share ${TITLE}`, { timeout: WITHIN })
  await chooseEveryone(page)
  await buttonOf(page, 'Share').click()
  await expect(toastOf(page)).toContainText(`Everyone can view “${TITLE}” now`, { timeout: WITHIN })
  await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${WALK}"] .outline-item-bullet`).first().dblclick()
  await page.locator(`${MAIN} .hoist-title`).first().waitFor()
  const folded = page.locator(`${MAIN} .outline-item-bullet:has(> .outline-item-bullet-halo.is-shown):not(.property-table *)`)
  // A row that opens may show another folded one, so each press waits for its own row.
  await folded.first().waitFor()
  while ((await folded.count()) > 0) {
    const bullet = present(await folded.first().elementHandle())
    await bullet.click()
    await expect.poll(() => bullet.evaluate((el) => el.querySelector('.outline-item-bullet-halo.is-shown') !== null)).toBe(false)
    await page.mouse.move(2, 2)
  }
  const reader = await readerOf(ws, addressOf(instance, WALK))
  await reader.evaluate(() => document.fonts.ready.then(() => undefined))
  return reader
}

/** A part's place, from its row's corner, and how it is drawn. */
interface Part {
  x: number
  y: number
  drawn: string
}
type Places = Record<string, Record<string, Part>>

/** Where each part of each row stands, by the row's text. */
function placesIn(page: Page, root: string): Promise<Places> {
  return page.evaluate((root) => {
    const out: Places = {}
    const firstText = (el: Element): Range | null => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const at = (node.textContent ?? '').search(/\S/)
        if (at < 0) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + 1)
        return range
      }
      return null
    }
    const styleOf = (el: Element): string => {
      const { color, fontSize, fontWeight, fontStyle, lineHeight, letterSpacing } = getComputedStyle(el)
      const family = getComputedStyle(el).fontFamily.split(',')[0]
      return [color, fontSize, fontWeight, fontStyle, family, lineHeight, letterSpacing].join(' ')
    }
    const put = (into: Record<string, Part>, name: string, from: DOMRect, el: Element | null | undefined, text = false): void => {
      if (el === null || el === undefined) return
      const words = text ? firstText(el) : null
      if (text && words === null) return
      const box = (words ?? el).getBoundingClientRect()
      const drawnBy = words?.startContainer.parentElement ?? el
      into[name] = { x: box.x - from.x, y: box.y - from.y, drawn: text ? styleOf(drawnBy) : name.includes('icon') ? '' : getComputedStyle(el).color }
    }
    /** A note is a field in the app and words on the page, so its words' start is read from the box. */
    const putNote = (into: Record<string, Part>, from: DOMRect, el: Element | null): void => {
      if (el === null) return
      const box = el.getBoundingClientRect()
      into['note'] = { x: box.x + parseFloat(getComputedStyle(el).paddingLeft) - from.x, y: box.y - from.y, drawn: styleOf(el) }
    }
    const main = document.querySelector(root)
    if (main === null) throw new Error(`no ${root}`)
    const title = main.querySelector('.hoist-title')
    if (title === null) throw new Error('no title')
    const corner = title.closest('.hoist-title-morph')?.getBoundingClientRect() ?? title.getBoundingClientRect()
    const head: Record<string, Part> = {}
    put(head, 'icon', corner, main.querySelector('.node-icon--title'))
    put(head, 'text', corner, title, true)
    putNote(head, corner, main.querySelector('.block-note--title'))
    main.querySelectorAll('.hoist-title-tags .block-tag').forEach((chip, n) => {
      put(head, `chip ${n}`, corner, chip)
      put(head, `chip ${n} name`, corner, chip, true)
    })
    out['the title'] = head
    const seen = new Map<string, number>()
    // The app's own line and buttons stand under a title with an audience or with properties, so the first row is read from what is over it.
    let above = title.getBoundingClientRect().bottom
    for (const row of main.querySelectorAll('.outline-item-row, .property-table')) {
      if (row.matches('.property-table')) {
        above = row.getBoundingClientRect().bottom
        continue
      }
      if (row.closest('.property-table, .related-section') !== null) continue
      const cell = row.querySelector(':scope > .block-title-cell')
      // The page's count of done tasks is an element, where the app draws it after the text.
      const own = cell?.querySelector('.block-editor-input, .pill-widget')?.cloneNode(true) as Element | undefined
      own?.querySelector('.task-count')?.remove()
      const words = (own?.textContent ?? '').trim().slice(0, 30)
      if (cell === null || words === '') continue
      const nth = (seen.get(words) ?? 0) + 1
      seen.set(words, nth)
      const from = row.getBoundingClientRect()
      const parts: Record<string, Part> = {}
      // How far it stands under what is drawn before it, a row or a table: the app has controls of its own between the title and the first row.
      parts['row'] = { x: from.x - corner.x, y: from.y - above, drawn: '' }
      above = from.bottom
      put(parts, 'bullet', from, row.querySelector('.outline-item-bullet svg'))
      put(parts, 'box', from, row.querySelector(':scope > .task-checkbox'))
      put(parts, 'icon', from, row.querySelector(':scope > .node-icon'))
      put(parts, 'text', from, cell.querySelector('.block-editor-input, .pill-widget'), true)
      putNote(parts, from, row.querySelector(':scope > .block-note'))
      out[nth === 1 ? words : `${words} (${nth})`] = parts
    }
    main.querySelectorAll('.property-table').forEach((table, t) => {
      const from = table.getBoundingClientRect()
      const parts: Record<string, Part> = { table: { x: from.x - corner.x, y: 0, drawn: '' } }
      table.querySelectorAll('.property-table-row').forEach((line, n) => {
        put(parts, `row ${n}`, from, line)
        put(parts, `glyph ${n}`, from, line.querySelector('.property-table-key svg'))
        put(parts, `name ${n}`, from, line.querySelector('.property-table-key'), true)
        // The app frames a yes or no in a field, which the page draws without (the plan, What won't match).
        if (line.querySelector('.task-checkbox, input[type="checkbox"]') === null)
          line
            .querySelectorAll('dd.property-table-values, .property-table-values .block-editor-input, .property-table-values .pill-widget')
            .forEach((value, v) => {
              put(parts, `value ${n}.${v}`, from, value, true)
            })
      })
      out[`properties ${t}`] = parts
    })
    return out
  }, root)
}

/** Where the page and the app differ by more than a mark may stand off its text, or draw a part unlike. */
async function apart(ws: Workspace, reader: Page): Promise<string[]> {
  // The app's page slides in as it opens: read once two looks a fifth of a second apart agree.
  let app = await placesIn(ws.page, MAIN)
  await expect
    .poll(async () => {
      const before = JSON.stringify(app)
      await ws.page.waitForTimeout(200)
      app = await placesIn(ws.page, MAIN)
      return JSON.stringify(app) === before
    })
    .toBe(true)
  const page = await placesIn(reader, 'main')
  expect(Object.keys(page)).toEqual(Object.keys(app))
  const off: string[] = []
  for (const [name, parts] of Object.entries(app)) {
    for (const [part, at] of Object.entries(parts)) {
      const there = page[name]?.[part]
      if (there === undefined) off.push(`${name} | ${part} isn't on the page`)
      else if (Math.abs(there.x - at.x) > 0.75 || Math.abs(there.y - at.y) > 0.75)
        off.push(`${name} | ${part} ${(there.x - at.x).toFixed(2)}, ${(there.y - at.y).toFixed(2)}`)
      if (there !== undefined && there.drawn !== at.drawn) off.push(`${name} | ${part} app ${at.drawn} page ${there.drawn}`)
    }
    for (const part of Object.keys(present(page[name]))) if (parts[part] === undefined) off.push(`${name} | ${part} is only on the page`)
  }
  return off
}

test('the page stands where Aleph stands, and is drawn in its colours and faces', async () => {
  const ws = await launchWith(ORG, { env: envFor(instance), now: '2026-03-18T10:00:00' })
  try {
    const reader = await bothOpen(ws)
    if (process.env['SHOTS'] !== undefined) {
      await ws.page.setViewportSize({ width: 1280, height: 1500 })
      await ws.page.mouse.move(2, 2)
      await ws.page.waitForTimeout(400)
      await ws.page.screenshot({ path: `${process.env['SHOTS']}/look-app.png` })
      await reader.setViewportSize({ width: 900, height: 1500 })
      await reader.waitForTimeout(400)
      await reader.screenshot({ path: `${process.env['SHOTS']}/look-page.png` })
    }
    for (const colorScheme of ['dark', 'light'] as const) {
      await ws.page.emulateMedia({ colorScheme })
      await reader.emulateMedia({ colorScheme })
      expect(await apart(ws, reader), colorScheme).toEqual([])
    }
    // A node with no properties, whose rows stand right under its title.
    await ws.page.locator(`${MAIN} .outline-item-row[data-row-block-id="${LEAVING}"] .outline-item-bullet`).first().dblclick()
    await expect(ws.page.locator(`${MAIN} .hoist-title`).first()).toHaveText('Before leaving')
    await reader.goto(addressOf(instance, LEAVING))
    expect(await apart(ws, reader)).toEqual([])
  } finally {
    await ws.close()
  }
})

test('a folded row with two tags stands on a disc of both colours, as Aleph draws it', async () => {
  const ws = await launchWith(ORG, { env: envFor(instance), now: '2026-03-18T10:00:00' })
  try {
    const reader = await bothOpen(ws)
    await ws.page.locator(`${MAIN} .outline-item-row[data-row-block-id="${BOTH}"] .outline-item-bullet`).first().click()
    const halo = ws.page.locator(`${MAIN} .outline-item-row[data-row-block-id="${BOTH}"] .outline-item-bullet-halo.is-shown`).first()
    await halo.waitFor()
    await ws.page.mouse.move(2, 2)
    const fold = reader.getByLabel(`Under ${BOTH_TEXT}`)
    await fold.click()
    await reader.mouse.move(2, 2)
    await expect(reader.getByText('The key is under the mat')).toBeHidden()
    for (const colorScheme of ['light', 'dark'] as const) {
      await ws.page.emulateMedia({ colorScheme })
      await reader.emulateMedia({ colorScheme })
      // The app's disc fades to the step its bullet rests at.
      await expect
        .poll(async () => {
          const app = await halo.evaluate((el) => getComputedStyle(el).backgroundImage)
          const page = await fold.evaluate((el) => getComputedStyle(el, '::before').backgroundImage)
          return app.startsWith('conic-gradient(') && page === app ? 'the same' : `${app} | ${page}`
        })
        .toBe('the same')
    }
  } finally {
    await ws.close()
  }
})

test('each mark stands on its text, in both colour schemes', async () => {
  const ws = await launchWith(ORG, { env: envFor(instance), now: '2026-03-18T10:00:00' })
  try {
    const reader = await bothOpen(ws)
    await reader.setViewportSize({ width: 900, height: 1500 })
    // Digits in place of each text, whose ink has no ascender or descender, and a square picture for the icons.
    await reader.evaluate(() => {
      const say = (el: Element | null | undefined, text: string): void => {
        if (el === null || el === undefined) throw new Error('nothing to write in')
        el.textContent = text
      }
      const rowOf = (words: string) => [...document.querySelectorAll('.outline-item-row')].find((row) => row.textContent.includes(words))
      const textOf = (words: string, text: string, mark: string) => {
        const row = rowOf(words)
        row?.setAttribute('data-mark', mark)
        say(row?.querySelector('.block-editor-input'), text)
      }
      textOf('Under the row', '28', 'bullet')
      textOf('Book the ferry', '28', 'box')
      textOf('Sleeps here', '28', 'icon')
      say(document.querySelector('.node-icon--title'), '🌒')
      say(document.querySelector('h1'), 'H')
      say(document.querySelector('.web-link-label'), '28')
      document.querySelectorAll('.block-tag-name').forEach((name) => {
        name.textContent = 'xx'
      })
      document.querySelectorAll('.property-table-key').forEach((key) => {
        for (const node of key.childNodes) if (node.nodeType === Node.TEXT_NODE) node.nodeValue = '28'
      })
    })
    const marks = [
      { name: 'bullet', mark: '[data-mark="bullet"] .outline-item-bullet svg', text: '[data-mark="bullet"] .block-editor-input', says: '28' },
      { name: 'box', mark: '[data-mark="box"] .task-checkbox', text: '[data-mark="box"] .block-editor-input', says: '28' },
      { name: 'icon', mark: '[data-mark="icon"] .node-icon', text: '[data-mark="icon"] .block-editor-input', says: '28' },
      { name: 'title icon', mark: '.node-icon--title', text: 'h1', says: 'H' },
      { name: 'chip glyph', mark: '.block-tags-inline .block-tag-icon', text: '.block-tags-inline .block-tag-name', says: 'xx' },
      { name: 'globe', mark: '.web-link-globe', text: '.web-link-label', says: '28' },
      { name: 'field glyph', mark: '.property-table-key svg', text: '.property-table-key', says: '28' },
    ]
    for (const colorScheme of ['light', 'dark'] as const) {
      await reader.emulateMedia({ colorScheme })
      for (const { name, mark, text, says } of marks) {
        const at = present(await reader.locator(mark).first().boundingBox())
        const ink = present(await inkIn(reader, { x: at.x - 1, y: at.y - 1, width: at.width + 2, height: at.height + 2 }))
        const off = centreBelow(ink, await textInk(reader, reader.locator(text).first(), says))
        console.log(`${colorScheme} ${name}: ${off.toFixed(2)}px`)
        expect.soft(Math.abs(off), `${colorScheme}: the ${name} against its text`).toBeLessThanOrEqual(0.75)
      }
    }
  } finally {
    await ws.close()
  }
})

test('a row folds from its bullet and from the keyboard, and no script runs', async () => {
  const ws = await launchWith(ORG, { env: envFor(instance), now: '2026-03-18T10:00:00' })
  try {
    const reader = await bothOpen(ws)
    await expect(reader.locator('script')).toHaveCount(0)
    const row = reader.locator('ul.outline > .outline-item').first()
    const fold = row.locator(':scope > details > summary')
    const under = reader.getByText('Book the ferry', { exact: true })
    const disc = () => fold.evaluate((el) => Number(getComputedStyle(el, '::before').opacity))
    await expect(under).toBeVisible()
    await reader.mouse.move(2, 2)
    expect(await disc()).toBe(0)
    await fold.click()
    await reader.mouse.move(2, 2)
    await expect(under).toBeHidden()
    await expect.poll(disc).toBeCloseTo(0.3, 2)
    for (const key of ['Enter', 'Space']) {
      await fold.focus()
      await reader.keyboard.press(key)
      await expect(under).toBeVisible()
      await reader.keyboard.press(key)
      await expect(under).toBeHidden()
    }
    await expect(fold).toHaveAccessibleName('Under Before leaving')
  } finally {
    await ws.close()
  }
})
