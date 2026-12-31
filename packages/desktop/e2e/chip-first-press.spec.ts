// A file's chip opens its figure on the first press (design-system D40, the
// attachments rules; U4 Step 28). A chip whose file has a figure acts on the
// press, in a row's text and as a clone of the file's node, and a double-click
// still renames, with what its first press did kept. A file with no figure
// (opened in its own app) and an image's chip in a page's title (opened in the
// full viewer) still wait out the double-click. Each painted frame is read
// after layout and before paint, so a figure that starts a quarter second late
// is seen as late.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-12-31 Thu 09:00]')

const ID = (n: number) => `u4i30000-0000-4000-a000-00000000000${n}`
const DUSK = ID(1)
const FERRY = ID(2)
const LIGHTHOUSE = ID(3)
const WALK = ID(4)

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour at dusk [[file:assets/harbour.png][harbour.png]]
${drawer(DUSK)}**** Moorings
${drawer(ID(6))}*** Ferry timetable [[file:assets/ferry.txt][ferry.txt]]
${drawer(FERRY)}*** [[file:assets/lighthouse.png][lighthouse.png]]
${drawer(LIGHTHOUSE)}*** Harbour walk
${drawer(WALK)}**** [[ref:${LIGHTHOUSE}][lighthouse.png]]
`

/** What one painted frame shows of the pressed chip and of its figure. */
interface Frame {
  /** Milliseconds from the mousedown. */
  t: number
  open: boolean
  selected: boolean
  /** The figure body's `offsetHeight`, 0 when absent. */
  height: number
}

interface Read {
  /** The wall-clock time of the mousedown. */
  pressedAt: number
  frames: Frame[]
}

declare global {
  interface Window {
    /** The frames the sampler is reading. */
    chipPressFrames: Promise<Read>
  }
}

interface Opened {
  path: string
  at: number
}

/** The files the app was asked to open in their own app, never started. */
const opened = (ws: Workspace): Promise<Opened[]> => ws.app.evaluate(() => (globalThis as { __openedFiles?: Opened[] }).__openedFiles ?? [])

const rowSelector = (id: string) => `.outline-item-row[data-row-block-id="${id}"]`
const itemOf = (page: Page, id: string): Locator => page.locator('.outline-item', { has: page.locator(rowSelector(id)) }).last()
const chipIn = (page: Page, id: string): Locator => page.locator(`${rowSelector(id)} .file-chip`).first()
const figureIn = (item: Locator): Locator => item.locator('.attachment-previews-body .attachment-image')

/** A watched chip: the row whose item holds the figure, and the row the chip is in. */
interface Watch {
  item: string
  row: string
}

const DUSK_CHIP: Watch = { item: DUSK, row: DUSK }
const WALK_CHIP: Watch = { item: WALK, row: LIGHTHOUSE }

/** The chip of a watched pair: the one inside the watched item. */
const watchedChip = (page: Page, watch: Watch): Locator =>
  itemOf(page, watch.item)
    .locator(`${rowSelector(watch.row)} .file-chip`)
    .first()

/**
 * Starts reading every painted frame for 600 ms: a 1 px probe changes width on
 * every animation frame, and a ResizeObserver made last reads the page when it
 * sees the change. Times count from the next mousedown.
 */
async function startFrames(page: Page, watch: Watch) {
  await page.evaluate(
    ([itemRow, chipRow]) => {
      window.chipPressFrames = new Promise<Read>((resolve) => {
        const frames: Frame[] = []
        let pressAt = Infinity
        let pressedAt = 0
        const note = () => {
          if (pressAt !== Infinity) return
          pressAt = performance.now()
          pressedAt = Date.now()
        }
        window.addEventListener('mousedown', note, { capture: true })
        let end = Infinity
        const probe = document.createElement('div')
        probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px;pointer-events:none'
        document.body.appendChild(probe)
        const ro = new ResizeObserver(() => {
          const now = performance.now()
          if (now > pressAt) {
            end = pressAt + 600
            // The watched row's item is the innermost one that holds it.
            const row = document.querySelector(`.outline-item-row[data-row-block-id="${itemRow}"]`)
            const item = row?.closest('.outline-item')
            const chip = item?.querySelector<HTMLElement>(`.outline-item-row[data-row-block-id="${chipRow}"] .file-chip`)
            const body = item?.querySelector<HTMLElement>('.attachment-previews-body')
            frames.push({
              t: now - pressAt,
              open: chip?.dataset['open'] === 'true',
              selected: chip?.dataset['selected'] === 'true',
              height: body?.offsetHeight ?? 0,
            })
          }
          if (now > end) {
            ro.disconnect()
            probe.remove()
            window.removeEventListener('mousedown', note, { capture: true })
            resolve({ pressedAt, frames })
          }
        })
        ro.observe(probe)
        const flip = () => {
          probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
          if (performance.now() < end + 50) requestAnimationFrame(flip)
        }
        requestAnimationFrame(flip)
      })
    },
    [watch.item, watch.row] as const,
  )
}

const readFrames = (page: Page) => page.evaluate(() => window.chipPressFrames)

/** Presses the watched chip while the frames are read, and returns them. */
async function framesOfPress(page: Page, watch: Watch): Promise<Read> {
  await startFrames(page, watch)
  await watchedChip(page, watch).click()
  return readFrames(page)
}

const bodyHeight = (page: Page, watch: Watch): Promise<number> =>
  itemOf(page, watch.item)
    .locator('.attachment-previews-body')
    .first()
    .evaluate((el) => (el as HTMLElement).offsetHeight)

/** Until the figure's body stops growing, and its height then. */
async function restingHeight(page: Page, watch: Watch): Promise<number> {
  let last = 0
  await expect
    .poll(async () => {
      const was = last
      last = await bodyHeight(page, watch)
      return last > 0 && last === was
    })
    .toBe(true)
  return last
}

/**
 * Opens the watched figure once and closes it again, so a later press meets a
 * figure already prepared, and returns its full height.
 */
async function prepare(page: Page, watch: Watch): Promise<number> {
  const figure = figureIn(itemOf(page, watch.item))
  await watchedChip(page, watch).click()
  await expect(figure).toHaveCount(1)
  const full = await restingHeight(page, watch)
  await watchedChip(page, watch).click()
  await expect(figure).toHaveCount(0)
  await page.waitForTimeout(400)
  return full
}

const brief = (frames: Frame[]) => JSON.stringify(frames.map((f) => [Math.round(f.t), Number(f.open), Number(f.selected), f.height]))

function expectStartsOpening(frames: Frame[], full: number) {
  const detail = brief(frames)
  expect(frames.length, detail).toBeGreaterThan(10)
  expect(
    frames.some((f) => f.t < 50 && f.open),
    detail,
  ).toBe(true)
  expect(
    frames.some((f) => f.t < 100 && f.height > 0),
    detail,
  ).toBe(true)
  const rises = frames.filter((f, i) => f.height > (frames[i - 1]?.height ?? 0))
  expect(rises.length, detail).toBeGreaterThanOrEqual(3)
  for (const f of frames.filter((f) => f.t >= 400)) expect(Math.abs(f.height - full), detail).toBeLessThanOrEqual(1)
}

function expectStartsClosing(frames: Frame[], full: number) {
  const detail = brief(frames)
  expect(frames.length, detail).toBeGreaterThan(10)
  expect(
    frames.some((f) => f.t < 50 && !f.open && !f.selected),
    detail,
  ).toBe(true)
  expect(
    frames.some((f) => f.t < 100 && f.height < full - 1),
    detail,
  ).toBe(true)
  for (const f of frames.filter((f) => f.t >= 400)) expect(f.height, detail).toBe(0)
}

/** The app on the Notebook, with its pictures in place and no file ever opened in another app. */
async function open(): Promise<Workspace> {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 400
    const g = canvas.getContext('2d')
    if (g === null) throw new Error('no canvas')
    g.fillStyle = '#152a52'
    g.fillRect(0, 0, 600, 400)
    g.fillStyle = '#c8d4e8'
    g.fillRect(0, 160, 600, 80)
    return canvas.toDataURL('image/png')
  })
  const assets = join(ws.dir, 'assets')
  mkdirSync(assets, { recursive: true })
  const png = Buffer.from(present(picture.split(',')[1]), 'base64')
  writeFileSync(join(assets, 'harbour.png'), png)
  writeFileSync(join(assets, 'lighthouse.png'), png)
  writeFileSync(join(assets, 'ferry.txt'), 'one\n')
  // The app a file would open in, recorded and never started.
  await ws.app.evaluate(({ shell }) => {
    const opens: Opened[] = []
    ;(globalThis as { __openedFiles?: Opened[] }).__openedFiles = opens
    shell.openPath = (path: string) => {
      opens.push({ path, at: Date.now() })
      return Promise.resolve('')
    }
  })
  await gotoSection(page, 'Notebook')
  await expect(chipIn(page, DUSK)).toBeVisible()
  return ws
}

/** The clone's row under "Harbour walk", which is opened if it is closed. */
async function showClone(page: Page): Promise<void> {
  const chip = watchedChip(page, WALK_CHIP)
  if (!(await chip.isVisible()))
    await page
      .locator(`${rowSelector(WALK)} .outline-item-bullet`)
      .first()
      .click()
  await expect(chip).toBeVisible()
  await page.waitForTimeout(400)
}

test("a press on a row's chip starts its figure opening at once", async () => {
  const ws = await open()
  try {
    const { page } = ws
    const full = await prepare(page, DUSK_CHIP)
    expectStartsOpening((await framesOfPress(page, DUSK_CHIP)).frames, full)
  } finally {
    await ws.close()
  }
})

test('a press on the chip of an open figure starts it closing at once', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await prepare(page, DUSK_CHIP)
    await watchedChip(page, DUSK_CHIP).click()
    await expect(figureIn(itemOf(page, DUSK))).toHaveCount(1)
    const full = await restingHeight(page, DUSK_CHIP)
    await page.waitForTimeout(400)
    expectStartsClosing((await framesOfPress(page, DUSK_CHIP)).frames, full)
  } finally {
    await ws.close()
  }
})

test("a double-click on a row's chip renames the file and leaves the figure its first press opened", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await prepare(page, DUSK_CHIP)
    const chip = watchedChip(page, DUSK_CHIP)
    const figure = figureIn(itemOf(page, DUSK))
    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    await expect(figure).toHaveCount(1)
    await page.waitForTimeout(400)
    await expect(figure).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(chip).not.toHaveAttribute('data-renaming', 'true')
    await page.waitForTimeout(400)
    await expect(figure).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('a double-click on the chip of an open figure closes it and renames the file', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await prepare(page, DUSK_CHIP)
    const chip = watchedChip(page, DUSK_CHIP)
    const figure = figureIn(itemOf(page, DUSK))
    await chip.click()
    await expect(figure).toHaveCount(1)
    await restingHeight(page, DUSK_CHIP)
    await page.waitForTimeout(400)
    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    await expect(figure).toHaveCount(0)
    await page.waitForTimeout(400)
    await expect(figure).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test("a press on a clone's chip starts its figure opening at once", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await showClone(page)
    const full = await prepare(page, WALK_CHIP)
    expectStartsOpening((await framesOfPress(page, WALK_CHIP)).frames, full)
  } finally {
    await ws.close()
  }
})

test("a double-click on a clone's chip renames the file and leaves the figure open", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await showClone(page)
    await prepare(page, WALK_CHIP)
    const chip = watchedChip(page, WALK_CHIP)
    const figure = figureIn(itemOf(page, WALK))
    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    await expect(figure).toHaveCount(1)
    await page.waitForTimeout(400)
    await expect(figure).toHaveCount(1)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('a press on a chip with no figure selects it at once and opens its file after the double-click window', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await startFrames(page, { item: FERRY, row: FERRY })
    await chipIn(page, FERRY).click()
    expect(await opened(ws)).toEqual([])
    const { frames, pressedAt } = await readFrames(page)
    expect(
      frames.some((f) => f.t < 50 && f.selected),
      brief(frames),
    ).toBe(true)
    await expect.poll(() => opened(ws)).toHaveLength(1)
    const only = present((await opened(ws))[0])
    expect(only.path).toMatch(/assets\/ferry\.txt$/)
    expect(only.at - pressedAt).toBeGreaterThanOrEqual(200)
  } finally {
    await ws.close()
  }
})

test('a double-click on a chip with no figure renames the file and opens nothing', async () => {
  const ws = await open()
  try {
    const { page } = ws
    const chip = chipIn(page, FERRY)
    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    await page.waitForTimeout(400)
    expect(await opened(ws)).toEqual([])
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

/** Until a box stops moving: a hoisted title flies in (D45). */
async function resting(locator: Locator): Promise<void> {
  let last = ''
  await expect
    .poll(async () => {
      const was = last
      last = JSON.stringify(await locator.boundingBox())
      return last === was
    })
    .toBe(true)
}

test("an image's chip in a page title still waits out the double-click", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await page
      .locator(`${rowSelector(DUSK)} .outline-item-bullet`)
      .first()
      .dblclick()
    const chip = page.locator('.hoist-title .file-chip')
    const viewer = page.locator('.attachment-lightbox--image')
    await expect(chip).toBeVisible()
    await resting(chip)

    await chip.click()
    await page.waitForTimeout(120)
    expect(await viewer.count()).toBe(0)
    await expect(viewer).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
    await page.waitForTimeout(400)

    await chip.dblclick()
    await expect(chip).toHaveAttribute('data-renaming', 'true')
    await page.waitForTimeout(400)
    await expect(viewer).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})
