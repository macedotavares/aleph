// An overlay is painted and stacked, or it is not an overlay.
//
// Reported 2026-09-24 with a screenshot: the settings popover rendered as
// bare text over the outline — the tree showed through at full contrast and
// its items sat directly on top of "Multi · Multiple". Not a low opacity: the
// element had geometry and no surface at all.
//
// `ContextMenu` did `className={className}` — a REPLACEMENT — so a caller
// passing its own class got no base class, and the paint lived on a
// hand-maintained selector list that `.settings-popover` had never joined.
// Every new overlay had to remember to join it; this asserts none of them
// has to.

import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { present } from '@aleph/shared'
import { rowWithText } from './rows.js'

/** The background's alpha, whatever colour syntax Chromium serialises to. */
function alphaOf(bg: string): number {
  const t = bg.trim()
  const slash = /\/\s*([\d.]+%?)\s*\)$/.exec(t)
  if (slash) return present(slash[1]).endsWith('%') ? parseFloat(present(slash[1])) / 100 : parseFloat(present(slash[1]))
  const m = /^rgba?\(([^)]+)\)$/.exec(t)
  if (!m) return NaN
  const parts = present(m[1]).split(',').map(p => parseFloat(p.trim()))
  return parts.length > 3 ? present(parts[3]) : 1
}

/**
 * Painted means the overlay is a surface, and since D38 that surface is
 * glass: a veil you cannot read the outline through (the 78% tint) over a
 * backdrop blur. The bug this file guards is still "no surface at all";
 * the upper bound holds the glass translucent.
 */
function isGlass(bg: string, backdropFilter: string): boolean {
  const alpha = alphaOf(bg)
  return alpha >= 0.5 && alpha <= 0.95 && backdropFilter.includes('blur(')
}

test.describe('overlays are painted', () => {
  test('the settings popover has a surface, a shadow and a stacking order', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await rowWithText(page, 'notes').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(500)

      await page.locator('.settings-row-value').first().click()
      await page.waitForTimeout(400)

      const popover = page.locator('.settings-popover')
      await expect(popover).toBeVisible()

      const style = await popover.evaluate((el) => {
        const cs = getComputedStyle(el)
        return {
          background: cs.backgroundColor,
          blur: cs.backdropFilter,
          shadow: cs.boxShadow,
          zIndex: cs.zIndex,
          position: cs.position,
        }
      })

      // The three things the screenshot showed missing.
      expect(isGlass(style.background, style.blur), `surface was ${style.background} / ${style.blur}`).toBe(true)
      expect(style.shadow === 'none', `box-shadow was ${style.shadow}`).toBe(false)
      expect(Number(style.zIndex), `z-index was ${style.zIndex}`).toBeGreaterThan(0)
      expect(style.position).toBe('fixed')
    } finally {
      await ws.close()
    }
  })

  test('the block context menu keeps its own look', async () => {
    // The floor is `:where()`, so a caller that paints itself still wins on
    // every property it sets. Regression guard for the fix, not the bug.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await rowWithText(page, 'Write the thing').click({ button: 'right' })
      await page.waitForTimeout(400)

      const menu = page.locator('.block-context-menu')
      await expect(menu).toBeVisible()
      const style = await menu.evaluate((el) => {
        const cs = getComputedStyle(el)
        return { background: cs.backgroundColor, blur: cs.backdropFilter, radius: cs.borderRadius, zIndex: cs.zIndex }
      })
      expect(isGlass(style.background, style.blur), `surface was ${style.background} / ${style.blur}`).toBe(true)
      // The menu now takes background, border, shadow and stacking from the
      // floor — those four were declared here under alias token names and
      // were deleted. The RADIUS is its one real difference and must
      // survive: 26px (--radius-lg) where the floor gives 18px.
      expect(style.zIndex).toBe('1100')
      expect(style.radius).toBe('26px')
    } finally {
      await ws.close()
    }
  })

  test('a menu sits at the standard overlay level', async () => {
    // `.app-menu` declared `z-index: 60` at class specificity, which beat the
    // floor and left a MENU below every panel in the app.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.locator('.sidebar-workspace-trigger').click()
      const menu = page.locator('.app-menu')
      await expect(menu).toBeVisible()
      const z = await menu.evaluate(el => getComputedStyle(el).zIndex)
      expect(Number(z)).toBeGreaterThanOrEqual(1000)
    } finally {
      await ws.close()
    }
  })

  test('the mention popup is painted, stacked and fixed', async () => {
    // It carried `position: absolute; left: 56px; top: 100%` from before it
    // was portalled, and was painted twice at equal specificity.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await rowWithText(page, 'Write the thing').locator('.block-editor-input').first().click()
      await page.keyboard.press(lineEndKey)
      await page.keyboard.type(' @')
      await page.waitForTimeout(700)

      const popup = page.locator('.mention-autocomplete').first()
      await expect(popup).toBeVisible()
      const style = await popup.evaluate(el => {
        const cs = getComputedStyle(el)
        return {
          bg: cs.backgroundColor,
          blur: cs.backdropFilter,
          z: cs.zIndex,
          pos: cs.position,
          shadow: cs.boxShadow,
          radius: cs.borderRadius,
        }
      })
      expect(isGlass(style.bg, style.blur), `surface was ${style.bg} / ${style.blur}`).toBe(true)
      expect(style.pos).toBe('fixed')
      expect(Number(style.z)).toBeGreaterThan(0)
      expect(style.shadow).not.toBe('none')
      // Its background, border and shadow now come from the floor; the
      // radius is the one thing it still declares, and it must survive.
      expect(style.radius).toBe('26px')
    } finally {
      await ws.close()
    }
  })

  test('every overlay the primitive renders carries the base class', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await rowWithText(page, 'Write the thing').click({ button: 'right' })
      await page.waitForTimeout(400)
      await expect(page.locator('.block-context-menu.overlay-surface')).toHaveCount(1)
    } finally {
      await ws.close()
    }
  })
})

// Filed 2026-10-06: opening Cmd+F darkened the page, then blurred it. The
// container faded in, and an element whose opacity is under 1 is the backdrop
// root for everything inside it, so the scrim's blur and the modal's glass
// had nothing to blur until the fade ended (D38). The blurring layers fade
// themselves; the container never does.
// A dialog's had a scrim of its own, with the same fault and no blur at all
// (2026-12-29, of the Share window): they are one scrim now.
interface ScrimFrame {
  container: number
  scrim: number
  blur: string
}

/** The modal's container and its scrim, frame by frame for 600 ms, while `open` opens it. */
async function scrimFrames(page: Page, open: () => Promise<void>): Promise<ScrimFrame[]> {
  const sampling = page.evaluate(
    () =>
      new Promise<ScrimFrame[]>((resolve) => {
        const frames: ScrimFrame[] = []
        const start = performance.now()
        const tick = () => {
          const backdrop = document.querySelector('.modal-backdrop')
          if (backdrop) {
            const scrim = getComputedStyle(backdrop, '::before')
            frames.push({ container: parseFloat(getComputedStyle(backdrop).opacity), scrim: parseFloat(scrim.opacity), blur: scrim.backdropFilter })
          }
          if (performance.now() - start < 600) requestAnimationFrame(tick)
          else resolve(frames)
        }
        requestAnimationFrame(tick)
      }),
  )
  await open()
  return sampling
}

test("a modal's scrim blurs as it darkens, Cmd+F's and a dialog's alike: the container never fades", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    // A file no node links to, so Storage offers Clean up, which asks in a dialog.
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'unused.txt'), 'nothing links here')
    await gotoSection(page, 'Library')
    const search = await scrimFrames(page, () => page.keyboard.press('ControlOrMeta+f'))
    await page.keyboard.press('Escape')
    await expect(page.locator('.modal-backdrop')).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav button', { hasText: 'Storage' }).click()
    const cleanUp = page.locator('.settings-item .btn', { hasText: 'Clean up…' })
    await expect(cleanUp).toBeVisible()
    const dialog = await scrimFrames(page, () => cleanUp.click())
    await expect(page.locator('.confirm-dialog')).toBeVisible()

    for (const frames of [search, dialog]) {
      expect(frames.length).toBeGreaterThan(0)
      expect(frames.every((f) => f.container === 1)).toBe(true)
      expect(frames.every((f) => f.blur === 'blur(2px)')).toBe(true)
      // The scrim itself fades in.
      expect(frames.some((f) => f.scrim < 1)).toBe(true)
      expect(present(frames.at(-1)).scrim).toBe(1)
    }
  } finally {
    await ws.close()
  }
})

test('Cmd+F and Cmd+K are on the shared surface, keep their deeper shadow, and grow in from their own centre (backlog #1603)', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    for (const key of ['ControlOrMeta+f', 'ControlOrMeta+k']) {
      await page.keyboard.press(key)
      const modal = page.locator('.global-search-modal')
      await expect(modal).toBeVisible()
      await page.waitForTimeout(500)
      const read = await modal.evaluate((el) => {
        const s = getComputedStyle(el)
        const box = el.getBoundingClientRect()
        const floor = document.createElement('div')
        floor.className = 'overlay-surface'
        document.body.append(floor)
        const f = getComputedStyle(floor)
        const out = {
          onFloor: el.classList.contains('overlay-surface'),
          origin: s.transformOrigin,
          half: `${box.width / 2}px ${box.height / 2}px`,
          background: s.backgroundColor === f.backgroundColor,
          border: s.borderTopColor === f.borderTopColor && s.borderTopWidth === f.borderTopWidth,
          shadowDeeper: s.boxShadow !== f.boxShadow,
          blur: s.backdropFilter === f.backdropFilter,
        }
        floor.remove()
        return out
      })
      expect(read.onFloor).toBe(true)
      expect(read.origin).toBe(read.half)
      expect(read.background && read.border && read.blur).toBe(true)
      expect(read.shadowDeeper).toBe(true)
      await page.keyboard.press('Escape')
      await expect(modal).toHaveCount(0)
    }
  } finally {
    await ws.close()
  }
})
