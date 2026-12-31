// The formatting and link toolbars fade out when a click elsewhere takes them
// (design-system D86, D29, U4 I4). A press outside every toolbar lets them
// leave as a menu does, a copy fading over `quick`. A key, one of their own
// buttons and a second press on the link's pill take them at once. Each painted
// frame is read after layout and before paint, so a copy that shows for one
// frame, or never, is seen as it is.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-12-31 Thu 09:00]')

const ID = (n: number) => `u4i40000-0000-4000-a000-00000000000${n}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour lights at dusk
${drawer(ID(1))}*** Rope and canvas
${drawer(ID(2))}*** Read the [[https://example.com/tides][tide tables]] first
${drawer(ID(3))}`

/** What one painted frame shows of the floating toolbar. */
interface Frame {
  /** Milliseconds from the keydown or mousedown. */
  t: number
  /** Toolbars live in the document. */
  live: number
  /** Toolbar copies in the leave layer's roots whose host is inert. */
  copies: number
  /** The first copy's computed opacity and transform. */
  opacity: number
  transform: string
}

declare global {
  interface Window {
    /** The shadow roots made since `keepRoots`. */
    __leaveRoots?: ShadowRoot[]
    /** The frames the sampler is reading. */
    toolbarFrames: Promise<Frame[]>
  }
}

const format = (page: Page) => page.locator('[role="toolbar"][aria-label="Format"]')
const link = (page: Page) => page.locator('[role="toolbar"][aria-label="Link"]')
const text = (page: Page, start: RegExp) => page.locator('.block-editor-input', { hasText: start }).first()

/** Runs before any overlay opens: keeps every shadow root made. */
async function keepRoots(page: Page) {
  await page.evaluate(() => {
    if (window.__leaveRoots) return
    window.__leaveRoots = []
    const attach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init) {
      const root = attach.call(this, init)
      window.__leaveRoots?.push(root)
      return root
    }
  })
}

/**
 * Starts reading every painted frame for `ms`: a 1 px probe changes width on
 * every animation frame, and a ResizeObserver made last reads the page when it
 * sees the change. Times count from the next keydown or mousedown.
 */
async function startFrames(page: Page, ms: number) {
  await page.evaluate((ms) => {
    window.toolbarFrames = new Promise<Frame[]>((resolve) => {
      const frames: Frame[] = []
      let pressAt = Infinity
      const note = () => {
        if (pressAt === Infinity) pressAt = performance.now()
      }
      window.addEventListener('keydown', note, { capture: true })
      window.addEventListener('mousedown', note, { capture: true })
      const start = performance.now()
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px;pointer-events:none'
      document.body.appendChild(probe)
      const ro = new ResizeObserver(() => {
        const now = performance.now()
        if (now > pressAt) {
          const copies: Element[] = []
          for (const root of window.__leaveRoots ?? []) {
            if (!(root.host as HTMLElement).inert) continue
            copies.push(...root.querySelectorAll('.floating-toolbar'))
          }
          const first = copies[0]
          const style = first === undefined ? null : getComputedStyle(first)
          frames.push({
            t: now - pressAt,
            live: document.querySelectorAll('.floating-toolbar').length,
            copies: copies.length,
            opacity: style === null ? NaN : Number(style.opacity),
            transform: style === null ? '' : style.transform,
          })
        }
        if (now - start > ms) {
          ro.disconnect()
          probe.remove()
          window.removeEventListener('keydown', note, { capture: true })
          window.removeEventListener('mousedown', note, { capture: true })
          resolve(frames)
        }
      })
      ro.observe(probe)
      const flip = () => {
        probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
        if (performance.now() - start < ms + 50) requestAnimationFrame(flip)
      }
      requestAnimationFrame(flip)
    })
  }, ms)
}

const readFrames = (page: Page) => page.evaluate(() => window.toolbarFrames)

/** Runs `gesture` while the frames are read for 600 ms, and returns them. */
async function framesOf(page: Page, gesture: () => Promise<void>): Promise<Frame[]> {
  await startFrames(page, 600)
  await gesture()
  return readFrames(page)
}

const brief = (frames: Frame[]) => JSON.stringify(frames.map((f) => [Math.round(f.t), f.live, f.copies, Number(f.opacity.toFixed(2)), f.transform]))

/** A leave: no live toolbar, a copy mid-fade early, and none after 250 ms. */
function expectFades(frames: Frame[]) {
  const detail = brief(frames)
  expect(frames.length, detail).toBeGreaterThan(10)
  for (const f of frames) expect(f.live, detail).toBe(0)
  expect(
    frames.some((f) => f.t < 100 && f.copies === 1 && f.opacity > 0.05 && f.opacity < 0.95),
    detail,
  ).toBe(true)
  for (const f of frames.filter((f) => f.t > 250)) expect(f.copies, detail).toBe(0)
}

/** An action or a key: no copy in any frame. */
function expectAtOnce(frames: Frame[]) {
  const detail = brief(frames)
  expect(frames.length, detail).toBeGreaterThan(10)
  for (const f of frames) expect(f.copies, detail).toBe(0)
}

/** The middle of the first `word` drawn in `el`. */
async function middleOf(el: Locator, word: string) {
  return el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      const r = range.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    throw new Error(`no "${word}"`)
  }, word)
}

/** "Harbour" selected in the first row, the formatting toolbar up and settled. */
async function selectWord(page: Page) {
  await gotoSection(page, 'Notebook')
  await keepRoots(page)
  await text(page, /^Harbour/).dblclick({ position: { x: 20, y: 10 } })
  await expect(format(page)).toBeVisible()
  await page.waitForTimeout(400)
}

/** The third row's link pill selected, its toolbar up and settled; returns the pill's middle. */
async function selectPill(page: Page) {
  await gotoSection(page, 'Notebook')
  await keepRoots(page)
  const mid = await middleOf(text(page, /^Read the/), 'tide tables')
  await page.mouse.click(mid.x, mid.y)
  await expect(link(page)).toBeVisible()
  await page.waitForTimeout(400)
  return mid
}

/** Runs `run` on a fresh launch of the fixture. */
async function onPage(run: (page: Page) => Promise<void>) {
  const ws = await launchWith(SOURCE)
  try {
    await run(ws.page)
  } finally {
    await ws.close()
  }
}

test('the formatting toolbar fades out on a click on blank space', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    expectFades(await framesOf(page, () => page.mouse.click(1200, 880)))
  })
})

test("the formatting toolbar fades out on a click into another row's text", async () => {
  await onPage(async (page) => {
    await selectWord(page)
    expectFades(await framesOf(page, () => text(page, /^Rope/).click()))
  })
})

test('the formatting toolbar fades out on a click elsewhere in its own row', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    const at = await middleOf(text(page, /^Harbour/), 'dusk')
    expectFades(await framesOf(page, () => page.mouse.click(at.x, at.y)))
  })
})

test('the formatting toolbar goes at once on Escape', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    expectAtOnce(await framesOf(page, () => page.keyboard.press('Escape')))
    await expect(format(page)).toHaveCount(0)
  })
})

test('the formatting toolbar goes at once on a typed letter', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    expectAtOnce(await framesOf(page, () => page.keyboard.type('x')))
    await expect(format(page)).toHaveCount(0)
  })
})

test('the formatting toolbar goes at once on its Search button', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    expectAtOnce(await framesOf(page, () => format(page).locator('[data-action="text.search"]').click()))
    await expect(format(page)).toHaveCount(0)
  })
})

test('the formatting toolbar stays through its Bold button', async () => {
  await onPage(async (page) => {
    await selectWord(page)
    const frames = await framesOf(page, () => format(page).locator('[data-action="text.bold"]').click())
    const detail = brief(frames)
    expect(frames.length, detail).toBeGreaterThan(10)
    for (const f of frames) {
      expect(f.live, detail).toBe(1)
      expect(f.copies, detail).toBe(0)
    }
  })
})

test('the link toolbar fades out on a click on blank space', async () => {
  await onPage(async (page) => {
    await selectPill(page)
    expectFades(await framesOf(page, () => page.mouse.click(1200, 880)))
  })
})

test("the link toolbar fades out on a click into its row's text", async () => {
  await onPage(async (page) => {
    await selectPill(page)
    const at = await middleOf(text(page, /^Read the/), 'first')
    expectFades(await framesOf(page, () => page.mouse.click(at.x, at.y)))
  })
})

test('the link toolbar goes at once on Escape', async () => {
  await onPage(async (page) => {
    await selectPill(page)
    expectAtOnce(await framesOf(page, () => page.keyboard.press('Escape')))
    await expect(link(page)).toHaveCount(0)
  })
})

test('the link toolbar goes at once on its Copy address button', async () => {
  await onPage(async (page) => {
    await selectPill(page)
    expectAtOnce(await framesOf(page, () => link(page).locator('[data-action="link.copy"]').click()))
    await expect(link(page)).toHaveCount(0)
  })
})

test("a second press on the link's pill swaps the toolbar for Edit link at once", async () => {
  await onPage(async (page) => {
    const mid = await selectPill(page)
    expectAtOnce(await framesOf(page, () => page.mouse.dblclick(mid.x, mid.y)))
    await expect(page.locator('.link-label-editor').getByLabel('Link label')).toBeFocused()
    await expect(link(page)).toHaveCount(0)
  })
})

test('under reduced motion the toolbar still fades out, and does not scale', async () => {
  await onPage(async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await selectWord(page)
    const frames = await framesOf(page, () => page.mouse.click(1200, 880))
    expectFades(frames)
    for (const f of frames.filter((f) => f.copies > 0)) expect(f.transform, brief(frames)).toBe('none')
  })
})
