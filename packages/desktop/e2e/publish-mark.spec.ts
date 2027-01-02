// The published mark on a row (docs/plans/n4-publish.md, 4.12 and step 13):
// the globe a node you published carries, drawn on its row, on a clone of it
// elsewhere and on its own page, and on no row under it. Its ink is centred on
// the first line's digits, on a row, on a row with tags and on the page's
// title, and its changed look stands apart from its look in step, both read
// from the pixels in both themes. A press opens the dialog on the node. It
// arrives by a fade over `base` and leaves by one over `quick`, which reduced
// motion keeps at `quick`. A second computer on the folder draws it from the
// file while the instance doesn't answer. A published day carries it wherever
// the day itself is drawn: its page's title, its heading in the continuous
// Calendar and its row in its month, each centred on its line's digits, and
// on none of its rows. In the list the globe takes the reference count's
// column, and stands beside it where a row has a count. The instance is the test's own
// (`test-support/scratch-instance.ts`), started once, emptied before each
// test and stopped by its pid at the end. Every name and title is invented.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { centreBelow, colourDistance, elementInk, pixelsIn, textInk, type Ink, type Rgb } from './ink.js'
import {
  BOOKS,
  LIST,
  READING_LIST,
  WITHIN,
  bodyOf,
  dialogOf,
  envFor,
  flowToEveryone,
  pressShare,
  publishList,
  showRow,
  takeListDown,
  titleOf,
  toNotebook,
  typeAtEnd,
} from './publishing.js'
import { CALENDAR_NOW, MONTHS, continuous, dated, dayName, madeDay, pad } from './calendar-days.js'
import { editorOf, rowOf } from './rows.js'
import { gotoSection, launchPeer, launchWith, workspaceText, type Workspace } from './workspace.js'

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

const THEMES = ['light', 'dark'] as const
const MARK_MESSAGE = 'Everyone can view this. Readers don’t have your latest changes yet. Press to see and release them.'

const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const id = (n: number) => `af000000-0000-4000-a000-${String(n).padStart(12, '0')}`
/** A published node with a year in its title, two rows under it. */
const YEAR_LIST = id(1)
const UNDER = [id(2), id(3)]
/** A published node with a tag and a year. */
const TAGGED = id(4)
/** A published node with a second place, so its rows draw as a clone's pill. */
const SHELF = id(5)
/** The node that holds the shelf's second place. */
const ELSEWHERE = id(6)

/** The three published nodes, marked in the file as another computer, or this one before, left them. */
const marked = (domain: string): string =>
  `* Root\n${drawer(ROOT)}` +
  `** Home\n${drawer(HOME)}` +
  `*** Reading list 2026\n${drawer(YEAR_LIST, `:PUBLISHED: ${domain}\n`)}` +
  `**** The Salt Road\n${drawer(present(UNDER[0]))}` +
  `**** Winter Orchard\n${drawer(present(UNDER[1]))}` +
  `*** Field notes 1984  :travel:\n${drawer(TAGGED, `:PUBLISHED: ${domain}\n`)}` +
  `*** Shared shelf\n${drawer(SHELF, `:PUBLISHED: ${domain}\n`)}` +
  `*** Elsewhere\n${drawer(ELSEWHERE)}` +
  `**** [[id:${SHELF}][Shared shelf]]\n`

const CALENDAR = '00000000-0000-0000-0000-000000000003'
/** Today on the app's clock, the 18th, published, with today's marker beside its name. */
const TODAY = id(7)
/** The 17th, published, with no marker. */
const DAY_BEFORE = id(8)
/** The 16th, not published. */
const UNMARKED_DAY = id(9)
/** A row on each of the three days. */
const ON_TODAY = id(10)
const ON_DAY_BEFORE = id(11)
const ON_UNMARKED_DAY = id(12)
/** The days' month, published too, so its own page's title carries the mark. */
const MONTH = id(13)

/** A day's datetree heading, `offset` days from the app's today. */
const dayHeading = (offset: number): string => {
  const t = dated(offset)
  return `***** ${t.y}-${pad(t.m)}-${pad(t.d)} ${t.weekday}\n`
}

/** Three days of one month in the Calendar, two of them and the month published. */
const publishedDays = (domain: string): string => {
  const t = dated(0)
  return (
    `* Root\n${drawer(ROOT)}` +
    `** Home\n${drawer(HOME)}` +
    `** Calendar\n${drawer(CALENDAR)}` +
    `*** ${t.y}\n` +
    `**** ${t.y}-${pad(t.m)} ${present(MONTHS[t.m - 1])}\n${drawer(MONTH, `:PUBLISHED: ${domain}\n`)}` +
    `${dayHeading(-2)}${drawer(UNMARKED_DAY)}` +
    `****** Mended the gate\n${drawer(ON_UNMARKED_DAY)}` +
    `${dayHeading(-1)}${drawer(DAY_BEFORE, `:PUBLISHED: ${domain}\n`)}` +
    `****** A walk by the canal\n${drawer(ON_DAY_BEFORE)}` +
    `${dayHeading(0)}${drawer(TODAY, `:PUBLISHED: ${domain}\n`)}` +
    `****** Seed potatoes in\n${drawer(ON_TODAY)}`
  )
}

/** The day's number as its name shows it, the digits its mark is read against. */
const dayDigits = (offset: number): string => String(dated(offset).d)

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')
/** The mark on `of`'s first row in the main pane. */
const markOn = (page: Page, of: string): Locator => main(page).locator(`.outline-item-row[data-row-block-id="${of}"] > .published-mark`).first()

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

/** The ink of the mark against the ink of `digits` in `text`, its offset logged and held within 0.75 px. */
async function holdCentred(page: Page, what: string, theme: string, mark: Locator, text: Locator, digits: string): Promise<void> {
  const dy = centreBelow(await elementInk(page, mark), await textInk(page, text, digits))
  console.log(`${what}, ${theme}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

/** The mark's strongest ink: of every pixel in its box, the one that stands farthest from the background at its corner. */
async function inkColour(page: Page, mark: Locator): Promise<Rgb> {
  const b = present(await mark.boundingBox())
  const px = await pixelsIn(page, b)
  const ground = px.at(b.x + 0.5, b.y + 0.5)
  let best: Rgb = ground
  for (let y = b.y; y < b.y + b.height; y += 1 / px.scale)
    for (let x = b.x; x < b.x + b.width; x += 1 / px.scale) {
      const c = px.at(x, y)
      if (colourDistance(c, ground) > colourDistance(best, ground)) best = c
    }
  return best
}

interface Seen {
  /** `added` when the mark came into the page, `class` when its classes changed. */
  why: 'added' | 'class'
  kind: 'animation' | 'transition'
  /** The keyframes' name, or the property a transition moves. */
  name: string
  duration: number
}

/**
 * Starts recording the marks on `of`'s rows: every animation and transition
 * a mark runs as it comes into the page or its classes change, and its
 * opacity at each frame. `recorded` reads it.
 */
async function record(page: Page, of: string): Promise<void> {
  await page.evaluate((of) => {
    const seen: unknown[] = []
    const frames: number[] = []
    const isMark = (el: Element): boolean => el.classList.contains('published-mark') && el.parentElement?.getAttribute('data-row-block-id') === of
    const note = (el: Element, why: 'added' | 'class') => {
      for (const a of el.getAnimations()) {
        const duration = Number(a.effect?.getTiming().duration ?? 0)
        if (a instanceof CSSAnimation) seen.push({ why, kind: 'animation', name: a.animationName, duration })
        else if (a instanceof CSSTransition) seen.push({ why, kind: 'transition', name: a.transitionProperty, duration })
      }
    }
    new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'attributes' && change.target instanceof Element && isMark(change.target)) note(change.target, 'class')
        for (const n of change.addedNodes) {
          if (!(n instanceof Element)) continue
          for (const el of [n, ...n.querySelectorAll('.published-mark')]) if (isMark(el)) note(el, 'added')
        }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    const sample = () => {
      const el = [...document.querySelectorAll('.app-main .published-mark')].find(isMark)
      frames.push(el === undefined ? -1 : Number(getComputedStyle(el).opacity))
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    Reflect.set(window, '__mark', { seen, frames })
  }, of)
}

/** What `record` has seen since it started, and the mark's opacity at each frame (-1 where no mark drew). */
async function recorded(page: Page): Promise<{ seen: Seen[]; frames: number[] }> {
  return page.evaluate(() => Reflect.get(window, '__mark') as { seen: Seen[]; frames: number[] })
}

/** The list published through the whole flow, as `publishList` does, with the recorder started before the press. */
async function publishRecorded(ws: Workspace): Promise<void> {
  await flowToEveryone(ws, instance)
  await record(ws.page, LIST)
  await pressShare(ws.page)
}

/** The mark arrived by a fade of `duration` ms from nothing to its rest. */
async function arrivedOver(page: Page, duration: number): Promise<void> {
  await expect(markOn(page, LIST)).toBeVisible({ timeout: WITHIN })
  await expect(markOn(page, LIST)).toHaveClass(/is-arriving/)
  await page.waitForTimeout(400)
  const { seen, frames } = await recorded(page)
  expect(seen.filter((s) => s.why === 'added' && s.kind === 'animation')).toEqual([{ why: 'added', kind: 'animation', name: 'aleph-fade-in', duration }])
  const drawn = frames.filter((o) => o >= 0)
  expect(present(drawn[0])).toBeLessThan(0.3)
  expect(drawn.some((o) => o > 0.05 && o < 0.5)).toBe(true)
  expect(present(drawn.at(-1))).toBeCloseTo(0.55, 2)
}

/** The mark left by a fade of `duration` ms, and is gone. */
async function leftOver(page: Page, duration: number): Promise<void> {
  await expect(markOn(page, LIST)).toHaveCount(0, { timeout: WITHIN })
  const { seen, frames } = await recorded(page)
  expect(seen.filter((s) => s.why === 'class' && s.kind === 'animation')).toEqual([{ why: 'class', kind: 'animation', name: 'aleph-fade-out', duration }])
  // From its rest down to nothing over frames, then gone: the last frames it drew in hold a fade's partway values.
  let end = frames.length
  while (end > 0 && frames[end - 1] === -1) end--
  expect(frames.slice(Math.max(0, end - 12), end).some((o) => o > 0 && o < 0.5)).toBe(true)
}

test.describe('the published mark', () => {
  test('1. it draws on the node’s row, a clone and its page, on none under it, centred on the first line in both themes', async () => {
    const ws = await launchWith(marked(instance.domain), { env: envFor(instance) })
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await expect(markOn(page, YEAR_LIST)).toBeVisible()
      // A row that mounts with its mark shows it at once: no fade on a page's load.
      await expect(markOn(page, YEAR_LIST)).not.toHaveClass(/is-arriving/)
      await expect(markOn(page, YEAR_LIST)).toHaveAttribute('aria-label', 'Everyone can view this')
      await expect(markOn(page, YEAR_LIST)).toHaveAttribute('title', 'Everyone can view this')
      await expect(markOn(page, TAGGED)).toBeVisible()
      await expect(main(page).locator(`.outline-item-row[data-row-block-id="${TAGGED}"] .block-tag-name`).first()).toBeVisible()
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on a row', theme, markOn(page, YEAR_LIST), editorOf(page, YEAR_LIST), '2026')
        await holdCentred(page, 'on a row with tags', theme, markOn(page, TAGGED), editorOf(page, TAGGED), '1984')
      }
      await setTheme(page, 'light')

      // On no row under it.
      await showRow(page, present(UNDER[0]), [YEAR_LIST])
      for (const under of UNDER) await expect(main(page).locator(`.outline-item-row[data-row-block-id="${under}"] .published-mark`)).toHaveCount(0)

      // On a node with two places, at each of them: its row in Home and its clone under another node.
      await expect(main(page).locator(`.outline-item-row[data-row-block-id="${SHELF}"][data-parent-block-id="${HOME}"] > .published-mark`)).toBeVisible()
      const clone = main(page).locator(`.outline-item-row[data-row-block-id="${SHELF}"][data-parent-block-id="${ELSEWHERE}"]`)
      if (!(await clone.isVisible())) await rowOf(page, ELSEWHERE).locator('.outline-item-bullet').first().click()
      await expect(clone.locator('> .published-mark')).toBeVisible()

      // In the count's place on a row without one, its middle on the counts' (#2222), and beside the count on a row with one.
      const count = main(page).locator(`.outline-item-row[data-row-block-id="${SHELF}"][data-parent-block-id="${HOME}"] > .block-reference-count`)
      await expect(count).toHaveText('1')
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const counted = await elementInk(page, count)
        const middle = (of: Ink): number => (of.left + of.right) / 2
        for (const alone of [YEAR_LIST, TAGGED]) {
          const dx = middle(await elementInk(page, markOn(page, alone))) - middle(counted)
          console.log(`the globe in the count's column, ${theme}: ${dx.toFixed(2)}px`)
          expect(Math.abs(dx), theme).toBeLessThanOrEqual(0.75)
        }
        expect((await elementInk(page, markOn(page, SHELF))).right, theme).toBeLessThan(counted.left)
        if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/globes-${theme}.png` })
      }
      await setTheme(page, 'light')

      // On its own page: on the title, and on none of the rows under it.
      await rowOf(page, YEAR_LIST).locator('.outline-item-bullet').first().dblclick()
      const title = main(page).locator('.hoist-title')
      await expect(title).toHaveText(['Reading list 2026'])
      const onTitle = main(page).locator('.hoist-title-morph > .published-mark')
      await expect(onTitle).toBeVisible()
      await expect(onTitle).not.toHaveClass(/is-arriving/)
      await expect(main(page).locator(`.outline-item-row[data-row-block-id="${present(UNDER[0])}"]`)).toBeVisible()
      await expect(main(page).locator('.outline-item-row .published-mark')).toHaveCount(0)
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on the page’s title', theme, onTitle, title, '2026')
      }
      await setTheme(page, 'light')
    } finally {
      await ws.close()
    }
  })

  test('2. it arrives over base when the node is published, opens the Share window, turns the accent when it changed, and leaves over quick', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await publishRecorded(ws)
      await arrivedOver(page, 180)
      await expect(markOn(page, LIST)).toHaveAttribute('aria-label', 'Everyone can view this')

      // A press opens the Share window on the node, in step.
      await markOn(page, LIST).click()
      await expect(titleOf(page)).toHaveText('Share Reading list', { timeout: WITHIN })
      await expect(bodyOf(page)).toContainText('Readers have your latest version.', { timeout: WITHIN })
      await page.keyboard.press('Escape')
      await expect(dialogOf(page)).toHaveCount(0)

      await page.mouse.move(2, 2)
      const inStep: Record<string, Rgb> = {}
      for (const theme of THEMES) {
        await setTheme(page, theme)
        inStep[theme] = await inkColour(page, markOn(page, LIST))
      }
      await setTheme(page, 'light')

      // A typed word: the mark says the notes changed since, its colour tweened over quick.
      await showRow(page, present(BOOKS[3]), [LIST])
      await typeAtEnd(page, present(BOOKS[3]), ' revisited')
      await expect(markOn(page, LIST)).toHaveClass(/is-changed/, { timeout: 5_000 })
      await expect(markOn(page, LIST)).toHaveAttribute('aria-label', MARK_MESSAGE)
      await expect(markOn(page, LIST)).toHaveAttribute('title', MARK_MESSAGE)
      const tween = (await recorded(page)).seen.filter((s) => s.why === 'class' && s.kind === 'transition' && s.name === 'color')
      expect(tween.map((s) => s.duration)).toEqual([120])
      await page.locator('.block-editor-input:focus').evaluate((el) => {
        if (el instanceof HTMLElement) el.blur()
      })
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        const apart = colourDistance(present(inStep[theme]), await inkColour(page, markOn(page, LIST)))
        console.log(`changed against in step, ${theme}: ${apart.toFixed(3)} in OKLab`)
        expect(apart, theme).toBeGreaterThanOrEqual(0.07)
      }
      await setTheme(page, 'light')

      // Changed, the window says what readers don't have.
      await markOn(page, LIST).click()
      await expect(bodyOf(page)).toContainText('Since your last release, 1 node changed.', { timeout: WITHIN })
      await page.keyboard.press('Escape')
      await expect(dialogOf(page)).toHaveCount(0)

      await takeListDown(page)
      await leftOver(page, 120)
      // The file loses the mark at its next save, a moment after the row.
      await expect.poll(() => workspaceText(ws.dir), { timeout: WITHIN }).not.toContain(':PUBLISHED:')
    } finally {
      await ws.close()
    }
  })

  test('3. with reduced motion it arrives and leaves within quick', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await publishRecorded(ws)
      await arrivedOver(page, 120)
      await takeListDown(page)
      await leftOver(page, 120)
    } finally {
      await ws.close()
    }
  })

  test('4. a second computer on the folder draws the mark from the file, with the instance stopped', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await publishList(ws, instance)
      await expect.poll(() => workspaceText(ws.dir), { timeout: WITHIN }).toContain(`:PUBLISHED: ${instance.domain}`)
      await instance.halt()
      const peer = await launchPeer(ws, { env: envFor(instance) })
      try {
        await toNotebook(peer.page)
        await expect(markOn(peer.page, LIST)).toBeVisible()
        // In the row's first frame: it mounted with the row, so it didn't fade in.
        await expect(markOn(peer.page, LIST)).not.toHaveClass(/is-arriving/)
        await expect(markOn(peer.page, LIST)).toHaveAttribute('aria-label', 'Everyone can view this')
        await showRow(peer.page, present(BOOKS[0]), [LIST])
        await expect(main(peer.page).locator(`.outline-item-row[data-row-block-id="${present(BOOKS[0])}"] .published-mark`)).toHaveCount(0)
      } finally {
        await peer.close()
      }
    } finally {
      await ws.close()
    }
  })

  test('5. a published day draws it on its page’s title, its heading in the continuous Calendar and its row in its month, centred in both themes, and on none of its rows', async () => {
    const ws = await launchWith(publishedDays(instance.domain), { env: envFor(instance), now: CALENDAR_NOW })
    const { page } = ws
    const title = main(page).locator('.section-title')
    const onTitle = main(page).locator('.section-title-wrapper > .published-mark')
    const step = (name: string) => main(page).locator('.calendar-nav').getByRole('button', { name, exact: true }).click()
    try {
      // Today's page, its marker and then the mark after its name; no row on it has one.
      await expect(title).toHaveText(dayName(0))
      await expect(main(page).locator(`.outline-item-row[data-row-block-id="${ON_TODAY}"]`)).toBeVisible()
      await expect(main(page).locator('.section-title-wrapper > .today-marker')).toBeVisible()
      await expect(onTitle).toBeVisible()
      await expect(onTitle).not.toHaveClass(/is-arriving/)
      await expect(onTitle).toHaveAttribute('aria-label', 'Everyone can view this')
      await expect(main(page).locator('.outline-item-row .published-mark')).toHaveCount(0)
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on today’s page', theme, onTitle, title, dayDigits(0))
      }
      await setTheme(page, 'light')

      // The day before, published, with no marker; the day before that, not published, shows none.
      await step('Previous day')
      await expect(title).toHaveText(dayName(-1))
      await expect(onTitle).toBeVisible()
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on a day’s page', theme, onTitle, title, dayDigits(-1))
      }
      await setTheme(page, 'light')
      await step('Previous day')
      await expect(title).toHaveText(dayName(-2))
      await expect(main(page).locator(`.outline-item-row[data-row-block-id="${ON_UNMARKED_DAY}"]`)).toBeVisible()
      await expect(onTitle).toHaveCount(0)
      // Back on a published day, its mark stands at once, as on any page that opens: no fade.
      await step('Next day')
      await expect(title).toHaveText(dayName(-1))
      await expect(onTitle).toBeVisible()
      await expect(onTitle).not.toHaveClass(/is-arriving/)

      // The month's page: its own title's mark, and each published day's row, at the row's end.
      const month = `${present(MONTHS[dated(0).m - 1])} ${String(dated(0).y)}`
      await main(page)
        .locator('.breadcrumb-bar .crumb', { hasText: present(MONTHS[dated(0).m - 1]) })
        .first()
        .click()
      await expect(title).toHaveText(month)
      await expect(onTitle).toBeVisible()
      const dayRow = (of: string) => main(page).locator(`.outline-item-row[data-row-block-id="${of}"]`)
      await expect(dayRow(DAY_BEFORE).locator('> .published-mark')).toBeVisible()
      await expect(dayRow(TODAY).locator('> .published-mark')).toBeVisible()
      await expect(dayRow(UNMARKED_DAY)).toBeVisible()
      await expect(dayRow(UNMARKED_DAY).locator('.published-mark')).toHaveCount(0)
      await expect(main(page).locator('.outline-item-row .published-mark')).toHaveCount(2)
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on a month’s page', theme, onTitle, title, String(dated(0).y))
        await holdCentred(
          page,
          'on a day’s row in its month',
          theme,
          dayRow(DAY_BEFORE).locator('> .published-mark'),
          dayRow(DAY_BEFORE).locator('.calendar-label'),
          dayDigits(-1),
        )
      }
      await setTheme(page, 'light')

      // The continuous Calendar, from today's page: each published day's heading, and none of the rows under it.
      await step('Today')
      await expect(title).toHaveText(dayName(0))
      await continuous(page)
      const headingMark = (offset: number) => madeDay(page, offset).locator('> .outline-item-row > .published-mark')
      const headingLabel = (offset: number) => madeDay(page, offset).locator('.day-heading-label').first()
      await expect(madeDay(page, 0).locator('.today-marker')).toBeVisible()
      await expect(headingMark(0)).toBeVisible()
      await expect(headingMark(0)).not.toHaveClass(/is-arriving/)
      await expect(headingMark(-1)).toBeVisible()
      await expect(madeDay(page, -2).locator('.published-mark')).toHaveCount(0)
      for (const row of [ON_TODAY, ON_DAY_BEFORE]) {
        await expect(main(page).locator(`.outline-item-row[data-row-block-id="${row}"]`)).toBeVisible()
        await expect(main(page).locator(`.outline-item-row[data-row-block-id="${row}"] .published-mark`)).toHaveCount(0)
      }
      await page.mouse.move(2, 2)
      for (const theme of THEMES) {
        await setTheme(page, theme)
        await holdCentred(page, 'on today’s heading', theme, headingMark(0), headingLabel(0), dayDigits(0))
        await holdCentred(page, 'on a day’s heading', theme, headingMark(-1), headingLabel(-1), dayDigits(-1))
      }
      await setTheme(page, 'light')
    } finally {
      await ws.close()
    }
  })
})
