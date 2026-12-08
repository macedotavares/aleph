// Attachments (A1+A2, docs/plans/attachments.md): a pasted image's bytes
// land in the workspace folder's assets/ and the org file carries the
// [[file:…]] link. Every image link is a chip; its figure below opens by
// default for a sole image and toggles on the chip, animated. Files drag
// from the OS onto a row (append as chips, drop-on highlight), into the gap
// between rows (accent rule, new row there), or onto empty space (new row
// at the bottom).
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { VALUE_EDITING, gotoSection, launchWith, openFieldFromTray, workspaceText } from './workspace.js'
import { writtenTitles } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('aa000000-0000-4000-a000-000000000001')}*** Omega
${drawer('aa000000-0000-4000-a000-000000000002')}`

// A 1×1 red PNG.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function focusNewHomeRow(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
}

/** Paste one PNG file onto the focused editor. */
async function pasteFile(page: Page, name: string): Promise<void> {
  await page.evaluate(
    async ({ b64, name }) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const dt = new DataTransfer()
      dt.items.add(new File([bytes], name, { type: 'image/png' }))
      const el = document.activeElement as HTMLElement
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    },
    { b64: PNG_BASE64, name },
  )
}

/** Drag one PNG from the OS to viewport (x, y): dragover, then drop. */
async function dragFileTo(page: Page, name: string, x: number, y: number): Promise<void> {
  await page.evaluate(
    async ({ b64, name, x, y }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const dt = new DataTransfer()
      dt.items.add(new File([bytes], name, { type: 'image/png' }))
      const target = inPage(document.elementFromPoint(x, y))
      const fire = (type: string) =>
        target.dispatchEvent(
          new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }),
        )
      fire('dragover')
      // One frame with the overlay showing, so the test can assert it.
      await new Promise(r => requestAnimationFrame(() => { r(null) }))
      fire('drop')
    },
    { b64: PNG_BASE64, name, x, y },
  )
}

const loaded = (img: ReturnType<Page['locator']>) =>
  img.evaluate(el => (el as HTMLImageElement).naturalWidth)

const orgText = (dir: string) => workspaceText(dir)

test('a pasted image is a chip whose figure opens as it lands and collapses on the chip', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await pasteFile(page, 'image.png')

    // The chip stays on top — the row always collapses down to it — and
    // the figure opens as the image lands.
    const chip = page.locator('.file-chip')
    await expect(chip).toHaveCount(1)
    await expect(chip.locator('.file-chip-label')).toHaveText(/^pasted-.*\.png$/)
    const figure = page.locator('.attachment-image img')
    await expect(figure).toHaveCount(1)
    await expect.poll(() => loaded(figure)).toBeGreaterThan(0)

    // The chip toggles the figure, animated through CollapsibleBody.
    await chip.click()
    await expect(page.locator('.attachment-image')).toHaveCount(0)
    await chip.click()
    await expect(page.locator('.attachment-image img')).toHaveCount(1)

    // A right-click is the row's context menu, never a toggle.
    await chip.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item').first()).toBeVisible()
    await expect(page.locator('.attachment-image img')).toHaveCount(1)
    await page.keyboard.press('Escape')

    // Bytes on disk, the link in the file, and a relaunch opens expanded.
    const files = readdirSync(join(ws.dir, 'assets'))
    expect(files).toHaveLength(1)
    await page.keyboard.press('Escape')
    await expect.poll(() => orgText(ws.dir)).toContain(`[[file:assets/${String(files[0])}][${String(files[0])}]]`)
    const relaunched = await ws.relaunch()
    await gotoSection(relaunched, 'Notebook')
    await expect(relaunched.locator('.file-chip')).toHaveCount(1)
    await expect.poll(() => loaded(relaunched.locator('.attachment-image img'))).toBeGreaterThan(0)

    // Delete on the figure of a row that holds nothing else takes the row
    // with it; the bytes stay.
    const figure2 = relaunched.locator('.attachment-image')
    await figure2.hover()
    await figure2.locator('.attachment-image-btn[aria-label="Delete"]').click()
    await expect(relaunched.locator('.file-chip')).toHaveCount(0)
    await expect.poll(() => orgText(ws.dir)).not.toContain('pasted-')
    expect(readdirSync(join(ws.dir, 'assets'))).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

test('after a chip opens its figure, a click on the row’s text puts the caret there', async () => {
  // The Inbox, 2026-10-17: the click that opens a figure selects its chip,
  // and a selected chip hid the caret, so a click on the text seemed to do
  // nothing until the row was left.
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** see the pic [[file:assets/pic.png][pic.png]]
${drawer('at000000-0000-4000-a000-0000000000f1')}`)
  const { page } = ws
  try {
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'pic.png'), Buffer.from(PNG_BASE64, 'base64'))
    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(page, 'Notebook')
    await page.locator('.file-chip').click()
    await expect(page.locator('.attachment-previews img, .attachment-image')).not.toHaveCount(0)
    await expect(page.locator('.file-chip[data-selected]')).toHaveCount(1)
    const text = present(await page.locator('.block-editor-input', { hasText: /^see the pic/ }).boundingBox())
    await page.mouse.click(text.x + 20, text.y + 10)
    await expect(page.locator('.file-chip[data-selected]')).toHaveCount(0)
    await page.keyboard.type('X')
    await expect.poll(() => orgText(ws.dir)).toContain('*** seeX the pic [[file:assets/pic.png][pic.png]]')
  } finally {
    await ws.close()
  }
})

test('a file dropped on a row appends at the end, with the drop-on highlight', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const alpha = page.locator('.outline-item-row', { hasText: 'Alpha' }).first()
    const box = present(await alpha.boundingBox())

    // Mid-row: the row is the target and wears the drop-on box.
    const x = box.x + 40
    const y = box.y + box.height / 2
    await page.evaluate(
      ({ x, y }) => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const dt = new DataTransfer()
        dt.items.add(new File([new Uint8Array(8)], 'probe.png', { type: 'image/png' }))
        inPage(document
          .elementFromPoint(x, y))
          .dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }))
      },
      { x, y },
    )
    await expect(page.locator('.outliner-dnd-drop-on')).toHaveCount(1)

    await dragFileTo(page, 'mockup.png', x, y)
    await expect(page.locator('.outliner-dnd-drop-on')).toHaveCount(0)
    const chip = page.locator('.file-chip')
    await expect(chip).toHaveCount(1)
    // Appended at the END of the row's content.
    await expect.poll(() => orgText(ws.dir)).toContain('*** Alpha [[file:assets/mockup.png][mockup.png]]')

    // Rename, from the chip itself: the row menu offers it, and a
    // double-click edits the label in place — stem selected, extension
    // kept — renaming the file on disk and the link with it.
    await chip.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Rename file…' })).toBeVisible()
    await page.keyboard.press('Escape')
    await chip.dblclick()
    await page.keyboard.type('hero shot')
    await page.keyboard.press('Enter')
    await expect(chip.locator('.file-chip-label')).toHaveText('hero shot.png')
    await expect.poll(() => existsSync(join(ws.dir, 'assets', 'hero shot.png'))).toBe(true)
    expect(existsSync(join(ws.dir, 'assets', 'mockup.png'))).toBe(false)
    await expect.poll(() => orgText(ws.dir)).toContain('*** Alpha [[file:assets/hero shot.png][hero shot.png]]')

    // The expanded figure has the same hover affordances everywhere: expand
    // it, click the image itself to enlarge, then Delete removes the link.
    await chip.click()
    const figure = page.locator('.attachment-image')
    await expect(figure).toHaveCount(1)
    await figure.locator('img').click()
    await expect(page.locator('.attachment-lightbox img')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.attachment-lightbox')).toHaveCount(0)
    await figure.hover()
    await figure.locator('.attachment-image-btn[aria-label="Delete"]').click()
    await expect(page.locator('.file-chip')).toHaveCount(0)
    await expect.poll(() => orgText(ws.dir)).toContain('*** Alpha\n')
    // The bytes stay: only the link went.
    expect(existsSync(join(ws.dir, 'assets', 'hero shot.png'))).toBe(true)
  } finally {
    await ws.close()
  }
})

test('a file dropped in the gap between rows makes a new row there, under the accent rule', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const omega = page.locator('.outline-item-row', { hasText: 'Omega' }).first()
    const box = present(await omega.boundingBox())

    // The top band of Omega: the gap between Alpha and Omega.
    const x = box.x + 40
    const y = box.y + 2
    await page.evaluate(
      ({ x, y }) => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const dt = new DataTransfer()
        dt.items.add(new File([new Uint8Array(8)], 'probe.png', { type: 'image/png' }))
        inPage(document
          .elementFromPoint(x, y))
          .dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }))
      },
      { x, y },
    )
    await expect(page.locator('.outliner-dnd-indicator')).toHaveCount(1)

    await dragFileTo(page, 'between.png', x, y)
    await expect(page.locator('.file-chip')).toHaveCount(1)
    await expect
      .poll(() => orgText(ws.dir))
      .toMatch(/\*\*\* Alpha\n[\s\S]*?\[\[file:assets\/between\.png\]\[between\.png\]\][\s\S]*?\*\*\* Omega/)
  } finally {
    await ws.close()
  }
})

test('a file dropped on empty space lands as a new row at the bottom', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const addRow = page.locator('.outline-item-add-row').first()
    const box = present(await addRow.boundingBox())
    await dragFileTo(page, 'bottom.png', box.x + 40, box.y + box.height / 2)
    await expect(page.locator('.file-chip')).toHaveCount(1)
    // After Omega: the outline's last row.
    await expect
      .poll(() => orgText(ws.dir))
      .toMatch(/\*\*\* Omega\n[\s\S]*?\[\[file:assets\/bottom\.png\]\[bottom\.png\]\]/)
  } finally {
    await ws.close()
  }
})

test('a placement remembers its figure, open or closed, when you come back to the outline', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await pasteFile(page, 'image.png')
    const chip = page.locator('.file-chip')
    const figure = page.locator('.attachment-image')
    await expect(chip).toHaveCount(1)
    // Open as it landed, then away and back: still open.
    await expect(figure).toHaveCount(1)
    await gotoSection(page, 'Calendar')
    await gotoSection(page, 'Notebook')
    await expect(chip).toHaveCount(1)
    await expect(figure).toHaveCount(1)
    // Closed, then away and back: still closed.
    await chip.click()
    await expect(figure).toHaveCount(0)
    await gotoSection(page, 'Calendar')
    await gotoSection(page, 'Notebook')
    await expect(chip).toHaveCount(1)
    await expect(figure).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the figure resizes by its thumb and keeps the width across a relaunch, and with the app’s data gone', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await pasteFile(page, 'image.png')
    const figure = page.locator('.attachment-image')
    await expect(figure).toHaveCount(1)
    await expect.poll(() => loaded(figure.locator('img'))).toBeGreaterThan(0)

    // Drag the right-edge thumb 140px out; the width persists per block
    // and path, in the index beside graph positions, with a copy in the
    // folder's `.aleph/` (V2).
    await figure.hover()
    const thumb = figure.locator('.attachment-image-thumb')
    const box = present(await thumb.boundingBox())
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 140, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()
    await expect(figure).toHaveAttribute('data-sized', 'true')
    const width = await figure.evaluate(el => el.getBoundingClientRect().width)
    expect(width).toBeGreaterThan(140)
    // The release is the drag's end, never a click: no lightbox.
    await page.waitForTimeout(300)
    await expect(page.locator('.attachment-lightbox')).toHaveCount(0)

    await page.keyboard.press('Escape')
    const relaunched = await ws.relaunch()
    await gotoSection(relaunched, 'Notebook')
    const kept = relaunched.locator('.attachment-image')
    await expect(kept).toHaveAttribute('data-sized', 'true')
    await expect
      .poll(() => kept.evaluate(el => Math.round(el.getBoundingClientRect().width)))
      .toBe(Math.round(width))

    // A click on the image opens the frosted lightbox; Esc closes it.
    await kept.locator('img').click()
    await expect(relaunched.locator('.attachment-lightbox img')).toHaveCount(1)
    await relaunched.keyboard.press('Escape')
    await expect(relaunched.locator('.attachment-lightbox')).toHaveCount(0)

    // With the app's data gone, as on a new Mac or after a move, the
    // folder's copy brings the width back. Open or closed is view state,
    // kept per placement on this Mac, so the figure starts closed there.
    const reopened = await ws.reopen()
    await gotoSection(reopened, 'Notebook')
    await reopened.locator('.file-chip').click()
    const again = reopened.locator('.attachment-image')
    await expect(again).toHaveAttribute('data-sized', 'true')
    await expect
      .poll(() => again.evaluate(el => Math.round(el.getBoundingClientRect().width)))
      .toBe(Math.round(width))
  } finally {
    await ws.close()
  }
})

test('a value cell takes the same image actions: paste, drop, figure, delete', async () => {
  const ws = await launchWith(VALUE_EDITING)
  try {
    const { page } = ws
    // Open Draft's properties pane and land in a fresh `status` cell.
    await gotoSection(page, 'Library')
    await page.waitForTimeout(500)
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .click()
    await page.waitForTimeout(600)
    const statusRow = page
      .locator('.property-table-row')
      .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^status$/ }) })
      .first()
    await openFieldFromTray(page, 'Status')
    await statusRow.locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(500)

    // Paste an image into the cell: the chip lands, its figure open as it
    // lands; the chip closes and opens it.
    await pasteFile(page, 'image.png')
    const cell = statusRow.locator('.property-field-values .outline-item-row').first()
    const chip = cell.locator('.file-chip')
    await expect(chip).toHaveCount(1)
    const figure = statusRow.locator('.attachment-image')
    await expect(figure).toHaveCount(1)
    await expect.poll(() => loaded(figure.locator('img'))).toBeGreaterThan(0)
    await chip.click()
    await expect(statusRow.locator('.attachment-image')).toHaveCount(0)
    await chip.click()
    await expect(statusRow.locator('.attachment-image')).toHaveCount(1)

    // An image value stays a literal (decided 2026-10-02): its heading in the
    // holder's Properties outline carries the file link itself
    // (docs/plans/fields-as-rows.md), and no hidden Library block appears.
    await page.keyboard.press('Escape')
    await expect
      .poll(() => writtenTitles(orgText(ws.dir), 'status').join('\n'))
      .toMatch(/^\[\[file:assets\/pasted-[^\]]+\]\[pasted-[^\]]+\]\]$/mu)

    // A drop on the cell appends beside it, the whole row the target. The
    // pasted figure stays open, as set above, and the dropped one opens as
    // it lands.
    const box = present(await cell.boundingBox())
    await dragFileTo(page, 'extra.png', box.x + Math.min(60, box.width / 2), box.y + box.height / 2)
    const chips = cell.locator('.file-chip')
    await expect(chips).toHaveCount(2)
    await expect.poll(() => orgText(ws.dir)).toContain('[[file:assets/extra.png][extra.png]]')
    await expect(statusRow.locator('.attachment-image')).toHaveCount(2)

    // Delete the pasted image from its figure: its link goes, the dropped
    // one stays.
    const first = statusRow.locator('.attachment-image').first()
    await first.hover()
    await first.locator('.attachment-image-btn[aria-label="Delete"]').click()
    await expect(cell.locator('.file-chip')).toHaveCount(1)
    await expect.poll(() => orgText(ws.dir)).not.toContain('[[file:assets/pasted-')
    await expect.poll(() => orgText(ws.dir)).toContain('[[file:assets/extra.png]')

    // The reload is what D is for: the literal drawer line loads back into
    // a cell with its chip, now the sole image, figure open by default.
    const relaunched = await ws.reopen()
    await gotoSection(relaunched, 'Library')
    await relaunched
      .locator('.outline-item-row')
      .filter({ has: relaunched.locator('.block-editor-input', { hasText: /^Draft$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .click()
    await relaunched.waitForTimeout(600)
    const statusAfter = relaunched
      .locator('.property-table-row')
      .filter({ has: relaunched.locator('.property-table-key .clone-pill', { hasText: /^status$/ }) })
      .first()
    await expect(statusAfter.locator('.file-chip-label')).toHaveText('extra.png')
    // The index was rebuilt from the file (`reopen`), so the value has a
    // new id and its figure's state is gone with the rows' collapse: the
    // chip opens it again.
    await statusAfter.locator('.file-chip').click()
    await expect
      .poll(() => loaded(statusAfter.locator('.attachment-image img')))
      .toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

test('an empty field takes files too: + then Backspace, the menu, and a drop on the + row', async () => {
  const ws = await launchWith(VALUE_EDITING)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await page.waitForTimeout(500)
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .click()
    await page.waitForTimeout(600)
    const statusRow = page
      .locator('.property-table-row')
      .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^status$/ }) })
      .first()

    // The reported flow: + makes a fresh cell, Backspace removes it and the
    // field's + row takes the caret back. Its right-click offers Attach.
    await openFieldFromTray(page, 'Status')
    await statusRow.locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(400)
    await page.keyboard.press('Backspace')
    const addRow = statusRow.locator('.outline-item-add-row')
    await expect(addRow).toHaveCount(1)
    await addRow.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Attach file…' })).toBeVisible()
    await page.keyboard.press('Escape')

    // A file dropped on the + row becomes the field's value: a chip, and
    // its figure, open as it lands.
    const box = present(await addRow.boundingBox())
    await dragFileTo(page, 'foto.png', box.x + 40, box.y + box.height / 2)
    const chip = statusRow.locator('.file-chip')
    await expect(chip.locator('.file-chip-label')).toHaveText('foto.png')
    await expect
      .poll(() => loaded(statusRow.locator('.attachment-image img')))
      .toBeGreaterThan(0)
    await expect.poll(() => writtenTitles(orgText(ws.dir), 'status')).toContain('[[file:assets/foto.png][foto.png]]')

    // The outline's own + row carries the same menu.
    await gotoSection(page, 'Notebook')
    const homeAdd = page.locator('.outline-item-add-row').first()
    await homeAdd.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Attach file…' })).toBeVisible()
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('Attach file… on an empty row keeps the row while the picker has the window, and the file lands in it', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    const file = join(ws.dir, 'cover.txt')
    writeFileSync(file, 'a cover')
    // The picker answers when the test says, as a person picks.
    await ws.app.evaluate(({ dialog }) => {
      const g = globalThis as { picking?: boolean; answer?: (files: string[]) => void }
      dialog.showOpenDialog = (async () => {
        g.picking = true
        const files = await new Promise<string[]>(r => { g.answer = r })
        g.picking = false
        return { canceled: files.length === 0, filePaths: files }
      }) as typeof dialog.showOpenDialog
    })
    const picking = () => ws.app.evaluate(() => (globalThis as { picking?: boolean }).picking === true)
    const answer = (files: string[]) =>
      ws.app.evaluate((_e, f) => (globalThis as { answer?: (files: string[]) => void }).answer?.(f), files)
    // The picker's panel takes the window's focus: the page hears what
    // Chromium sends as the window resigns key, then gets it back. A
    // second's wait between, as a person picks; the empty row the + made
    // went to the trash in it (the critical item, 2026-10-21).
    const pickWithTheWindowAway = async (files: string[]) => {
      await page.locator('.block-editor-input:focus').click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Attach file…' }).click()
      await expect.poll(picking).toBe(true)
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        el.dispatchEvent(new FocusEvent('blur'))
        el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
        window.dispatchEvent(new FocusEvent('blur'))
      })
      await page.waitForTimeout(1000)
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        window.dispatchEvent(new FocusEvent('focus'))
        el.dispatchEvent(new FocusEvent('focus'))
        el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      await answer(files)
    }
    await focusNewHomeRow(page)
    const rows = page.locator('.outline-item-row[data-row-key]')
    await expect(rows).toHaveCount(3)

    // Cancelled: the empty row stays, with the caret, and lets go.
    await pickWithTheWindowAway([])
    await page.waitForTimeout(400)
    await expect(rows).toHaveCount(3)
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')

    // Picked: the file lands in the row.
    await pickWithTheWindowAway([file])
    await expect(page.locator('.block-editor-input:focus .file-chip-label')).toHaveText('cover.txt')
    await expect.poll(() => orgText(ws.dir)).toContain('*** [[file:assets/cover.txt][cover.txt]]')
  } finally {
    await ws.close()
  }
})

test('Settings › Storage counts the attachments, and Clean up trashes the unused', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    // Amid text, so the figure's Delete removes the LINK alone — a sole
    // row would go to the trash, whose blocks still name their files (a
    // restore must bring a working image back), and the file would count
    // as used.
    await page.keyboard.type('keep ', { delay: 20 })
    await pasteFile(page, 'image.png')
    const chip = page.locator('.file-chip')
    await chip.waitFor()
    await chip.click()
    const figure = page.locator('.attachment-image')
    await expect.poll(() => loaded(figure.locator('img'))).toBeGreaterThan(0)
    await figure.hover()
    await figure.locator('.attachment-image-btn[aria-label="Delete"]').click()
    await expect(page.locator('.file-chip')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => orgText(ws.dir)).not.toContain('[[file:')
    expect(readdirSync(join(ws.dir, 'assets'))).toHaveLength(1)

    // Settings › Storage shows one unused file; Clean up moves it to the
    // OS trash after the confirm.
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane').waitFor()
    await page.locator('.settings-pane-nav button', { hasText: 'Storage' }).click()
    const unused = page.locator('.settings-item', { hasText: 'Unused' }).locator('.settings-item-description')
    await expect(unused).toHaveText('1 file (70 B) isn’t linked from any node.')
    await page.locator('.settings-item .btn', { hasText: 'Clean up…' }).click()
    const dialog = page.locator('.confirm-dialog')
    await expect(dialog.locator('.confirm-title')).toHaveText('Move 1 unused file to Finder’s Trash?')
    await expect(dialog.locator('.confirm-body')).toHaveText('No node links to this file (70 B). Undo can’t bring it back. It waits in Finder’s Trash until you empty it.')
    await page.locator('.confirm-dialog .btn--danger, .confirm-dialog .btn--primary').first().click()
    await expect(unused).toHaveText('Aleph moved 1 file to Finder’s Trash.')
    await expect.poll(() => readdirSync(join(ws.dir, 'assets')).length).toBe(0)
  } finally {
    await ws.close()
  }
})

// A file the OS refuses to move stopped the cleanup there, the files after
// it untried, and the row kept the number it showed, with no word of why
// (the Inbox, 2026-11-16: 26 unused before and after Clean up; 18 had
// gone). Every file is tried, the folder is counted again, and the row says
// what went, and in Aleph's words which the system kept it from moving, with
// Show in Finder for those (the answer the same day). A plain local folder:
// the cleanup knows nothing of where the folder syncs.
test('Clean up moves every file it can, counts again, and offers Finder for a file the system kept', async () => {
  const ws = await launchWith(ORG)
  const assets = join(ws.dir, 'assets')
  try {
    const { page } = ws
    mkdirSync(assets, { recursive: true })
    for (const name of ['a.txt', 'b.txt', 'c.txt', 'd.txt']) writeFileSync(join(assets, name), name)
    // Locked, so the OS refuses to move it.
    execFileSync('chflags', ['uchg', join(assets, 'c.txt')])
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane').waitFor()
    await page.locator('.settings-pane-nav button', { hasText: 'Storage' }).click()
    const unused = page.locator('.settings-item', { hasText: 'Unused' }).locator('.settings-item-description')
    await expect(unused).toContainText('4 files')
    await page.locator('.settings-item .btn', { hasText: 'Clean up…' }).click()
    await page.locator('.confirm-dialog .btn--danger, .confirm-dialog .btn--primary').first().click()
    await expect(unused).toHaveText('1 file (5 B) isn’t linked from any node. macOS didn’t let Aleph move it. You can move it in Finder. Aleph moved the other 3 files to Finder’s Trash.')
    expect(readdirSync(assets)).toEqual(['c.txt'])
    // The file manager can move it: Show in Finder, and no Clean up, which
    // would be refused again.
    const row = page.locator('.settings-item', { hasText: 'Unused' })
    await expect(row.locator('.btn', { hasText: 'Show in Finder' })).toBeVisible()
    await expect(row.locator('.btn', { hasText: 'Clean up…' })).toHaveCount(0)
  } finally {
    try { execFileSync('chflags', ['nouchg', join(assets, 'c.txt')]) } catch { /* moved after all */ }
    await ws.close()
  }
})

test('copying a chip keeps the link, and pasting it lands live', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('mock ', { delay: 20 })
    await pasteFile(page, 'shot.png')
    await page.locator('.file-chip').waitFor()

    // Select the row's text and copy: the clipboard holds the org syntax.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.press('ControlOrMeta+Shift+ArrowRight')
    await page.keyboard.press('ControlOrMeta+c')
    const clip = await page.evaluate(() => navigator.clipboard.readText())
    expect(clip).toBe('mock [[file:assets/shot.png][shot.png]]')

    // Paste into a fresh row: the chip comes back live, and the file holds
    // both rows' links.
    await page.keyboard.press('Escape')
    await focusNewHomeRow(page)
    await page.keyboard.press('ControlOrMeta+v')
    await expect(page.locator('.file-chip')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect
      .poll(() => (orgText(ws.dir).match(/\[\[file:assets\/shot\.png\]\[shot\.png\]\]/g) ?? []).length)
      .toBe(2)
  } finally {
    await ws.close()
  }
})

test('a selected chip copies its link, cuts out of the row, and pastes back live', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('mock ', { delay: 20 })
    await pasteFile(page, 'shot.png')
    const chip = page.locator('.file-chip')
    await chip.waitFor()

    // The caret sits after the chip: ArrowLeft selects it whole. Copy takes
    // its link as Org writes it (the Inbox, 2026-11-13: nothing was copied).
    await page.keyboard.press('ArrowLeft')
    await expect(chip).toHaveAttribute('data-selected', 'true')
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await page.keyboard.press('ControlOrMeta+c')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('[[file:assets/shot.png][shot.png]]')
    await expect(chip).toHaveCount(1)

    // Cut takes it out of the row, as Backspace on it does, and keeps the link.
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await page.keyboard.press('ControlOrMeta+x')
    await expect(chip).toHaveCount(0)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('[[file:assets/shot.png][shot.png]]')
    await expect.poll(() => orgText(ws.dir)).not.toContain('[[file:assets/shot.png]')

    // Pasted into a fresh row, it comes back live.
    await page.keyboard.press('Escape')
    await focusNewHomeRow(page)
    await page.keyboard.press('ControlOrMeta+v')
    await expect(chip).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect.poll(() => orgText(ws.dir)).toContain('[[file:assets/shot.png][shot.png]]')
  } finally {
    await ws.close()
  }
})

test('a chip selects like a pill: arrows, two-step delete, and the expanding click', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('pic ', { delay: 20 })
    await pasteFile(page, 'image.png')
    const chip = page.locator('.file-chip')
    await chip.waitFor()

    // The caret sits after the chip (the paste left it there): ArrowLeft
    // selects the chip whole; the next ArrowLeft steps past it.
    await page.keyboard.press('ArrowLeft')
    await expect(chip).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowLeft')
    await expect(chip).not.toHaveAttribute('data-selected', 'true')
    // From its left, ArrowRight selects again; Escape steps out.
    await page.keyboard.press('ArrowRight')
    await expect(chip).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('Escape')
    await expect(chip).not.toHaveAttribute('data-selected', 'true')

    // The expanding click dresses the chip for as long as the figure is
    // open; the collapsing click takes both the figure and the dressing.
    await chip.click()
    await expect(chip).toHaveAttribute('data-open', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(1)
    await chip.click()
    await expect(chip).not.toHaveAttribute('data-open', 'true')
    await expect(chip).not.toHaveAttribute('data-selected', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(0)

    // Two-step delete: Backspace selects from the right, Backspace removes.
    await page.keyboard.press('Backspace')
    await expect(chip).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('Backspace')
    await expect(page.locator('.file-chip')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => orgText(ws.dir)).not.toContain('[[file:')
    await expect.poll(() => orgText(ws.dir)).toContain('pic')
  } finally {
    await ws.close()
  }
})

test('Enter on a selected chip is the click, and a split between chips never duplicates', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('test node ', { delay: 15 })
    await pasteFile(page, 'eu.jpeg')
    await page.locator('.file-chip').waitFor()
    await pasteFile(page, 'Workshop.jpeg')
    const chips = page.locator('.file-chip')
    await expect(chips).toHaveCount(2)
    const eu = chips.nth(0)
    const workshop = chips.nth(1)

    // Glued with no character between, the two chips still show a gap.
    const gap = await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const [a, b] = [...document.querySelectorAll('.file-chip')].map(c => c.getBoundingClientRect())
      return inPage(b).left - inPage(a).right
    })
    expect(gap).toBeGreaterThanOrEqual(1.5)

    // The user's repro (the Inbox, 2026-10-04): select a chip, press
    // Enter. It split the row at the parked caret — Workshop moved to a
    // new row, and the next Enter duplicated it, one thumbnail with an
    // empty label and one with the full name. Enter is the click now: the
    // figure opens, and the row never splits.
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    // The filled chip is the selection: no caret, native or drawn.
    const caret = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const drawn = el.parentElement?.querySelector(':scope > .drawn-caret')
      return { native: getComputedStyle(el).caretColor, drawn: drawn ? getComputedStyle(drawn).display : 'none' }
    })
    expect(caret).toEqual({ native: 'rgba(0, 0, 0, 0)', drawn: 'none' })
    // Both landed open. Enter is the click: it folds Workshop, which
    // folded is deselected (the user's clarification), and selected again
    // Enter opens it; the row never splits.
    await expect(page.locator('.attachment-image')).toHaveCount(2)
    await page.keyboard.press('Enter')
    await expect(workshop).not.toHaveAttribute('data-open', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(1)
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('Enter')
    await expect(workshop).toHaveAttribute('data-open', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(2)
    await expect(chips).toHaveCount(2)

    // Open and selected are two looks (design-system D40, revised
    // 2026-10-18): open is the accent's fill, selected a 2px ring a hairline
    // off the chip, open or not; stepping off leaves the open chip filled,
    // its ring gone.
    const look = () => workshop.evaluate(el => {
      const s = getComputedStyle(el)
      return { fill: s.backgroundColor, ring: s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth), gap: parseFloat(s.outlineOffset) }
    })
    const selected = await look()
    expect(selected.ring).toBe(2)
    expect(selected.gap).toBe(1)
    await page.keyboard.press('ArrowRight')
    await expect(workshop).not.toHaveAttribute('data-selected', 'true')
    await expect(workshop).toHaveAttribute('data-open', 'true')
    const open = await look()
    expect(open.fill).toBe(selected.fill)
    expect(open.ring).toBe(0)
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    expect(await look()).toEqual(selected)

    // Enter again folds the figure (eu's stays, as it landed); collapsed
    // means deselected, the click's own rule.
    await page.keyboard.press('Enter')
    await expect(page.locator('.attachment-image')).toHaveCount(1)
    await expect(workshop).not.toHaveAttribute('data-selected', 'true')
    await expect.poll(() => orgText(ws.dir)).toContain(
      'test node [[file:assets/eu.jpeg][eu.jpeg]][[file:assets/Workshop.jpeg][Workshop.jpeg]]',
    )

    // Any chip, from either side: eu, selected from its left.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    for (const key of Array.from('test node ', () => 'ArrowRight')) await page.keyboard.press(key)
    await page.keyboard.press('ArrowRight')
    await expect(eu).toHaveAttribute('data-selected', 'true')
    // Open as it landed: Enter folds it, and the row holds no figure.
    await page.keyboard.press('Enter')
    await expect(eu).not.toHaveAttribute('data-open', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(0)
    await expect(chips).toHaveCount(2)
    await page.keyboard.press('ControlOrMeta+ArrowRight')

    // With the caret BETWEEN the chips, Enter splits: one whole link in
    // each half, labels intact, nothing duplicated.
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).not.toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('Enter')
    await expect.poll(() => orgText(ws.dir)).toContain('test node [[file:assets/eu.jpeg][eu.jpeg]]\n')
    await expect.poll(() => orgText(ws.dir)).toContain('[[file:assets/Workshop.jpeg][Workshop.jpeg]]\n')
    const text = orgText(ws.dir)
    expect(text.match(/\[\[file:assets\/eu\.jpeg\]\[eu\.jpeg\]\]/g)).toHaveLength(1)
    expect(text.match(/\[\[file:assets\/Workshop\.jpeg\]\[Workshop\.jpeg\]\]/g)).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

test('two chips traverse left to right and back, and both dress while open', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await focusNewHomeRow(page)
    await page.keyboard.type('this is me ', { delay: 15 })
    await pasteFile(page, 'eu.jpeg')
    await page.locator('.file-chip').waitFor()
    await page.keyboard.type(' ', { delay: 15 })
    await pasteFile(page, 'Workshop.jpeg')
    const chips = page.locator('.file-chip')
    await expect(chips).toHaveCount(2)
    const eu = chips.nth(0)
    const workshop = chips.nth(1)

    // Xavier's repro, left to right: through the text, onto eu, past it,
    // over the space, onto Workshop, past it — never stuck after eu.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(eu).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowRight')
    await expect(eu).not.toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowRight')
    await expect(workshop).not.toHaveAttribute('data-selected', 'true')

    // And back, right to left.
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(eu).toHaveAttribute('data-selected', 'true')

    // Both figures opened as they landed, both chips dressed at once. A
    // click on Workshop folds its figure and, folded, deselects it, the
    // caret parked after it; ArrowLeft selects it again for the steps
    // below.
    await expect(page.locator('.attachment-image')).toHaveCount(2)
    await expect(eu).toHaveAttribute('data-open', 'true')
    await expect(workshop).toHaveAttribute('data-open', 'true')
    await workshop.click()
    await expect(workshop).not.toHaveAttribute('data-open', 'true')
    await expect(page.locator('.attachment-image')).toHaveCount(1)
    await page.keyboard.press('ArrowLeft')
    await expect(workshop).toHaveAttribute('data-selected', 'true')

    // Deleting the space between the chips glues them on ONE line: the
    // backspace that merges around a non-editable island leaves a <br>
    // behind in Chromium, which forced the second chip onto a new line
    // with room to spare (the user, 2026-10-04). The editor strips it.
    // (The click left Workshop traversal-selected, caret parked after it:
    // ArrowLeft steps out to its left, Backspace takes the space.)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Backspace')
    await expect(page.locator('.block-editor-input br')).toHaveCount(0)
    const ys = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('.file-chip')]
      return chips.map(c => Math.round(c.getBoundingClientRect().y))
    })
    expect(new Set(ys).size).toBe(1)
    await page.keyboard.press('Escape')
    await expect
      .poll(() => orgText(ws.dir))
      .toContain('[[file:assets/eu.jpeg][eu.jpeg]][[file:assets/Workshop.jpeg][Workshop.jpeg]]')
  } finally {
    await ws.close()
  }
})

test("a chip sits on its row's baseline, and a pill holding one wraps it evenly", async () => {
  // A plain row, a chip with a thumbnail and one without amid text, and a
  // clone of a node whose text holds a chip (design-system D54, D55).
  const node = 'aa000000-0000-4000-a000-000000000003'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('aa000000-0000-4000-a000-000000000001')}*** Went to the [[file:assets/beach.png][beach.png]] today
${drawer('aa000000-0000-4000-a000-000000000002')}*** eu e mais [[file:assets/beach.png][beach.png]]
${drawer(node)}*** a [[file:assets/notes.pdf][notes.pdf]] here
${drawer('aa000000-0000-4000-a000-000000000004')}*** Meeting
${drawer('aa000000-0000-4000-a000-000000000005')}**** [[ref:${node}][eu e mais]]
`)
  try {
    const { page } = ws
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'beach.png'), Buffer.from(PNG_BASE64, 'base64'))
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.file-chip-thumb').first()).toBeVisible()

    // Every row is as tall as a plain one, and its text, a chip's label
    // included, starts the same distance from the row's top.
    const rows = await page.evaluate(() => {
      const glyphTop = (el: Element) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let n: Node | null
        while ((n = walk.nextNode())) {
          if (!(n.textContent ?? '').trim()) continue
          const range = document.createRange()
          range.selectNodeContents(n)
          return range.getBoundingClientRect().top
        }
        return NaN
      }
      return [...document.querySelectorAll('.outline-item-row')].flatMap(row => {
        const cell = row.querySelector('.block-editor-input, .pill-widget')
        if (!cell || !(row as HTMLElement).offsetParent) return []
        const top = row.getBoundingClientRect().top
        const label = cell.querySelector('.file-chip-label')
        return [{
          text: cell.textContent,
          height: row.getBoundingClientRect().height,
          text0: glyphTop(cell) - top,
          label: label ? glyphTop(label) - top : null,
        }]
      })
    })
    const plain = present(rows.find(r => r.text === 'Alpha'))
    expect(rows.filter(r => r.label !== null).length).toBe(3)
    for (const r of rows) {
      expect(r.height, r.text ?? '').toBe(plain.height)
      expect(r.text0, r.text ?? '').toBe(plain.text0)
      if (r.label !== null) expect(r.label, r.text ?? '').toBe(plain.text0)
    }

    // Selected, the clone's pill has the same room above the chip as below.
    const widget = page.locator('.pill-widget', { hasText: 'eu e mais' }).first()
    const box = present(await widget.boundingBox())
    await widget.click({ position: { x: box.width - 4, y: box.height / 2 } })
    await page.keyboard.press('ArrowLeft')
    await expect(widget).toHaveAttribute('data-slot', 'selected')
    const room = await widget.evaluate(el => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const pill = inPage(el.querySelector('.clone-pill')).getBoundingClientRect()
      const chip = inPage(el.querySelector('.file-chip')).getBoundingClientRect()
      return { above: chip.top - pill.top, below: pill.bottom - chip.bottom }
    })
    expect(room.above).toBeGreaterThan(0)
    expect(room.below).toBe(room.above)
  } finally {
    await ws.close()
  }
})

test('a text selection lays its band over the chips and links it covers, and Cmd+A selects a pill', async () => {
  const node = 'aa000000-0000-4000-a000-000000000002'
  const row = 'aa000000-0000-4000-a000-000000000003'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('aa000000-0000-4000-a000-000000000001')}*** Omega
${drawer(node)}*** Went to the [[file:assets/beach.png][beach.png]] with [[id:${node}][Omega]] today
${drawer(row)}*** Meeting
${drawer('aa000000-0000-4000-a000-000000000004')}**** [[ref:${node}][Omega]]
`)
  try {
    const { page } = ws
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'beach.png'), Buffer.from(PNG_BASE64, 'base64'))
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.block-editor-input[data-block-id="${row}"]`)
    const chip = editor.locator('.file-chip')
    const link = editor.locator('.inline-link')
    await editor.click({ position: { x: 4, y: 8 } })
    await page.keyboard.press('ControlOrMeta+a')
    await expect(chip).toHaveAttribute('data-in-selection', '')
    await expect(link).toHaveAttribute('data-in-selection', '')

    // The chip takes the band over its fill; the link's band is the line's,
    // the chip's box, as the text's beside it is.
    const look = await editor.evaluate(el => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const chip = inPage(el.querySelector('.file-chip'))
      const link = inPage(el.querySelector('.inline-link'))
      const band = getComputedStyle(link, '::before')
      const c = chip.getBoundingClientRect()
      return {
        chipBand: getComputedStyle(chip).backgroundImage,
        top: link.getBoundingClientRect().top + parseFloat(band.top) - c.top,
        height: parseFloat(band.height) - c.height,
      }
    })
    expect(look.chipBand).toContain('gradient')
    expect(look.top).toBe(0)
    expect(look.height).toBe(0)

    // A caret covers nothing.
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('[data-in-selection]')).toHaveCount(0)

    // A node pill has no text to select: Cmd+A selects the pill, and its row
    // draws its box (D133, e2e/pill-row-box.spec.ts reads its pixels).
    const widget = page.locator(`.pill-widget[data-block-id="${node}"]`).first()
    const box = present(await widget.boundingBox())
    await widget.click({ position: { x: box.width - 4, y: box.height / 2 } })
    await expect(widget).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.press('ControlOrMeta+a')
    await expect(widget).toHaveAttribute('data-slot', 'selected')
    const ring = await widget.locator('xpath=ancestor::*[contains(@class, "block-title-cell")][1]').evaluate((el) => getComputedStyle(el, '::before').borderTopWidth)
    expect(ring).toBe('1px')
  } finally {
    await ws.close()
  }
})
