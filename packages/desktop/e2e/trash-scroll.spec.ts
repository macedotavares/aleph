// Scrolling up the Trash goes up, all the way (a recording of
// 2026-11-16: scrolling up in the Trash glitched until the wheel was given a
// good yank). Its rows read their note and their task
// box for themselves as they mounted and grew a moment later; the
// browser's scroll anchoring moved the view down for the growth, which
// carried the row out of the window before it was measured, and it mounted
// small again at the next step up. The Trash's read brings its rows whole
// now (`completeRows`, services/trash-view.ts), held by row-facts.test.ts.
//
// An entry's Restore and Delete for good wait for the pointer to settle on
// it, then fade in, so a scroll under a still pointer shows none of them as
// it passes (D123, the word of 2026-11-16); focus shows them at once.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-16 Mon 09:00]'
const id = (n: number) => `ts000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const ROWS = 40

const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: ${STAMP}
:END:
${Array.from({ length: ROWS }, (_, i) => `*** TODO Task ${i + 1}, a row long enough to run onto a second line in the Trash, as a filed item's outcome often does
:PROPERTIES:
:ID: ${id(i + 1)}
:CREATED: ${STAMP}
:END:
Filed with a note under it, which the row draws beneath its text, small, and which wraps onto a second line too.
`).join('')}`

/** The workspace's rows trashed, and the Trash open. */
async function openFullTrash(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  for (let i = 1; i <= ROWS; i++) {
    await page.evaluate(
      (blockId) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId }),
      id(i),
    )
  }
  await gotoSection(page, 'Trash')
  await expect(page.locator('.trash-entry').first()).toBeVisible()
}

/** Runs in the page: on every frame for `ms`, the most opaque of the entries' buttons. */
const recordButtons = (page: Page, ms: number) => page.evaluate((ms) => new Promise<Array<{ t: number; opacity: number }>>((resolve) => {
  const frames: Array<{ t: number; opacity: number }> = []
  const begun = performance.now()
  const tick = () => {
    let opacity = 0
    for (const b of document.querySelectorAll('.trash-entry-action')) opacity = Math.max(opacity, Number(getComputedStyle(b).opacity))
    frames.push({ t: Math.round(performance.now() - begun), opacity: Math.round(opacity * 100) / 100 })
    if (performance.now() - begun < ms) requestAnimationFrame(tick)
    else resolve(frames)
  }
  requestAnimationFrame(tick)
}), ms)

test('scrolling up the Trash moves only up, and reaches its top', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await openFullTrash(page)

    // To the end, and settled there.
    const scroller = () => page.evaluate(() => {
      let el: HTMLElement | null = document.querySelector('.trash-outline')
      while (el !== null && !(el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible')) el = el.parentElement
      ;(window as unknown as { __scroller: HTMLElement | null }).__scroller = el
      return el === null ? null : { height: el.scrollHeight, view: el.clientHeight }
    })
    expect(present(await scroller()).height).toBeGreaterThan(present(await scroller()).view * 2)
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => { const el = (window as unknown as { __scroller: HTMLElement }).__scroller; el.scrollTop = el.scrollHeight })
      await page.waitForTimeout(500)
    }
    const start = await page.evaluate(() => (window as unknown as { __scroller: HTMLElement }).__scroller.scrollTop)
    expect(start).toBeGreaterThan(1000)

    // The view's offset on every frame while the wheel turns up, as a mouse's
    // wheel sends it, until the top or five seconds.
    const recording = page.evaluate(() => new Promise<number[]>((resolve) => {
      const el = (window as unknown as { __scroller: HTMLElement }).__scroller
      const offsets: number[] = []
      const begun = performance.now()
      const tick = () => {
        offsets.push(Math.round(el.scrollTop * 10) / 10)
        if (el.scrollTop > 0 && performance.now() - begun < 6000) requestAnimationFrame(tick)
        else resolve(offsets)
      }
      requestAnimationFrame(tick)
    }))
    const box = present(await page.locator('.trash-outline').boundingBox())
    const x = box.x + 200
    const y = 400
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    const begun = Date.now()
    while (Date.now() - begun < 5000) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -30 })
      await page.waitForTimeout(16)
      if (await page.evaluate(() => (window as unknown as { __scroller: HTMLElement }).__scroller.scrollTop === 0)) break
    }
    const offsets = await recording
    const back = offsets.flatMap((at, i) => (i > 0 && at > present(offsets[i - 1]) + 1 ? [`${String(offsets[i - 1])} → ${at}`] : []))
    expect(back, JSON.stringify(offsets)).toEqual([])
    expect(offsets[offsets.length - 1], JSON.stringify(offsets)).toBe(0)
  } finally {
    await ws.close()
  }
})

test('an entry’s buttons wait for the pointer to settle, a scroll under it shows none, and focus shows them at once', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await openFullTrash(page)
    const cdp = await page.context().newCDPSession(page)
    const entry = page.locator('.trash-entry').nth(2)
    const box = present(await entry.boundingBox())
    const x = box.x + box.width / 2
    const y = box.y + box.height - 10
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x, y: 20 })
    await page.waitForTimeout(400)

    // Settled on an entry: nothing for the wait, then a fade over `quick`.
    let recording = recordButtons(page, 700)
    await page.waitForTimeout(30)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    let frames = await recording
    const first = frames.find((f) => f.opacity > 0.02)
    expect(first, JSON.stringify(frames)).toBeDefined()
    expect(present(first).t, JSON.stringify(frames)).toBeGreaterThan(200)
    expect(frames.some((f) => f.opacity > 0.1 && f.opacity < 0.9), JSON.stringify(frames)).toBe(true)
    expect(present(frames[frames.length - 1]).opacity).toBe(1)

    // A scroll under the still pointer, a wheel's notches: once the
    // settled entry's buttons have gone, none shows.
    recording = recordButtons(page, 2200)
    const begun = Date.now()
    while (Date.now() - begun < 2000) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 100 })
      await page.waitForTimeout(110)
    }
    frames = await recording
    const scrolling = frames.filter((f) => f.t > 250 && f.t < 2000)
    expect(scrolling.length).toBeGreaterThan(60)
    expect(scrolling.filter((f) => f.opacity > 0.05), JSON.stringify(frames)).toEqual([])

    // The scroll over and the pointer still, the entry now under it shows
    // its buttons: the scroll's wait, then the pointer's.
    recording = recordButtons(page, 1200)
    frames = await recording
    expect(present(frames[frames.length - 1]).opacity, JSON.stringify(frames)).toBe(1)

    // Focus, where a key acts: at once.
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 })
    await page.waitForTimeout(400)
    recording = recordButtons(page, 300)
    await page.locator('.trash-entry').nth(1).locator('.trash-entry-action').first().focus()
    frames = await recording
    const shown = frames.find((f) => f.opacity > 0.5)
    expect(shown, JSON.stringify(frames)).toBeDefined()
    expect(present(shown).t, JSON.stringify(frames)).toBeLessThan(150)
  } finally {
    await ws.close()
  }
})
