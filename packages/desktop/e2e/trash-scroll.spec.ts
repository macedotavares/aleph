// Scrolling up the Trash goes up, all the way (your recording of
// 2026-11-16: "scrolling up in the trash was glitching out until i gave it a
// good yank in the scroll wheel"). Its rows read their note and their task
// box for themselves as they mounted and grew a moment later; the
// browser's scroll anchoring moved the view down for the growth, which
// carried the row out of the window before it was measured, and it mounted
// small again at the next step up. The Trash's read brings its rows whole
// now (`completeRows`, services/trash-view.ts), held by row-facts.test.ts.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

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

test('scrolling up the Trash moves only up, and reaches its top', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    for (let i = 1; i <= ROWS; i++) {
      await page.evaluate(
        (blockId) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId }),
        id(i),
      )
    }
    await gotoSection(page, 'Trash')
    await expect(page.locator('.trash-entry').first()).toBeVisible()

    // To the end, and settled there.
    const scroller = () => page.evaluate(() => {
      let el: HTMLElement | null = document.querySelector('.trash-outline')
      while (el !== null && !(el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible')) el = el.parentElement
      ;(window as unknown as { __scroller: HTMLElement | null }).__scroller = el
      return el === null ? null : { height: el.scrollHeight, view: el.clientHeight }
    })
    expect((await scroller())!.height).toBeGreaterThan((await scroller())!.view * 2)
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
    const box = (await page.locator('.trash-outline').boundingBox())!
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
    const back = offsets.flatMap((at, i) => (i > 0 && at > offsets[i - 1]! + 1 ? [`${offsets[i - 1]} → ${at}`] : []))
    expect(back, JSON.stringify(offsets)).toEqual([])
    expect(offsets[offsets.length - 1], JSON.stringify(offsets)).toBe(0)
  } finally {
    await ws.close()
  }
})
