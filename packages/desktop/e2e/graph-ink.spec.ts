// The Graph on two canvases (docs/plans/ea14-the-graph-at-a-million.md,
// EA14c): the GPU draws the nodes on the lower one, and the canvas above it
// their labels. Read from the pixels, in both themes: a tag's ring stands
// centred where the scene places its node, and its label centred under it,
// each within the alignment rule's 0.75px.

import { expect, test, type Page } from '@playwright/test'
import { graphNode, waitForSettled, zoomTo } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ANA = 'ef000000-0000-4000-a000-000000000001'
const EVA = 'ef000000-0000-4000-a000-000000000002'
const TAG = 'tag:mm'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :mm:
${drawer(ANA)}*** Eva  :mm:
${drawer(EVA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** mm
${drawer('ef000000-0000-4000-a000-0000000000aa', ':COLOR: teal\n')}`

interface Centre {
  x: number
  y: number
}

/**
 * The centre of the pixels within `clip` near `color` (an `rgb()` string),
 * in the page's CSS pixels, read at the device's scale; null when none are.
 */
async function centreOf(page: Page, clip: { x: number; y: number; width: number; height: number }, color: string): Promise<Centre | null> {
  const x = Math.floor(clip.x)
  const y = Math.floor(clip.y)
  const whole = { x, y, width: Math.ceil(clip.x + clip.width) - x, height: Math.ceil(clip.y + clip.height) - y }
  const png = await page.screenshot({ clip: whole, scale: 'device', animations: 'disabled' })
  return page.evaluate(async ({ b64, clip, color }) => {
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')
    if (g === null) throw new Error('no 2d context')
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const [r0, g0, b0] = (color.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number]
    const scale = bitmap.width / clip.width
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (let py = 0; py < bitmap.height; py++) {
      for (let px = 0; px < bitmap.width; px++) {
        const i = (py * bitmap.width + px) * 4
        if (Math.abs((d[i] ?? 0) - r0) + Math.abs((d[i + 1] ?? 0) - g0) + Math.abs((d[i + 2] ?? 0) - b0) > 36) continue
        left = Math.min(left, px)
        right = Math.max(right, px + 1)
        top = Math.min(top, py)
        bottom = Math.max(bottom, py + 1)
      }
    }
    if (left === Infinity) return null
    return { x: clip.x + (left + right) / 2 / scale, y: clip.y + (top + bottom) / 2 / scale }
  }, { b64: png.toString('base64'), clip: whole, color })
}

/**
 * A token as the graph resolves it, inside `.graph-view`, as `rgb()`: read
 * through a canvas, since the computed colour may be `oklch()`.
 */
function token(page: Page, expr: string): Promise<string> {
  return page.evaluate(expr => {
    const probe = document.createElement('span')
    probe.style.color = expr
    const view = document.querySelector('.graph-view')
    if (view === null) throw new Error('no graph view')
    view.appendChild(probe)
    const computed = getComputedStyle(probe).color
    probe.remove()
    const g = new OffscreenCanvas(1, 1).getContext('2d')
    if (g === null) throw new Error('no 2d context')
    g.fillStyle = computed
    g.fillRect(0, 0, 1, 1)
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
    return `rgb(${String(r)}, ${String(gr)}, ${String(b)})`
  }, expr)
}

test("a tag's ring stands on its node and its label under it, across the two canvases", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForSettled(page)
    await page.locator('.graph-control-row', { hasText: 'Show tags' }).click()
    await waitForSettled(page)
    const at = await graphNode(page, TAG)
    await page.mouse.move(at.sx, at.sy)
    await zoomTo(page, 3)
    // Off the node, so nothing is raised above the veils.
    await page.mouse.move(5, 5)
    await page.waitForTimeout(1200)

    for (const theme of ['light', 'dark']) {
      await page.evaluate(t => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(400)
      const node = await graphNode(page, TAG)
      // The ring, in its tint: the box around the node, above its label.
      const reach = node.sr + 6
      const ring = await centreOf(page, { x: node.sx - reach, y: node.sy - reach, width: 2 * reach, height: 2 * reach }, node.fill)
      expect(ring, theme).not.toBeNull()
      expect(Math.abs(present(ring).x - node.sx), `${theme}: the ring across`).toBeLessThanOrEqual(0.75)
      expect(Math.abs(present(ring).y - node.sy), `${theme}: the ring down`).toBeLessThanOrEqual(0.75)
      // The label, in the muted ink, centred under the ring.
      const { left, top, width, height } = node.label
      const label = await centreOf(page, { x: left - 4, y: top, width: width + 8, height }, await token(page, 'var(--ink-muted)'))
      expect(label, theme).not.toBeNull()
      expect(Math.abs(present(label).x - present(ring).x), `${theme}: the label under the ring`).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})
