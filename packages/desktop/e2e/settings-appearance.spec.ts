// Settings → Appearance (docs/plans/appearance-settings.md, revised
// 2026-10-01 and 2026-10-24): the pane opens on Cmd+, and from the profile
// menu, behaves as a window (a click outside does nothing, the header drags
// it), and applies the tint at once and keeps it, Revert taking it back to
// what it was when the pane opened. The colours are
// five strips (Five strips, 2026-10-19); the accent's vividness runs over
// its per-hue safe range, so its lowest point is still a colour, and the
// depth steps the off-white page down. The strips are canvas, so this is where
// their pixels are driven; the unit tests drive the same path from the
// keyboard.

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'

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

/** The colour painted at a point, read from a screenshot. */
async function pixelAt(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, animations: 'disabled' })
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const g = new OffscreenCanvas(1, 1).getContext('2d')
    if (g === null) throw new Error('no canvas')
    g.drawImage(bitmap, 0, 0)
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }, png.toString('base64'))
}

async function openSettings(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
}

/** A press on a strip, this far along it. */
async function pressStrip(page: Page, name: string, at: number): Promise<void> {
  const strip = page.getByRole('slider', { name })
  // The pane scrolls: the colours sit below its first screen, so bring the
  // strip up before pressing on its pixels.
  await strip.scrollIntoViewIfNeeded()
  const box = present(await strip.boundingBox())
  await page.mouse.click(box.x + Math.max(1, Math.min(box.width - 1, box.width * at)), box.y + box.height / 2)
}

/** A warm hue, vivid: far from the stock blue. */
async function pickATint(page: Page): Promise<void> {
  await pressStrip(page, 'Chrome hue', 0.1)
  await pressStrip(page, 'Chrome vividness', 0.9)
}

test.describe('settings appearance', () => {
  test('a tint applies at once and stays through a close and a relaunch; Revert and Use defaults take it back', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      const stockGround = await resolved(page, '--ground')
      await openSettings(page)
      await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Revert' })).toBeDisabled()

      // Picked, it shows, and stays when the pane closes.
      await pickATint(page)
      const chosenGround = await resolved(page, '--ground')
      expect(chosenGround).not.toBe(stockGround)
      await page.keyboard.press('Escape')
      await expect(page.locator('.settings-pane')).not.toBeVisible()
      expect(await resolved(page, '--ground')).toBe(chosenGround)

      // A press is kept as it lets go: a relaunch with the pane still open
      // comes back with it.
      await openSettings(page)
      await pressStrip(page, 'Chrome hue', 0.6)
      const pressedGround = await resolved(page, '--ground')
      expect(pressedGround).not.toBe(chosenGround)
      const reopened = await ws.relaunch()
      expect(await resolved(reopened, '--ground')).toBe(pressedGround)

      // Revert takes the colours back to what they were when Settings opened.
      await openSettings(reopened)
      await expect(reopened.getByRole('button', { name: 'Revert' })).toBeDisabled()
      await pressStrip(reopened, 'Chrome hue', 0.3)
      expect(await resolved(reopened, '--ground')).not.toBe(pressedGround)
      await reopened.getByRole('button', { name: 'Revert' }).click()
      expect(await resolved(reopened, '--ground')).toBe(pressedGround)

      // Use defaults puts back the stock palette, kept as well.
      await reopened.getByRole('button', { name: 'Use defaults' }).click()
      expect(await resolved(reopened, '--ground')).toBe(stockGround)
      const third = await ws.relaunch()
      expect(await resolved(third, '--ground')).toBe(stockGround)
    } finally {
      await ws.close()
    }
  })

  test('the depth steps the off-white page down, and vividness alone leaves it as it was', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.emulateMedia({ colorScheme: 'light' })
      const rest = await resolved(page, '--surface')
      await openSettings(page)
      await pressStrip(page, 'Chrome depth', 1)
      expect(await resolved(page, '--surface')).not.toBe(rest)
      await expect(page.getByRole('slider', { name: 'Chrome depth' })).toHaveAttribute('aria-valuenow', '100')
      // Vividness alone leaves the page as it was.
      await page.getByRole('slider', { name: 'Chrome depth' }).press('Home')
      await pressStrip(page, 'Chrome vividness', 1)
      expect(await resolved(page, '--surface')).toBe(rest)
    } finally {
      await ws.close()
    }
  })

  test('the page paints neither pure white in light nor pure black in dark', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      for (const [colorScheme, painted] of [['light', [250, 250, 250]], ['dark', [27, 28, 35]]] as const) {
        await page.emulateMedia({ colorScheme })
        // The page's lower right, clear of the sidebar and the rows.
        const { x, y } = await page.evaluate(() => ({ x: innerWidth - 60, y: innerHeight - 120 }))
        await expect.poll(() => pixelAt(page, x, y), { message: colorScheme }).toEqual([...painted])
      }
    } finally {
      await ws.close()
    }
  })

  test('About shows Aleph’s version, the one the bundle carries, its build count and commit', async () => {
    // The answers of 2026-11-14: 0.phase.stage, then the build count and commit.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page, app } = ws
    try {
      const version = await app.evaluate(({ app }) => app.getVersion())
      expect(version).toMatch(/^0\.\d+\.\d+$/)
      await openSettings(page)
      await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'About' }).click()
      await expect(page.locator('.settings-about-version')).toHaveText(new RegExp(`^${version.replaceAll('.', '\\.')} \\(\\d+ · [0-9a-f]{8}\\)$`))
      // About also describes updates since the signed releases (2026-12-17): the phase's line is the one that names a phase.
      await expect(page.locator('.settings-item-description', { hasText: /^Phase / })).toContainText(`stage ${String(version.split('.')[2])}`)
    } finally {
      await ws.close()
    }
  })

  test('the rail’s rows are the app sidebar’s: its icons, its selected row', async () => {
    // The Inbox, 2026-10-17: Settings' rail follows the app's sidebar.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)
      const rows = page.locator('.settings-pane-nav .sidebar-item')
      await expect(rows).toHaveText(['Workspace', 'Appearance', 'Sidebar', 'Features', 'Storage', 'Calendar', 'PDFs', 'Shortcuts', 'Previews', 'Places', 'Connections', 'About'])
      await expect(page.locator('.settings-pane-nav .sidebar-item--active')).toHaveText('Appearance')
      await expect(page.locator('.settings-pane-nav .app-menu-item')).toHaveCount(0)
      // The sidebar's icon size and colour, and the selected fill.
      const look = await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const rail = inPage(document.querySelector('.settings-pane-nav .sidebar-item--active .sidebar-item-icon'))
        const side = inPage(document.querySelector('.sidebar .sidebar-item-icon'))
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

  test('the rail keeps its rows’ width and its lights where they are as it scrolls in a short window', async () => {
    // The answers of 2026-11-18: room for the bar at all times, the list's
    // right edge 3 px wider than its left; the lights stay as it scrolls.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)
      // Its arrival scales it from 0.97: measured once it has landed.
      await page.waitForTimeout(600)
      const list = page.locator('.settings-pane-nav-list')
      const first = list.locator('.sidebar-item').first()
      const close = page.getByRole('button', { name: 'Close settings' })
      const tall = present(await first.boundingBox())
      const box = present(await list.boundingBox())
      expect(Math.round(tall.x - box.x)).toBe(8)
      expect(Math.round(box.x + box.width - (tall.x + tall.width))).toBe(11)
      // Too short for its rows: it scrolls, the rows as wide as before.
      await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; inPage(document.querySelector<HTMLElement>('.settings-pane')).style.height = '400px' })
      await expect.poll(() => list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      expect(present(await first.boundingBox()).width).toBe(tall.width)
      const lights = present(await close.boundingBox())
      await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
      expect(await close.boundingBox()).toEqual(lights)
      await expect(close).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('the accent strip bottoms out on a colour, never grey', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)

      // The start of the accent's vividness is the per-hue safe floor.
      await pressStrip(page, 'Accent hue', 0.75)
      await pressStrip(page, 'Accent vividness', 0)

      // The drawn accent is a colour, not a grey: its channels differ. The
      // computed value serializes as oklch(…), so a canvas resolves it.
      const [r, g, b] = await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const ctx = inPage(canvas.getContext('2d'))
        const probe = document.createElement('div')
        probe.style.backgroundColor = 'var(--accent)'
        document.body.appendChild(probe)
        ctx.fillStyle = getComputedStyle(probe).backgroundColor
        probe.remove()
        ctx.fillRect(0, 0, 1, 1)
        return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
      })
      expect(Math.max(present(r), present(g), present(b)) - Math.min(present(r), present(g), present(b))).toBeGreaterThan(10)
    } finally {
      await ws.close()
    }
  })

  test('the first opening after launch paints at once: the accent strip is warmed in idle time', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      // A moment after launch, as someone reaches for the cog.
      await page.waitForTimeout(1500)
      await page.evaluate(() => {
        const w = window as unknown as { __long: number[] }
        w.__long = []
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__long.push(Math.round(e.duration)) }).observe({ type: 'longtask' })
      })
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(page.locator('.settings-pane')).toBeVisible()
      await page.waitForTimeout(300)
      // It froze 236 to 258 ms computing the strip (the word of 2026-11-13).
      const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long)
      expect(long.filter((d) => d >= 100)).toEqual([])
    } finally {
      await ws.close()
    }
  })

  test('the pane is a window: outside clicks do nothing, the header drags it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const pane = page.locator('.settings-pane')
      await expect(pane).toBeVisible()
      await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()

      // The theme moved here: three states, system included.
      await expect(page.getByRole('radio', { name: 'Auto' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Light' })).toBeVisible()
      await expect(page.getByRole('radio', { name: 'Dark' })).toBeVisible()
      // The strips' labels are their names alone: no angle, no percentage.
      for (const name of ['Chrome hue', 'Chrome vividness', 'Chrome depth', 'Accent hue', 'Accent vividness']) {
        await expect(page.locator('.settings-item-label').filter({ hasText: name })).toHaveText(name)
      }

      // A click on the outline behind leaves the window where it is.
      await page.mouse.click(40, 400)
      await expect(pane).toBeVisible()

      // The title bar drags it. Measured once the pane has finished opening: it
      // grows from 0.97 over `base`, and these checks can all pass within a
      // frame of it mounting, so a box read mid-growth is off by up to 11px.
      await pane.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const before = present(await pane.boundingBox())
      const header = page.locator('.settings-pane-toolbar')
      const hb = present(await header.boundingBox())
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
      await page.mouse.down()
      await page.mouse.move(hb.x + hb.width / 2 - 120, hb.y + hb.height / 2 + 60, { steps: 4 })
      await page.mouse.up()
      // The centred start sits on a fractional x, so the move lands within a
      // couple of pixels of the gesture.
      const after = present(await pane.boundingBox())
      expect(Math.abs(after.x - before.x + 120)).toBeLessThan(4)
      expect(Math.abs(after.y - before.y - 60)).toBeLessThan(4)

      await page.getByRole('button', { name: 'Close settings' }).click()
      await expect(pane).not.toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('a page keeps its layout once it scrolls: the scrollbar takes no width from it', async () => {
    // The Inbox, 2026-11-17: a page long enough to scroll sat 11px narrower
    // than a short one, the scrollbar's width, so its controls moved left the
    // moment the bar showed.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openSettings(page)
      const pane = page.locator('.settings-pane')
      await pane.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

      /** Where the page sits in its scroller, and whether the scroller scrolls. */
      const read = async () => {
        // A section that reads its data first draws its page a moment later.
        await expect(page.locator('.settings-pane-content .settings-page')).toBeVisible()
        return page.evaluate(() => {
          const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
          const content = inPage(document.querySelector('.settings-pane-content'))
          const box = content.getBoundingClientRect()
          const sheet = inPage(content.querySelector('.settings-page')).getBoundingClientRect()
          return {
            scrolls: content.scrollHeight > content.clientHeight,
            left: sheet.left - box.left,
            right: box.right - sheet.right,
          }
        })
      }

      // Every section, at the window's own size: some fit, some scroll.
      const rows = page.locator('.settings-pane-nav .sidebar-item')
      const names = await rows.allTextContents()
      const seen: Array<{ name: string; scrolls: boolean; left: number; right: number }> = []
      for (const name of names) {
        await rows.filter({ hasText: name }).click()
        await expect(page.locator('.settings-pane-title')).toHaveText(name)
        seen.push({ name, ...(await read()) })
      }
      expect(seen.some((s) => s.scrolls)).toBe(true)
      expect(seen.some((s) => !s.scrolls)).toBe(true)
      // The page's own 24px each side (--space-7), on every one of them.
      for (const s of seen) {
        expect(s.left, s.name).toBeCloseTo(24, 1)
        expect(s.right, s.name).toBeCloseTo(24, 1)
      }

      // One page across the change: a section that fits, then grown past the
      // window, as a page grows when a switch shows the rows under it.
      const fits = present(seen.find((s) => !s.scrolls))
      await rows.filter({ hasText: fits.name }).click()
      await expect(page.locator('.settings-pane-title')).toHaveText(fits.name)
      const control = page.locator('.settings-pane-content .settings-item-control').first()
      const before = present(await control.boundingBox())
      await pane.evaluate((el) => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const sheet = inPage(el.querySelector<HTMLElement>('.settings-pane-content .settings-page'))
        // Taller than any window: the page scrolls whatever the pane's height.
        sheet.style.minHeight = '2000px'
      })
      expect((await read()).scrolls).toBe(true)
      const after = present(await control.boundingBox())
      expect(after.x).toBeCloseTo(before.x, 1)
      expect(after.width).toBeCloseTo(before.width, 1)
    } finally {
      await ws.close()
    }
  })
})
