// A click on a bullet collapses or expands its row after a 100 ms wait for
// a second press (Miguel's answers of 2026-10-08 and 2026-10-10; U3b's item 1 had it answer
// at once, after a 250 ms wait before, and a double click then caught the
// row halfway through opening). A double click inside the wait hoists with
// nothing toggled; a slower one, inside the 250 ms window, hoists after the
// toggle, and the hoist puts the row back, so Back finds it as it was.

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const BRAVO = 'bc000000-0000-4000-a000-000000000001'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Bravo one
${drawer(BRAVO)}**** b1
**** b2
*** Charlie
`

const B1 = 'bc000000-0000-4000-a000-000000000002'

// b1 has children and a property of its own, which load a frame after b1.
const NESTED = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Bravo one
${drawer(BRAVO)}**** b1
:PROPERTIES:
:ID: ${B1}
:CREATED: ${STAMP}
:STATUS: open
:END:
***** g1
***** g2
**** b2
*** Charlie
`

// In the page's own outline: since R4 the sidebar's Recent draws a row of
// the hoisted block too, with the outline's own row (2026-11-16).
const bulletOf = (page: Page, id: string) =>
  page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first().locator('.outline-item-bullet')
const bullet = (page: Page) => bulletOf(page, BRAVO)

/** From now on, every read of `parentId`'s rows answers `ms` late, a batch holding one included. */
async function holdBack(app: ElectronApplication, parentId: string, ms: number) {
  await app.evaluate(({ ipcMain }, { parentId, ms }) => {
    type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers
    const reads = (channel: string, args: unknown) =>
      (channel === 'get_children' || channel === 'read_children_windows') && JSON.stringify(args).includes(parentId)
    const late = () => new Promise((resolve) => setTimeout(resolve, ms))
    const one = handlers.get('aleph:invoke')!
    handlers.set('aleph:invoke', async (event, channel, args) => {
      if (reads(channel as string, args)) await late()
      return one(event, channel, args)
    })
    const many = handlers.get('aleph:invoke_many')!
    handlers.set('aleph:invoke_many', async (event, calls) => {
      if ((calls as Array<[string, unknown]>).some(([channel, args]) => reads(channel, args))) await late()
      return many(event, calls)
    })
  }, { parentId, ms })
}

/** Runs in the page: on every frame for `ms`, whether b1 shows and how tall Bravo's children are. */
function recordChildren(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<Array<{ t: number; b1: boolean; height: number | null }>>((resolve) => {
    const frames: Array<{ t: number; b1: boolean; height: number | null }> = []
    let mouseUp: number | null = null
    window.addEventListener('mouseup', () => { mouseUp = performance.now() }, { capture: true, once: true })
    const start = performance.now()
    const tick = () => {
      const now = performance.now()
      const row = [...document.querySelectorAll('.app-main .outline-item-row[data-placement-id]')]
        .find((r) => r.textContent?.includes('Bravo one'))
      const body = row?.parentElement?.querySelector(':scope > .outline-item-children') as HTMLElement | null
      // In Home: the hoisted view shows b1 as a row of its own.
      const b1 = document.querySelector('.hoist-title') === null
        && [...document.querySelectorAll('.app-main .block-editor-input')].some((e) => e.textContent === 'b1')
      frames.push({ t: mouseUp === null ? -1 : Math.round(now - mouseUp), b1, height: body ? Math.round(body.getBoundingClientRect().height) : null })
      if (now - start < ms) requestAnimationFrame(tick)
      else resolve(frames)
    }
    requestAnimationFrame(tick)
  }), ms)
}

test.describe('a click on a bullet', () => {
  test('expands the row after the 100 ms wait, and collapses it after it', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(bullet(page)).toBeVisible()

      const opening = recordChildren(page, 600)
      await page.waitForTimeout(30)
      await bullet(page).click()
      const open = await opening
      // The children mount once the wait is over, within a frame or two.
      const first = open.find((f) => f.t >= 0 && f.b1)
      expect(first, JSON.stringify(open)).toBeDefined()
      expect(first!.t).toBeGreaterThanOrEqual(100)
      expect(first!.t).toBeLessThan(170)

      await page.waitForTimeout(400)
      const closing = recordChildren(page, 600)
      await page.waitForTimeout(30)
      await bullet(page).click()
      const closed = await closing
      // The body starts shrinking once the wait is over and is gone by the end.
      const shrinking = closed.find((f) => f.t >= 0 && f.height !== null && f.height < 50)
      expect(shrinking, JSON.stringify(closed)).toBeDefined()
      expect(shrinking!.t).toBeGreaterThanOrEqual(100)
      expect(shrinking!.t).toBeLessThan(170)
      expect(closed[closed.length - 1]!.b1).toBe(false)
    } finally {
      await ws.close()
    }
  })

  test('a slower double click, past the wait, still hoists, and Back finds the row closed as it was', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(bullet(page)).toBeVisible()
      // Pressed where the bullet stands: a locator's click first waits for
      // it to hold still, which can carry the second press past the window.
      const box = (await bullet(page).boundingBox())!
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await page.mouse.click(at.x, at.y)
      // Past the 100 ms wait, inside the 250 ms window: the row has opened.
      await page.waitForTimeout(180)
      await page.mouse.click(at.x, at.y)
      await expect(page.locator('.hoist-title')).toHaveText('Bravo one')
      await page.waitForTimeout(300)
      await page.keyboard.press('ControlOrMeta+[')
      await expect(page.locator('.hoist-title')).toHaveCount(0)
      await page.waitForTimeout(300)
      await expect(page.locator('.block-editor-input', { hasText: /^b1$/ })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('grows to the height of everything it reveals, with no jump at the end', async () => {
    const ws = await launchWith(NESTED)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      // Open b1 inside Bravo, then close Bravo: b1 stays open inside it.
      await bullet(page).click()
      await page.waitForTimeout(400)
      await bulletOf(page, B1).click()
      await page.waitForTimeout(400)
      await bullet(page).click()
      await page.waitForTimeout(600)

      const opening = recordChildren(page, 600)
      await page.waitForTimeout(30)
      await bullet(page).click()
      const frames = await opening
      const heights = frames.map((f) => f.height).filter((h): h is number => h !== null)
      // Measured before the fix: 55 px for b1 and b2, then a snap to 110 px
      // when g1 and g2 landed. Now the last steps are the grow settling.
      const steps = heights.slice(1).map((h, i) => h - heights[i]!).filter((d) => d !== 0)
      expect(steps.length, JSON.stringify(frames)).toBeGreaterThan(3)
      expect(Math.abs(steps[steps.length - 1]!), JSON.stringify(frames)).toBeLessThan(10)
      expect(steps.every((d) => d > 0), JSON.stringify(frames)).toBe(true)
    } finally {
      await ws.close()
    }
  })

  for (const startOpen of [false, true]) {
    test(`twice hoists, and Back finds the row ${startOpen ? 'open' : 'closed'} as it was`, async () => {
      const ws = await launchWith(SOURCE)
      try {
        const { page } = ws
        await gotoSection(page, 'Notebook')
        if (startOpen) {
          await bullet(page).click()
          await page.waitForTimeout(400)
        }
        await expect(page.locator('.block-editor-input', { hasText: /^b1$/ })).toHaveCount(startOpen ? 1 : 0)

        await bullet(page).dblclick()
        await expect(page.locator('.hoist-title')).toHaveText('Bravo one')
        await page.waitForTimeout(300)

        // Bravo's rows answer 60 ms late on the way back, as on a busy
        // machine: Back's fade waits for them (the view gate), so they
        // land with Bravo. Its page used to mount a task after the gate
        // had let go, and 4 Backs in 10 drew Bravo open over no rows for
        // a frame, at 0 px then 55 (2026-11-20); this delay made it every one.
        await holdBack(ws.app, BRAVO, 60)
        const returning = recordChildren(page, 500)
        await page.waitForTimeout(30)
        await page.keyboard.press('ControlOrMeta+[')
        const frames = await returning
        await expect(page.locator('.hoist-title')).toHaveCount(0)
        // Bravo comes back as it was, with nothing animating: closed, its
        // children never show; open, they show at one height throughout.
        for (const f of frames.slice(-10)) expect(f.b1, JSON.stringify(frames)).toBe(startOpen)
        if (startOpen) {
          const heights = new Set(frames.filter((f) => f.height !== null).map((f) => f.height))
          expect([...heights], JSON.stringify(frames)).toHaveLength(1)
        } else {
          expect(frames.some((f) => f.b1), JSON.stringify(frames)).toBe(false)
        }
      } finally {
        await ws.close()
      }
    })
  }
})
