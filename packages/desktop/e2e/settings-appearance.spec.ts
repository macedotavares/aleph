// Settings → Appearance (docs/plans/appearance-settings.md, revised
// 2026-10-01): the pane opens on Cmd+, and from the profile menu, behaves as
// a window (a click outside does nothing, the header drags it), previews the
// tint live, persists only on Save, and discards on close. The accent axis
// is its per-hue safe strip, so its lowest point is still a colour. The pads
// are canvas, so this is where their pixels are driven; the unit tests drive
// the same path from the keyboard.

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

/** A token's resolved colour, as the page would paint it. */
async function resolved(page: Page, token: string): Promise<string> {
  return page.evaluate(t => {
    const probe = document.createElement('div')
    probe.style.backgroundColor = `var(${t})`
    document.body.appendChild(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  }, token)
}

async function openSettings(page: Page): Promise<void> {
  await page.keyboard.press('Meta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
}

/** A press a third across, near the top: a saturated warm tint, far from the stock blue. */
async function pickATint(page: Page): Promise<void> {
  const pad = page.locator('.color-pad').first()
  // The pane scrolls: since the Spellcheck field (2026-10-10) the pad sits
  // below its first screen, so bring it up before pressing on its pixels.
  await pad.scrollIntoViewIfNeeded()
  const box = (await pad.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.15)
}

test.describe('settings appearance', () => {
  test('a tint previews live, dies with an unsaved close, and Save survives a relaunch', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      const stockGround = await resolved(page, '--ground')

      await openSettings(page)
      await pickATint(page)
      const tintedGround = await resolved(page, '--ground')
      expect(tintedGround).not.toBe(stockGround)

      // Closing without saving discards the preview.
      await page.keyboard.press('Escape')
      await expect(page.locator('.settings-pane')).not.toBeVisible()
      expect(await resolved(page, '--ground')).toBe(stockGround)

      // Saved, it holds — through the close and through a relaunch. The
      // tint compared is this pick's own: a press while the window still
      // pops open lands a hair off the last one's point.
      await openSettings(page)
      await pickATint(page)
      const chosenGround = await resolved(page, '--ground')
      expect(chosenGround).not.toBe(stockGround)
      await page.getByRole('button', { name: 'Save' }).click()
      await page.keyboard.press('Escape')
      expect(await resolved(page, '--ground')).toBe(chosenGround)

      const reopened = await ws.relaunch()
      expect(await resolved(reopened, '--ground')).toBe(chosenGround)

      // Use defaults stages the stock palette; Save makes it stick.
      await openSettings(reopened)
      await reopened.getByRole('button', { name: 'Use defaults' }).click()
      await reopened.getByRole('button', { name: 'Save' }).click()
      expect(await resolved(reopened, '--ground')).toBe(stockGround)
    } finally {
      await ws.close()
    }
  })

  test('the rail’s rows are the app sidebar’s: its icons, its selected row', async () => {
    // Your Inbox, 2026-10-17: Settings' rail follows the app's sidebar.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)
      const rows = page.locator('.settings-pane-nav .sidebar-item')
      await expect(rows).toHaveText(['Appearance', 'Sidebar', 'Storage', 'Calendar', 'Trails', 'PDFs', 'Shortcuts', 'Previews'])
      await expect(page.locator('.settings-pane-nav .sidebar-item--active')).toHaveText('Appearance')
      await expect(page.locator('.settings-pane-nav .app-menu-item')).toHaveCount(0)
      // The sidebar's icon size and colour, and the selected fill.
      const look = await page.evaluate(() => {
        const rail = document.querySelector('.settings-pane-nav .sidebar-item--active .sidebar-item-icon')!
        const side = document.querySelector('.sidebar .sidebar-item-icon')!
        const rs = getComputedStyle(rail), ss = getComputedStyle(side)
        return { size: [rs.fontSize, ss.fontSize], color: [rs.color, ss.color] }
      })
      expect(look.size[0]).toBe(look.size[1])
      expect(look.color[0]).toBe(look.color[1])
      await rows.filter({ hasText: 'Calendar' }).click()
      await expect(page.locator('.settings-pane-nav .sidebar-item--active')).toHaveText('Calendar')
    } finally {
      await ws.close()
    }
  })

  test('the accent strip bottoms out on a colour, never grey', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)

      // The very bottom of the accent pad is the per-hue safe floor.
      const accentPad = page.locator('.color-pad').nth(1)
      const box = (await accentPad.boundingBox())!
      await page.mouse.click(box.x + box.width * 0.75, box.y + box.height - 1)

      // The drawn accent is a colour, not a grey: its channels differ. The
      // computed value serializes as oklch(…), so a canvas resolves it.
      const [r, g, b] = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const ctx = canvas.getContext('2d')!
        const probe = document.createElement('div')
        probe.style.backgroundColor = 'var(--accent)'
        document.body.appendChild(probe)
        ctx.fillStyle = getComputedStyle(probe).backgroundColor
        probe.remove()
        ctx.fillRect(0, 0, 1, 1)
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      })
      expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeGreaterThan(10)
    } finally {
      await ws.close()
    }
  })

  test('the pane is a window: outside clicks do nothing, the header drags it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.getByRole('button', { name: 'Profile and settings' }).click()
      await page.getByRole('menuitem', { name: 'Settings…' }).click()
      const pane = page.locator('.settings-pane')
      await expect(pane).toBeVisible()

      // The theme moved here: three states, system included.
      await expect(page.getByRole('radio', { name: 'Auto' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Light' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Dark' })).toBeVisible()
      // The pads' labels are their names alone: no angle, no percentage.
      await expect(page.locator('.settings-item-label').filter({ hasText: 'Chrome tint' })).toHaveText('Chrome tint')
      await expect(page.locator('.settings-item-label').filter({ hasText: 'Accent' })).toHaveText('Accent')

      // A click on the outline behind leaves the window where it is.
      await page.mouse.click(40, 400)
      await expect(pane).toBeVisible()

      // The title bar drags it. Measured once the pane has finished opening: it
      // grows from 0.97 over `base`, and these checks can all pass within a
      // frame of it mounting, so a box read mid-growth is off by up to 11px.
      await pane.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const before = (await pane.boundingBox())!
      const header = page.locator('.settings-pane-toolbar')
      const hb = (await header.boundingBox())!
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
      await page.mouse.down()
      await page.mouse.move(hb.x + hb.width / 2 - 120, hb.y + hb.height / 2 + 60, { steps: 4 })
      await page.mouse.up()
      // The centred start sits on a fractional x, so the move lands within a
      // couple of pixels of the gesture.
      const after = (await pane.boundingBox())!
      expect(Math.abs(after.x - before.x + 120)).toBeLessThan(4)
      expect(Math.abs(after.y - before.y - 60)).toBeLessThan(4)

      await page.getByRole('button', { name: 'Close settings' }).click()
      await expect(pane).not.toBeVisible()
    } finally {
      await ws.close()
    }
  })
})
