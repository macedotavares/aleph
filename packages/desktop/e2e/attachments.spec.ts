// Attachments (A1, docs/plans/attachments.md): a pasted image's bytes land
// in the workspace folder's assets/, the row gets a chip and a bounded
// preview served over aleph-asset:, the org file carries the [[file:…]]
// link, and a relaunch still shows it.

import { expect, test } from '@playwright/test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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

test('a pasted image becomes an assets/ file, a chip, a preview, and an org link', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.outline-item-add-row').first().click()
    await page.locator('.block-editor-input:focus').waitFor()
    await page.waitForTimeout(400)

    // A paste whose clipboard holds one PNG file and no text, dispatched on
    // the focused editor the way the OS would deliver a screenshot paste.
    await page.evaluate(async b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const file = new File([bytes], 'image.png', { type: 'image/png' })
      const dt = new DataTransfer()
      dt.items.add(file)
      const el = document.activeElement as HTMLElement
      const event = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
      el.dispatchEvent(event)
    }, PNG_BASE64)

    // The chip lands in the text, named by its moment.
    const chip = page.locator('.file-chip')
    await expect(chip).toHaveCount(1)
    await expect(chip.locator('.file-chip-label')).toHaveText(/^pasted-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/)

    // The preview draws under the row, served over aleph-asset: — a loaded
    // image has a real size, so this is the protocol working end to end.
    const preview = page.locator('.attachment-preview')
    await expect(preview).toHaveCount(1)
    await expect
      .poll(() => preview.evaluate(el => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)

    // The bytes are on disk, and the org file names them after the flush.
    const assets = join(ws.dir, 'assets')
    expect(existsSync(assets)).toBe(true)
    const files = readdirSync(assets)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^pasted-.*\.png$/)
    await page.keyboard.press('Escape')
    await expect
      .poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))
      .toContain(`[[file:assets/${files[0]}][${files[0]}]]`)

    // A relaunch still draws it, from the kept index and the moved-with
    // folder alike.
    const relaunched = await ws.relaunch()
    await gotoSection(relaunched, 'Home')
    await expect(relaunched.locator('.file-chip')).toHaveCount(1)
    await expect
      .poll(() =>
        relaunched.locator('.attachment-preview').evaluate(el => (el as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})
