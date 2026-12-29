// How a row that is another person's node draws, read from its pixels
// (docs/plans/n5-remote-nodes.md, 4.6 and step 14): the pill's mark centred on
// the name's capitals, with the file's name and with a current name drawn over
// it, and the mark at the row's end centred on the name's digits, within
// 0.75 px in both themes (`ink.ts`); the node's box that takes no press, its
// neutral tag chip and the line of a state that isn't "shown" centred on the
// text beside them; the mark of such a state at least 0.07 OKLab from the
// resting one. Its motion, sampled frame by frame: the rows arrive as a row's
// children do, the state line arrives over `base` and leaves over `quick`, and
// under reduced motion each takes `quick` at most. Every name is invented.

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { newBlockId, present } from '@aleph/shared'
import { publishAs, type RemoteAuthorFixture } from '../test-support/remote-author.js'
import { centreBelow, colourDistance, elementInk, inkIn, pixelsIn, textInk, type Ink, type Rgb } from './ink.js'
import {
  AFTER,
  ANA,
  EMPTY,
  READING_ENV,
  SENTENCE,
  WITHIN,
  drawnName,
  freshSite,
  homeRow,
  linkTo,
  mainItem,
  mainRow,
  markOf,
  pasteAtEnd,
  pillIn,
  placedIn,
  readerWorkspace,
  rowLine,
  startRemote,
  stateLineOf,
  toHome,
  toastOf,
  type Remote,
} from './remote.js'
import { editorOf } from './rows.js'
import { launchWith } from './workspace.js'

let remote: Remote
let ana: RemoteAuthorFixture

/** Ana's node: a name of capitals and digits, a ticked box, a tag, and a row under it. */
const NODE = 'ae200000-0000-4000-a000-000000000001'
/** A row of the reader's naming a node Ana never published, so its state isn't "shown". */
const GONE = 'ae100000-0000-4000-a000-000000000031'
/** A row of the reader's own with the same text and a tag of its own, the chip the neutral one is held to. */
const OWN = 'ae100000-0000-4000-a000-000000000032'

test.beforeAll(async () => {
  remote = await startRemote()
})

test.beforeEach(async () => {
  await freshSite(remote.ana)
  ana = await publishAs(remote.ana.instance, {
    ...ANA,
    rows: [{ id: NODE, content: 'OK 2026', task: 'done', tags: ['books'], children: [{ content: 'One' }, { content: 'Two' }] }],
  })
})

test.afterAll(async () => {
  await remote.stop()
})

const THEMES = ['light', 'dark'] as const

const workspace = (): string => readerWorkspace(homeRow(linkTo(remote.ana, ana.author, newBlockId(), 'GONE 404'), GONE) + homeRow('OK 2026   :books:', OWN))

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(400)
}

/** Ana's node pasted into the empty row, its editor closed, and the pointer off the row. */
async function pasteNode(page: Page, app: ElectronApplication, dir: string): Promise<void> {
  await pasteAtEnd(page, app, EMPTY, `${remote.ana.proxy.origin}/@${ANA.handle}/${NODE}`)
  await expect.poll(() => rowLine(dir, EMPTY), { timeout: WITHIN }).toBe(`*** ${linkTo(remote.ana, ana.author, NODE, 'OK 2026')}`)
  await editorOf(page, AFTER).click()
  await expect(markOf(page, EMPTY)).toBeVisible({ timeout: WITHIN })
  await page.mouse.move(2, 2)
}

/** The ink of the pill's own mark, its `::before`, clear of the name. */
async function pillMarkInk(page: Page, pill: Locator): Promise<Ink> {
  const clip = await pill.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const before = getComputedStyle(el, '::before')
    // The mark is drawn at the start of the `::before`'s room, as wide as that room (the site icon's size).
    return { x: box.left, y: box.top - 2, width: parseFloat(before.paddingInlineStart) + 0.5, height: box.height + 4 }
  })
  return present(await inkIn(page, clip))
}

/** The ink of the current name drawn over the pill (its `::after`), its line hidden while it is read. */
async function drawnNameInk(page: Page, pill: Locator): Promise<Ink> {
  const clip = await pill.evaluate((el) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('.web-link::after { border-bottom-color: transparent !important; }')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    Reflect.set(window, '__lineless', sheet)
    const box = el.getBoundingClientRect()
    // Past the mark's room, to the pill's end: the label is hidden, so the name drawn there is the only ink.
    const left = box.left + parseFloat(getComputedStyle(el, '::before').paddingInlineStart) + 1
    return { x: left, y: box.top - 2, width: box.right - left, height: box.height + 4 }
  })
  await page.waitForTimeout(100)
  const ink = present(await inkIn(page, clip))
  await page.evaluate(() => {
    const sheet = Reflect.get(window, '__lineless') as CSSStyleSheet
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet)
  })
  return ink
}

/** `mark`'s ink centred on `text`'s within 0.75 px, the offset logged. */
function holdCentred(what: string, mark: Ink, text: Ink): void {
  const dy = centreBelow(mark, text)
  console.log(`${what}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

/** An element's strongest ink: of every pixel in its box, the one farthest from the ground at its corner. */
async function inkColour(page: Page, el: Locator): Promise<Rgb> {
  const b = present(await el.boundingBox())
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

/** Check for changes on row `of`'s mark, made again while a press comes inside the ten seconds after a read (D38). */
async function check(page: Page, of = EMPTY): Promise<void> {
  const again = toastOf(page).filter({ hasText: 'Aleph checked this node a moment ago' })
  for (let tries = 0; tries < 8; tries++) {
    await markOf(page, of).click()
    const answered = await again
      .first()
      .waitFor({ timeout: 1500 })
      .then(
        () => true,
        () => false,
      )
    if (!answered) return
    await expect(again).toHaveCount(0, { timeout: WITHIN })
    await page.waitForTimeout(1000)
  }
  throw new Error('Check for changes never read the node again')
}

test('the mark of a row that is the node, and the one of a link that mentions it, are centred on the name, before and after a rename, in both themes', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    // A sentence that mentions the node, for the pill a link to it is.
    await pasteAtEnd(page, app, SENTENCE, `${remote.ana.proxy.origin}/@${ANA.handle}/${NODE}`)
    await expect.poll(() => rowLine(ws.dir, SENTENCE), { timeout: WITHIN }).toContain(ana.author)
    await pasteNode(page, app, ws.dir)
    const pill = pillIn(page, SENTENCE)
    const label = pill.locator('.web-link-label')
    const placed = placedIn(page, EMPTY)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      holdCentred(`the pill’s mark on the file’s name, ${theme}`, await pillMarkInk(page, pill), await textInk(page, label, 'OK 2026'))
      holdCentred(`the row’s mark on the node’s name, ${theme}`, await elementInk(page, markOf(page, EMPTY)), await textInk(page, placed, '2026'))
    }

    await ana.rename(NODE, 'NEW 2027')
    await check(page)
    await expect.poll(() => drawnName(page, EMPTY), { timeout: WITHIN }).toBe('NEW 2027')
    await expect.poll(() => drawnName(page, SENTENCE)).toBe('NEW 2027')
    await page.mouse.move(2, 2)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      holdCentred(`the pill’s mark on the current name, ${theme}`, await pillMarkInk(page, pill), await drawnNameInk(page, pill))
      holdCentred(`the row’s mark on the current name, ${theme}`, await elementInk(page, markOf(page, EMPTY)), await textInk(page, placed, '2027'))
    }
  } finally {
    await ws.close()
  }
})

test('the node’s box, its tag chip and a state’s line sit on the text beside them, and a state’s mark stands apart from the resting one, in both themes', async () => {
  const ws = await launchWith(workspace(), { env: READING_ENV })
  const { page, app } = ws
  try {
    await toHome(page)
    await pasteNode(page, app, ws.dir)
    // The paste's yes reaches the row naming a node Ana never published.
    await expect(stateLineOf(page, GONE)).toHaveText(`${remote.ana.proxy.domain} has no node at this address.`, { timeout: WITHIN })
    await expect(markOf(page, GONE)).toHaveClass(/is-faint/)
    const label = placedIn(page, EMPTY)
    const box = mainRow(page, EMPTY).locator('.task-checkbox.is-remote')
    const chip = mainRow(page, EMPTY).locator('.remote-tag')
    await expect(box).toHaveAttribute('aria-checked', 'true')
    for (const theme of THEMES) {
      await setTheme(page, theme)
      const digits = await textInk(page, label, '2026')
      holdCentred(`the node’s box, ${theme}`, await elementInk(page, box), digits)
      // The neutral chip stands where every tag chip does: its name as far from the row's digits as the reader's own chip's name is from its row's.
      const own = mainRow(page, OWN)
      const ownOffset = centreBelow(await textInk(page, own.locator('.block-tag'), 'oo'), await textInk(page, editorOf(page, OWN), '2026'))
      const offset = centreBelow(await textInk(page, chip, 'oo'), digits)
      console.log(`the neutral chip ${offset.toFixed(2)}px from the digits, the reader's own ${ownOffset.toFixed(2)}px, ${theme}`)
      expect(Math.abs(offset - ownOffset), `the neutral chip, ${theme}`).toBeLessThanOrEqual(0.75)
      // The state line stands under the row's text, where a note does, clear of the pill above it.
      const line = present(await stateLineOf(page, GONE).boundingBox())
      const text = present(await editorOf(page, GONE).boundingBox())
      expect(Math.abs(line.x - text.x), `the state line's start, ${theme}`).toBeLessThanOrEqual(0.75)
      const words = present(await inkIn(page, line))
      expect(words.top, `the state line's ink under the pill's, ${theme}`).toBeGreaterThanOrEqual((await elementInk(page, pillIn(page, GONE))).bottom)
      // A state's mark stands apart from the resting one.
      await page.mouse.move(2, 2)
      const resting = await inkColour(page, markOf(page, EMPTY))
      const faint = await inkColour(page, markOf(page, GONE))
      const apart = colourDistance(resting, faint)
      console.log(`the state’s mark from the resting one, ${theme}: ${apart.toFixed(3)}`)
      expect(apart, theme).toBeGreaterThanOrEqual(0.07)
    }
  } finally {
    await ws.close()
  }
})

/** Records, at each frame from now (for about a minute, as Check for changes may wait out its ten seconds), the opacity of the first element `selector` finds (-1 with none) and the height of `body`'s. */
async function recordFrames(page: Page, selector: string, body: string): Promise<void> {
  await page.evaluate(
    ({ selector, body }) => {
      const frames: Array<{ t: number; o: number; h: number }> = []
      const tick = (t: number) => {
        const el = document.querySelector(selector)
        const grown = document.querySelector(body)
        frames.push({ t, o: el === null ? -1 : Number(getComputedStyle(el).opacity), h: grown === null ? -1 : grown.getBoundingClientRect().height })
        if (frames.length < 4000) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      Reflect.set(window, '__frames', frames)
    },
    { selector, body },
  )
}

interface Frame {
  t: number
  o: number
  h: number
}
const framesOf = async (page: Page): Promise<Frame[]> => (await page.evaluate((): unknown => Reflect.get(window, '__frames'))) as Frame[]

/** How long a value took from its first frame off `from` to its first frame at `to`, in ms. */
function took(frames: Frame[], read: (f: Frame) => number, from: (v: number) => boolean, to: (v: number) => boolean): number {
  const start = frames.findIndex((f) => !from(read(f)))
  const end = frames.findIndex((f, i) => i >= start && to(read(f)))
  if (start < 0 || end < 0) throw new Error('the change never ran its course in the frames recorded')
  return present(frames[end]).t - present(present(frames[start - 1] ?? frames[start]).t)
}

for (const reduced of [false, true]) {
  test(`the rows arrive as a row’s children do, and the state line arrives and leaves by a fade${reduced ? ', under reduced motion' : ''}`, async () => {
    const ws = await launchWith(workspace(), { env: READING_ENV })
    const { page, app } = ws
    try {
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
      await toHome(page)
      const item = `.app-main:not(.app-main--side) .outline-item:has(> .outline-item-row[data-row-block-id="${EMPTY}"])`
      const line = `${item} .remote-note--state`
      const body = `${item} > .outline-item-children`
      await pasteAtEnd(page, app, EMPTY, `${remote.ana.proxy.origin}/@${ANA.handle}/${NODE}`)
      await expect.poll(() => rowLine(ws.dir, EMPTY), { timeout: WITHIN }).toContain(ana.author)
      await expect(markOf(page, EMPTY)).toBeVisible({ timeout: WITHIN })

      // The rows: the body grows over the time a row's children take.
      await recordFrames(page, line, body)
      await editorOf(page, AFTER).click()
      await expect(mainItem(page, EMPTY).locator('.remote-rows > .outline-item > .outline-item-row')).toHaveCount(2, { timeout: WITHIN })
      await page.waitForTimeout(800)
      const final = present((await framesOf(page)).at(-1)).h
      const grew = took(
        await framesOf(page),
        (f) => f.h,
        (h) => h <= 0,
        (h) => Math.abs(h - final) < 0.5,
      )
      console.log(`the rows arrive over ${grew.toFixed(0)} ms${reduced ? ', reduced' : ''}`)
      if (reduced) expect(grew).toBeLessThanOrEqual(1000 * 0.12 + 50)
      else expect(grew).toBeGreaterThanOrEqual(1000 * 0.12)

      // The state line arrives: an answer changed on its way.
      remote.ana.proxy.tamper = (_path, json) => JSON.parse(JSON.stringify(json).replaceAll('OK 2026', 'OK 2099')) as unknown
      await page.mouse.move(2, 2)
      await recordFrames(page, line, body)
      await check(page)
      await expect(stateLineOf(page, EMPTY)).toBeVisible({ timeout: WITHIN })
      await page.waitForTimeout(800)
      const arrived = took(
        await framesOf(page),
        (f) => f.o,
        (o) => o < 0,
        (o) => o >= 0.999,
      )
      console.log(`the state line arrives over ${arrived.toFixed(0)} ms${reduced ? ', reduced' : ''}`)
      if (reduced) expect(arrived).toBeLessThanOrEqual(1000 * 0.12 + 50)
      else expect(arrived).toBeGreaterThanOrEqual(1000 * 0.12)
      expect(arrived).toBeLessThanOrEqual(1000 * 0.18 + 60)

      // And leaves, the answer whole again.
      remote.ana.proxy.tamper = null
      await recordFrames(page, line, body)
      await check(page)
      await expect(stateLineOf(page, EMPTY)).toHaveCount(0, { timeout: WITHIN })
      await page.waitForTimeout(300)
      const left = took(
        await framesOf(page),
        (f) => f.o,
        (o) => o >= 0.999,
        (o) => o < 0,
      )
      console.log(`the state line leaves over ${left.toFixed(0)} ms${reduced ? ', reduced' : ''}`)
      expect(left).toBeLessThanOrEqual(1000 * 0.12 + 60)
    } finally {
      await ws.close()
    }
  })
}
