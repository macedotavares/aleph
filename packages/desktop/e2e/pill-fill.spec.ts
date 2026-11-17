// A selected pill's fill, and an open chip's (design-system D132): the
// accent, or the pill's tag colour, toned down (`--pill-fill`), where the
// whole accent read as jarring (your word, 2026-11-17, with a screenshot of
// a selected web link in the dark theme). Read from the pixels, for every
// inline pill: a node's, a tagged node's, a web link's and an open file
// chip's. Each fill reads against its ground, stands well short of the whole
// colour, and its label keeps text's contrast, in both themes.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { colourDistance, mainColour, type Rgb } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-17 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const RIO = 'af000000-0000-4000-a000-000000000001'
const MARTA = 'af000000-0000-4000-a000-000000000002'
const PESSOA = 'af000000-0000-4000-a000-0000000000a1'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[id:${RIO}][Rio]]
${drawer('af000000-0000-4000-a000-000000000011')}*** [[id:${MARTA}][Marta]]
${drawer('af000000-0000-4000-a000-000000000012')}*** see [[https://example.com/a][the site]] now
${drawer('af000000-0000-4000-a000-000000000013')}*** look [[file:assets/pic.png][pic.png]] here
${drawer('af000000-0000-4000-a000-000000000014')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Rio
${drawer(RIO)}*** Marta  :pessoa:
${drawer(MARTA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
${drawer(PESSOA, ':COLOR: teal\n')}`

// A 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

/** A colour as the page paints it: a swatch of `expr`, read from its pixels. */
async function painted(page: Page, expr: string): Promise<Rgb> {
  await page.evaluate((expr) => {
    const swatch = document.createElement('div')
    swatch.id = 'pill-fill-swatch'
    swatch.style.cssText = `position:fixed;left:0;top:0;width:24px;height:24px;z-index:99999;background:${expr}`
    document.body.appendChild(swatch)
  }, expr)
  const colour = await mainColour(page, { x: 2, y: 2, width: 20, height: 20 })
  await page.evaluate(() => document.getElementById('pill-fill-swatch')?.remove())
  return colour
}

/** WCAG's contrast between two colours. */
function contrast(a: Rgb, b: Rgb): number {
  const luminance = (rgb: Rgb) => {
    const [r, g, bl] = rgb.map((c) => {
      const v = c / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The fill of `pill`, the colour most of its box draws. */
async function fillOf(page: Page, pill: Locator): Promise<Rgb> {
  const b = (await pill.boundingBox())!
  return mainColour(page, { x: b.x + 1, y: b.y + 1, width: b.width - 2, height: b.height - 2 })
}

test('a selected pill and an open chip fill with the accent toned down, in both themes', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'pic.png'), PNG)
    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(page, 'Home')

    const widget = (id: string) => page.locator(`.pill-widget[data-block-id="${id}"]`).first()
    const web = page.locator('.block-editor-input .web-link')
    const chip = page.locator('.block-editor-input .file-chip')
    // The chip's figure open, the chip no longer the selection.
    await chip.click()
    await expect(chip).toHaveAttribute('data-open', 'true')
    await page.keyboard.press('ArrowRight')
    await expect(chip).not.toHaveAttribute('data-selected', 'true')

    /** Selects the node pill `id` whole. */
    const select = async (id: string) => {
      await widget(id).locator('.clone-pill').click()
      await expect(widget(id)).toHaveAttribute('data-slot', 'selected')
    }

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const ground = await painted(page, 'var(--surface)')
      const ink = await painted(page, 'var(--ink)')
      const accent = await painted(page, 'var(--accent)')
      const teal = await painted(page, 'var(--tag-teal)')

      const cases: Array<{ name: string; whole: Rgb; fill: () => Promise<Rgb> }> = [
        { name: 'a node pill', whole: accent, fill: async () => (await select(RIO), fillOf(page, widget(RIO).locator('.clone-pill'))) },
        { name: 'a tagged node pill', whole: teal, fill: async () => (await select(MARTA), fillOf(page, widget(MARTA).locator('.clone-pill'))) },
        {
          name: 'a web link',
          whole: accent,
          fill: async () => {
            await web.click()
            await expect(web).toHaveAttribute('data-selected', 'true')
            return fillOf(page, web.locator('.web-link-label'))
          },
        },
        { name: 'an open chip', whole: accent, fill: async () => (await page.keyboard.press('Escape'), fillOf(page, chip)) },
      ]
      for (const { name, whole, fill } of cases) {
        const colour = await fill()
        const at = `${theme}, ${name}: ${colour} on ${ground}, the whole ${whole}`
        // It reads against the ground…
        expect(colourDistance(colour, ground), at).toBeGreaterThan(0.07)
        // …stands well short of the whole colour…
        expect(colourDistance(colour, whole), at).toBeGreaterThan(0.1)
        // …and its label keeps text's contrast.
        expect(contrast(colour, ink), at).toBeGreaterThanOrEqual(4.5)
      }
    }
  } finally {
    await ws.close()
  }
})
