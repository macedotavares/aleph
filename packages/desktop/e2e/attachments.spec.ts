// Attachments (A1+A2, docs/plans/attachments.md): a pasted image's bytes
// land in the workspace folder's assets/ and the org file carries the
// [[file:…]] link. A sole image link draws the image as the row, resizable,
// with the lightbox behind its hover menu; an image chip amid text expands
// a preview on click; a file dropped from the OS lands the same way as a
// paste.

import { expect, test } from '@playwright/test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
`

// A 1×1 red PNG.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function focusNewHomeRow(page: Page): Promise<void> {
  await gotoSection(page, 'Home')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
}

/** Dispatch `kind` ('paste' or 'drop') on the focused editor with one PNG file. */
async function sendFile(page: Page, kind: 'paste' | 'drop', name: string): Promise<void> {
  await page.evaluate(
    async ({ b64, kind, name }) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const file = new File([bytes], name, { type: 'image/png' })
      const dt = new DataTransfer()
      dt.items.add(file)
      const el = document.activeElement as HTMLElement
      const event =
        kind === 'paste'
          ? new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
          : new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })
      el.dispatchEvent(event)
    },
    { b64: PNG_BASE64, kind, name },
  )
}

const loaded = (img: ReturnType<Page['locator']>) =>
  img.evaluate(el => (el as HTMLImageElement).naturalWidth)

test('a pasted image becomes the row: assets/ file, org link, image render, relaunch', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await sendFile(page, 'paste', 'image.png')

    // A sole image link draws the image as the row — no chip.
    const image = page.locator('.attachment-image img')
    await expect(image).toHaveCount(1)
    await expect.poll(() => loaded(image)).toBeGreaterThan(0)
    await expect(page.locator('.file-chip')).toHaveCount(0)

    // The bytes are on disk, named by the moment, and the org file names them.
    const assets = join(ws.dir, 'assets')
    expect(existsSync(assets)).toBe(true)
    const files = readdirSync(assets)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^pasted-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/)
    await page.keyboard.press('Escape')
    await expect
      .poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))
      .toContain(`[[file:assets/${files[0]}][${files[0]}]]`)

    // A relaunch still draws it, from the kept index.
    const relaunched = await ws.relaunch()
    await gotoSection(relaunched, 'Home')
    const again = relaunched.locator('.attachment-image img')
    await expect(again).toHaveCount(1)
    await expect.poll(() => loaded(again)).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

test('a file dropped onto a row keeps its name and lands as a chip amid the text', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('the mock ', { delay: 20 })
    await sendFile(page, 'drop', 'mockup.png')

    // Amid text: a chip with the dropped file's own name, and no preview
    // until its chip is clicked.
    const chip = page.locator('.file-chip')
    await expect(chip).toHaveCount(1)
    await expect(chip.locator('.file-chip-label')).toHaveText('mockup.png')
    await expect(page.locator('.attachment-preview')).toHaveCount(0)

    // Click the chip: the preview expands; click again: it folds.
    await chip.click()
    const preview = page.locator('.attachment-preview')
    await expect(preview).toHaveCount(1)
    await expect.poll(() => loaded(preview)).toBeGreaterThan(0)
    await chip.click()
    await expect(page.locator('.attachment-preview')).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect
      .poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))
      .toContain('the mock [[file:assets/mockup.png][mockup.png]]')
  } finally {
    await ws.close()
  }
})

test('the image row resizes by its thumb, keeps the width across a relaunch, and opens the lightbox', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await sendFile(page, 'paste', 'image.png')
    const figure = page.locator('.attachment-image')
    await expect(figure).toHaveCount(1)
    await expect.poll(() => loaded(figure.locator('img'))).toBeGreaterThan(0)

    // Drag the right-edge thumb 120px out; the width persists.
    await figure.hover()
    const thumb = figure.locator('.attachment-image-thumb')
    const box = (await thumb.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()
    await expect(figure).toHaveAttribute('data-sized', 'true')
    const width = await figure.evaluate(el => el.getBoundingClientRect().width)
    expect(width).toBeGreaterThan(120)

    const relaunched = await ws.relaunch()
    await gotoSection(relaunched, 'Home')
    const kept = relaunched.locator('.attachment-image')
    await expect(kept).toHaveAttribute('data-sized', 'true')
    await expect
      .poll(() => kept.evaluate(el => Math.round(el.getBoundingClientRect().width)))
      .toBe(Math.round(width))

    // Show full screen opens the frosted lightbox; Esc closes it.
    await kept.hover()
    await kept.locator('.attachment-image-btn[aria-label="Show full screen"]').click()
    await expect(relaunched.locator('.attachment-lightbox img')).toHaveCount(1)
    await relaunched.keyboard.press('Escape')
    await expect(relaunched.locator('.attachment-lightbox')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
