// Keep page's panel eases its height (design-system D128, Motion rule 2, U4
// Step 27): it opens and closes under its row as a disclosure does, and
// between choosing, keeping and kept its edge travels to the new height with
// the words changed at once. The rows below glide, pushed, in a short list, a
// windowed long one and under a page's title. Each painted frame is read after
// layout and before paint, so a jump of one frame is seen as it is.

import { createServer, type Server } from 'node:http'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchOn } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const NOW = '2026-12-31T10:00:00'
const launch = launchOn(NOW)

const { drawer } = madeAt('[2026-12-31 Thu 09:00]')

const ID = (n: number) => `u4i20000-0000-4000-a000-00000000000${n}`
const LONG_ID = (n: number) => `u4i20000-0000-4000-a000-${String(n).padStart(12, '0')}`

const ARTICLE = `<!doctype html><html><head><title>Tides of the north harbour</title></head>
<body><article><h1>Tides of the north harbour</h1>
<p>The water stands high against the north wall twice a day, and the moorings ride up with it.</p>
<p>A boat left on a short line at the low of the tide hangs from its cleat by the high.</p></article></body></html>`

let server: Server
let base = ''

test.beforeAll(async () => {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(ARTICLE)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

test.afterAll(() => {
  server.close()
})

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

const shortList = () => `${HEAD}*** ${base}/tides.html
${drawer(ID(1))}**** Ferry times
${drawer(ID(4))}*** Moorings to check
${drawer(ID(2))}*** Buoys after the storm
${drawer(ID(3))}`

/** 240 rows, the third the address. */
const longList = () =>
  HEAD +
  Array.from({ length: 240 }, (_, i) => {
    const n = 100 + i
    return `*** ${i === 2 ? `${base}/tides.html` : `Buoy ${n}`}\n${drawer(LONG_ID(n))}`
  }).join('')

/** What one painted frame shows. */
interface Frame {
  /** Milliseconds from the next mousedown; negative before it. */
  t: number
  /** The panel's `offsetHeight`, 0 when absent. */
  panel: number
  /** The body's `offsetHeight`, 0 when absent. */
  body: number
  /** The panel's bottom edge, null when absent. */
  bottom: number | null
  /** The visible edge: the bottom of the body, which clips the panel as it grows; null when absent. */
  edge: number | null
  /** The press's click has been dispatched. */
  clicked: boolean
  /** The watched row's top. */
  row: number
  scrollTop: number
  words: Array<'choosing' | 'keeping' | 'kept'>
  /** An animation runs on the panel or the body. */
  animating: boolean
}

declare global {
  interface Window {
    /** The frames the sampler is reading. */
    keepFrames: Promise<Frame[]>
  }
}

/**
 * Starts reading every painted frame for `ms`, watching the row `rowId`. A 1 px
 * probe changes width on every animation frame, and a ResizeObserver made last
 * reads the page when it sees the change. With `untilKept`, it stops 600 ms
 * after the first frame that shows the kept stage.
 */
async function startFrames(page: Page, rowId: string, ms = 600, untilKept = false): Promise<void> {
  await page.evaluate(
    ([rowId, ms, untilKept]) => {
      const row = () => document.querySelector<HTMLElement>(`.app-main:not(.app-main--side) .outline-item-row[data-row-block-id="${rowId}"]`)
      let scroller: HTMLElement | null = row()
      while (scroller !== null && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
      window.keepFrames = new Promise<Frame[]>((resolve) => {
        const frames: Array<Frame & { now: number }> = []
        let pressAt: number | null = null
        const note = () => {
          pressAt ??= performance.now()
        }
        let clicked = false
        const noteClick = () => {
          clicked = true
        }
        window.addEventListener('mousedown', note, { capture: true })
        window.addEventListener('click', noteClick, { capture: true })
        const start = performance.now()
        let keptAt: number | null = null
        const probe = document.createElement('div')
        probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px;pointer-events:none'
        document.body.appendChild(probe)
        const ro = new ResizeObserver(() => {
          const now = performance.now()
          const panel = document.querySelector<HTMLElement>('.web-embed-keep-panel')
          const body = document.querySelector<HTMLElement>('.web-embed-keep-body')
          const words: Frame['words'] = []
          if (panel !== null) {
            if ([...panel.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Keep')) words.push('choosing')
            if (panel.textContent.includes('made when the parts are done')) words.push('keeping')
            if (panel.textContent.includes('Open page')) words.push('kept')
          }
          if (words.includes('kept')) keptAt ??= now
          frames.push({
            now,
            t: 0,
            panel: panel?.offsetHeight ?? 0,
            body: body?.offsetHeight ?? 0,
            bottom: panel?.getBoundingClientRect().bottom ?? null,
            edge: body?.getBoundingClientRect().bottom ?? null,
            clicked,
            row: row()?.getBoundingClientRect().top ?? NaN,
            scrollTop: scroller?.scrollTop ?? NaN,
            words,
            animating: (panel?.getAnimations().length ?? 0) + (body?.getAnimations().length ?? 0) > 0,
          })
          if (now - start > ms || (untilKept && keptAt !== null && now - keptAt > 600)) {
            ro.disconnect()
            probe.remove()
            window.removeEventListener('mousedown', note, { capture: true })
            window.removeEventListener('click', noteClick, { capture: true })
            resolve(frames.map(({ now: at, ...f }) => ({ ...f, t: at - (pressAt ?? Infinity) })))
          }
        })
        ro.observe(probe)
        const flip = () => {
          if (!probe.isConnected) return
          probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
          requestAnimationFrame(flip)
        }
        requestAnimationFrame(flip)
      })
    },
    [rowId, ms, untilKept] as const,
  )
}

const readFrames = (page: Page) => page.evaluate(() => window.keepFrames)

/** Runs `gesture` while the frames are read, and returns them. */
async function framesOf(page: Page, rowId: string, gesture: () => Promise<void>, ms = 600, untilKept = false): Promise<Frame[]> {
  await startFrames(page, rowId, ms, untilKept)
  await gesture()
  return readFrames(page)
}

const brief = (frames: Frame[]) =>
  JSON.stringify(
    frames.map((f) => [
      Math.round(f.t),
      f.panel,
      f.body,
      f.bottom === null ? null : Math.round(f.bottom),
      Math.round(f.row),
      f.scrollTop,
      f.words.join('+'),
      f.animating ? 1 : 0,
      f.edge === null ? null : Math.round(f.edge),
      f.clicked ? 1 : 0,
    ]),
  )

/**
 * `value` glides from the last frame before `t0` to its last frame: seen
 * between the two at least twice by `early`, and there from `late` on, with
 * nothing still running.
 */
function expectGlides(frames: Frame[], value: (f: Frame) => number, t0 = 0, early = 150, late = 300) {
  const detail = brief(frames)
  const a = value(present(frames.filter((f) => f.t < t0).at(-1)))
  const b = value(present(frames.at(-1)))
  expect(Math.abs(b - a), detail).toBeGreaterThan(1)
  const between = frames.filter((f) => f.t >= t0 && f.t <= t0 + early && Math.abs(value(f) - a) > 1 && Math.abs(value(f) - b) > 1)
  expect(between.length, detail).toBeGreaterThanOrEqual(2)
  for (const f of frames.filter((f) => f.t >= t0 + late)) expect(Math.abs(value(f) - b), detail).toBeLessThanOrEqual(1)
  expect(present(frames.at(-1)).animating, detail).toBe(false)
}

/**
 * The watched row stays where it was against `edgeOf`: the panel's own bottom
 * between stages, and the body's as it opens, since the body clips a panel
 * that is whole from the first frame.
 */
function expectPushed(frames: Frame[], edgeOf: (f: Frame) => number | null) {
  const detail = brief(frames)
  const shown = frames.filter((f) => f.bottom !== null && edgeOf(f) !== null)
  const first = present(shown[0])
  const gap = first.row - present(edgeOf(first))
  for (const f of shown) expect(Math.abs(f.row - present(edgeOf(f)) - gap), detail).toBeLessThanOrEqual(1)
}

/** The first painted frame after the press already holds `value` as it ends up. */
function expectAtOnce(frames: Frame[], value: (f: Frame) => number, end = present(frames.at(-1))) {
  const detail = brief(frames)
  const before = present(frames.filter((f) => !f.clicked).at(-1))
  expect(Math.abs(value(end) - value(before)), detail).toBeGreaterThan(1)
  const first = present(
    frames.find((f) => f.clicked),
    `a frame after the press in ${detail}`,
  )
  expect(Math.abs(value(first) - value(end)), detail).toBeLessThanOrEqual(1)
}

/** The first frame with a new stage's words shows the panel where it stood, and no old words. */
function expectStartsWhereItStood(frames: Frame[], stage: Frame['words'][number]) {
  const detail = brief(frames)
  const at = frames.findIndex((f) => f.words.includes(stage))
  expect(at, detail).toBeGreaterThan(0)
  const first = present(frames[at])
  expect(first.words, detail).toEqual([stage])
  expect(Math.abs(first.panel - present(frames[at - 1]).panel), detail).toBeLessThanOrEqual(1)
}

const linkBar = (page: Page) => page.locator('.floating-toolbar[aria-label="Link"]')
const panelOf = (page: Page) => page.locator('.web-embed-keep-panel')

async function openNotebook(source: string) {
  const ws = await launch(source)
  await gotoSection(ws.page, 'Notebook')
  return ws
}

/** Clicks the pill of the row `id`, and leaves the link toolbar up. */
async function selectLink(page: Page, id: string) {
  await page.locator(`.outline-item-row[data-row-block-id="${id}"] .block-editor-input .auto-link`).first().click()
  await expect(linkBar(page)).toBeVisible()
  await page.waitForTimeout(400)
}

const pressKeepPage = (page: Page) => linkBar(page).locator('[data-action="link.keep"]').click()

/** The panel open and at rest under the row `id`. */
async function openPanel(page: Page, id: string) {
  await selectLink(page, id)
  await pressKeepPage(page)
  await expect(panelOf(page)).toBeVisible()
  await page.waitForTimeout(400)
}

/** The panel open with the article alone chosen, so the page is ready in about a second. */
async function openPanelForArticle(page: Page) {
  await openPanel(page, ID(1))
  await panelOf(page).getByLabel('A local copy of the page').uncheck()
  await page.waitForTimeout(200)
}

const pressKeep = (page: Page) => panelOf(page).getByRole('button', { name: 'Keep', exact: true }).click()

/** The panel in its kept stage, at rest. */
async function openKept(page: Page) {
  await openPanelForArticle(page)
  await pressKeep(page)
  await expect(panelOf(page).getByRole('button', { name: 'Done' })).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(800)
}

/** The panel gone, and the row below gliding up as it goes. */
function expectCloses(frames: Frame[]) {
  expectGlides(frames, (f) => f.body)
  expectGlides(frames, (f) => f.row)
  for (const f of frames.filter((f) => f.t >= 300)) expect(f.bottom, brief(frames)).toBeNull()
}

test('the panel grows open under its row and the row below glides, pushed', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await selectLink(page, ID(1))
    const frames = await framesOf(page, ID(2), () => pressKeepPage(page))
    expectGlides(frames, (f) => f.row)
    expectPushed(frames, (f) => f.edge)
  } finally {
    await ws.close()
  }
})

test('pressing Keep eases the panel from choosing to keeping, its words changed at once', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await openPanelForArticle(page)
    const frames = await framesOf(page, ID(2), () => pressKeep(page))
    expectGlides(frames, (f) => f.panel)
    expectStartsWhereItStood(frames, 'keeping')
    expectPushed(frames, (f) => f.bottom)
  } finally {
    await ws.close()
  }
})

test('the page made, the panel eases from keeping to kept, its words changed at once', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await openPanelForArticle(page)
    const frames = await framesOf(page, ID(2), () => pressKeep(page), 20_000, true)
    const kept = present(
      frames.find((f) => f.words.includes('kept')),
      `a kept frame in ${brief(frames)}`,
    ).t
    expectGlides(frames, (f) => f.panel, kept)
    expectStartsWhereItStood(frames, 'kept')
  } finally {
    await ws.close()
  }
})

test('Done closes the panel as it opened and the row below glides up', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await openKept(page)
    expectCloses(await framesOf(page, ID(2), () => panelOf(page).getByRole('button', { name: 'Done' }).click()))
  } finally {
    await ws.close()
  }
})

test('Cancel closes the panel as it opened and the row below glides up', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await openPanel(page, ID(1))
    expectCloses(await framesOf(page, ID(2), () => panelOf(page).getByRole('button', { name: 'Cancel' }).click()))
  } finally {
    await ws.close()
  }
})

test('under a page’s title the panel opens and closes with the page’s first row gliding', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    const main = '.app-main:not(.app-main--side)'
    await page
      .locator(`${main} .outline-item-row[data-row-block-id="${ID(1)}"] .outline-item-bullet`)
      .first()
      .dblclick()
    const title = page.locator(`${main} .hoist-title`)
    await expect(title).toBeVisible()
    await title.locator('.web-link, .auto-link').first().click()
    await expect(linkBar(page)).toBeVisible()
    await page.waitForTimeout(400)
    const opening = await framesOf(page, ID(4), () => pressKeepPage(page))
    await expect(page.locator('.hoist-title-wrapper .web-embed-keep-panel')).toBeVisible()
    expectGlides(opening, (f) => f.row)
    await page.waitForTimeout(400)
    expectGlides(await framesOf(page, ID(4), () => panelOf(page).getByRole('button', { name: 'Cancel' }).click()), (f) => f.row)
  } finally {
    await ws.close()
  }
})

test('in a windowed long list the rows below glide, pushed, and the scroll holds', async () => {
  const ws = await openNotebook(longList())
  try {
    const { page } = ws
    await expect(page.locator('.outline-window').first()).toBeAttached()
    await selectLink(page, LONG_ID(102))
    const frames = await framesOf(page, LONG_ID(103), () => pressKeepPage(page))
    expectGlides(frames, (f) => f.row)
    expectPushed(frames, (f) => f.edge)
    for (const f of frames) expect(f.scrollTop, brief(frames)).toBe(present(frames[0]).scrollTop)
  } finally {
    await ws.close()
  }
})

test('under reduced motion every move of the panel lands at once', async () => {
  const ws = await openNotebook(shortList())
  try {
    const { page } = ws
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await selectLink(page, ID(1))
    const opening = await framesOf(page, ID(2), () => pressKeepPage(page))
    expectAtOnce(opening, (f) => f.body)
    expectAtOnce(opening, (f) => f.row)

    await page.waitForTimeout(400)
    const closing = await framesOf(page, ID(2), () => panelOf(page).getByRole('button', { name: 'Cancel' }).click())
    expectAtOnce(closing, (f) => f.body)
    expectAtOnce(closing, (f) => f.row)

    await openPanelForArticle(page)
    const keeping = await framesOf(page, ID(2), () => pressKeep(page))
    expectAtOnce(keeping, (f) => f.panel, present(keeping.filter((f) => f.words.includes('keeping')).at(-1), `a keeping frame in ${brief(keeping)}`))
  } finally {
    await ws.close()
  }
})
