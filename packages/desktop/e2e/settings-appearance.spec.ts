// Settings → Appearance (docs/plans/appearance-settings.md): the pane opens
// on Cmd+, , the tint pad re-tints the live chrome, the choice survives a
// relaunch, Use defaults restores the designed palette, and the guardrail
// keeps the accent off grey. The pads are canvas, so this is where their
// pixels are driven; the unit tests drive the same path from the keyboard.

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

test.describe('settings appearance', () => {
  test('tint applies live, survives a relaunch, and Use defaults restores the palette', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      const stockGround = await resolved(page, '--ground')
      const stockAccent = await resolved(page, '--accent')

      await openSettings(page)

      // A press around a third across, near the top: a saturated warm tint,
      // far from the stock blue.
      const tintPad = page.locator('.color-pad').first()
      const box = (await tintPad.boundingBox())!
      await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.15)

      const tintedGround = await resolved(page, '--ground')
      expect(tintedGround).not.toBe(stockGround)
      // The accent never moved, unless the guardrail had to pull it; at this
      // distance of hue it must not have.
      expect(await resolved(page, '--accent')).toBe(stockAccent)

      // The choice is already persisted (no save button), so a relaunch keeps
      // the chrome as it was left, from the first paint.
      const reopened = await ws.relaunch()
      expect(await resolved(reopened, '--ground')).toBe(tintedGround)

      await openSettings(reopened)
      await reopened.getByRole('button', { name: 'Use defaults' }).click()
      expect(await resolved(reopened, '--ground')).toBe(stockGround)
      expect(await resolved(reopened, '--accent')).toBe(stockAccent)
    } finally {
      await ws.close()
    }
  })

  test('the guardrail keeps the accent off grey', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)

      // Drag the accent to the very bottom: saturation zero, a grey accent,
      // which the guardrail refuses — the stored pair stays valid.
      const accentPad = page.locator('.color-pad').nth(1)
      const box = (await accentPad.boundingBox())!
      await page.mouse.click(box.x + box.width * 0.75, box.y + box.height - 1)

      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('aleph.appearance') ?? 'null'),
      )
      expect(stored).not.toBeNull()
      expect(stored.accentSat).toBeGreaterThan(0)

      // And the drawn accent is a colour, not a grey: its channels differ.
      // The computed value serializes as oklch(…), so a canvas resolves it.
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

  test('the pane opens from the profile menu, and a click outside closes it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.getByRole('button', { name: 'Profile and settings' }).click()
      await page.getByRole('menuitem', { name: 'Settings…' }).click()
      await expect(page.locator('.settings-pane')).toBeVisible()

      // The theme moved here: three states, system included.
      await expect(page.getByRole('radio', { name: 'Match system' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Light' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Dark' })).toBeVisible()

      await page.mouse.click(40, 400)
      await expect(page.locator('.settings-pane')).not.toBeVisible()
    } finally {
      await ws.close()
    }
  })
})
