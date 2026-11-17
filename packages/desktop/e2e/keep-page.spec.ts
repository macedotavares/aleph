// Keep page (docs/plans/keep-page.md): under a page's card, Keep page… offers
// the article and a local copy (the archive left out: no web from a test);
// the size shows before Keep; each part's line ticks as it lands; the kept
// page is in the Library with its rows and its fields' values, what the
// page's own script drew among them; its copy holds the page's image inside
// it and what its script drew, none of its scripts; one undo takes it all
// back.

import { createServer, type Server } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const ARTICLE = `<!doctype html><html><head><title>On keeping pages</title><meta property="og:title" content="On keeping pages">
</head><body><nav>Menu · Home · About</nav>
<article><h1>On keeping pages</h1><p>Links rot: a page you read today may be gone next year, and the notes that point at it point at nothing.</p>
<h2>Why keep them</h2><p>Because what you wrote about it needs it to make sense, and a copy of your own outlives the site.</p>
<p>An article kept as rows can be searched, linked and quoted like anything else you wrote.</p>
<img src="/pixel.png" alt="a pixel"><h2>How</h2><p>Keep the article, keep a copy, and send the address to an archive.</p></article>
<footer>© a site</footer>
<script>document.querySelector('article').insertAdjacentHTML('beforeend', '<p>Drawn by its own script.</p>')
document.body.insertAdjacentHTML('beforeend', '<div id="onetrust-banner-sdk"><p>We use cookies on this site.</p></div><div style="position:fixed;inset:0;background:#0009"><p>Subscribe to our newsletter.</p></div>')
document.body.style.overflow = 'hidden'</script></body></html>`

let server: Server
let base = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    // The Wayback Machine's stand-in: the saved address in Content-Location.
    if (req.url?.startsWith('/save/') === true) {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Location': `/web/2026/${req.url.slice('/save/'.length)}` })
      return res.end('saved')
    }
    if (req.url === '/pixel.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PIXEL.length })
      return res.end(PIXEL)
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(ARTICLE)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

test.afterAll(() => server.close())

/** Settings › Previews' switch, turned on from the Settings pane. */
async function showPreviews(page: Page) {
  await page.keyboard.press('Meta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Previews' }).click()
  const toggle = page.getByRole('switch', { name: 'Show link previews' })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
}

/** A web link's toolbar, over its pill once pressed (docs/plans/web-link-pill.md). */
const linkBar = (page: Page) => page.locator('.floating-toolbar[aria-label="Link"]')

test('a page kept from its card: the article as rows in the Library, a copy with its image and no script, one undo', async () => {
  const url = `${base}/article.html`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${url}
${drawer('kp000000-0000-4000-a000-000000000001')}`, { env: { ALEPH_ARCHIVE_URL: base } })
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    // Previews on, as a card needs (Settings › Previews).
    await showPreviews(page)
    await expect(page.locator('.web-embed-card')).toBeVisible()
    // The card holds the preview alone; Keep page is the link's toolbar's
    // (docs/plans/web-link-pill.md).
    await expect(page.locator('.web-embed-card').getByText('Keep page')).toHaveCount(0)
    await page.locator('.block-editor-input .auto-link').first().click()
    await expect(linkBar(page).locator('button')).toHaveCount(4)
    expect(await linkBar(page).locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['Open link', 'Keep page', 'Remove preview', 'Edit link'])
    await linkBar(page).locator('[data-action="link.keep"]').click()
    const panel = page.locator('.web-embed-keep-panel')
    const archive = panel.getByLabel('Send to the Wayback Machine')
    if (!(await archive.isChecked())) await archive.check()
    // A picture of the whole page, the fourth choice (your answer of 2026-11-17).
    const picture = panel.getByLabel('A picture of the page')
    if (!(await picture.isChecked())) await picture.check()
    await expect(panel.locator('.web-embed-keep-size')).toContainText(/\d+ words · ≈/)
    await panel.getByRole('button', { name: 'Keep' }).click()
    // The first send asks; the stand-in archives it.
    await panel.getByRole('button', { name: 'Send', exact: true }).click()
    // Every chosen part's line from then on, and the page's (your Inbox of 2026-11-17).
    await expect(panel.locator('.web-embed-keep-line .web-embed-keep-part-name')).toHaveText(['Article', 'Local copy', 'Picture', 'Wayback Machine', 'Page'])
    // The archived address opens from its line (your Inbox of 2026-11-17).
    await expect(panel.locator('.web-embed-keep-line', { hasText: 'Wayback Machine' }).locator('.web-embed-keep-open')).toHaveAttribute('title', `${base}/web/2026/${url}`)
    await expect(panel.locator('.web-embed-keep-line', { hasText: 'Article' })).toContainText(/done · \d+ rows/)
    await expect(panel.locator('.web-embed-keep-line', { hasText: 'Page' })).toContainText('done · added under your row')
    await expect(panel.locator('.web-embed-keep-line', { hasText: 'Local copy' })).toContainText('MB')
    // Every state starts on one line down the panel, past the longest name (your look of 2026-11-17).
    const starts = await panel.locator('.web-embed-keep-state').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left))
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(0.5)
    const names = await panel.locator('.web-embed-keep-part-name').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right))
    expect(Math.min(...starts)).toBeGreaterThan(Math.max(...names))
    await expect(panel.getByRole('button', { name: 'Open page' })).toBeVisible()

    // The picture: one WebP file in assets, in the kept page's Picture field.
    await expect(panel.locator('.web-embed-keep-line', { hasText: 'Picture' })).toContainText('MB')
    const pictures = readdirSync(join(ws.dir, 'assets')).filter((f) => f.endsWith('.webp'))
    expect(pictures).toHaveLength(1)
    const head = readFileSync(join(ws.dir, 'assets', pictures[0]!))
    expect([head.subarray(0, 4).toString(), head.subarray(8, 12).toString()]).toEqual(['RIFF', 'WEBP'])
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/:picture: .*\[\[file:assets\/[^\]]+\.webp\]\[On keeping pages\]\]/)

    // The copy: the image inside it, the page's script gone.
    const files = readdirSync(join(ws.dir, 'assets')).filter((f) => f.endsWith('.html'))
    expect(files).toHaveLength(1)
    const copy = readFileSync(join(ws.dir, 'assets', files[0]!), 'utf8')
    expect(copy).toContain('data:image/png;base64,')
    expect(copy).not.toContain('<script')
    expect(copy).toContain('Links rot')
    // What the page's own script drew, as a browser shows it (your answer of 2026-11-17).
    expect(copy).toContain('Drawn by its own script.')
    // Clear of the banner and the pop-up the script drew, its scroll unlocked (your answer of 2026-11-17).
    expect(copy).not.toContain('We use cookies')
    expect(copy).not.toContain('Subscribe to our newsletter')

    // The page, with its rows, opened from the card.
    await panel.getByRole('button', { name: 'Open page' }).click()
    await expect(page.locator('.hoist-title')).toHaveText('On keeping pages')
    await expect(page.locator('.block-editor-input', { hasText: 'Why keep them' })).toBeVisible()
    // Under the heading it follows, How, which starts folded: read from the file.
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\*+ Drawn by its own script\.\n/)
    expect(workspaceText(ws.dir)).not.toContain('We use cookies')
    // Its fields show their values as it opens, with no reload: the address and the day it was kept.
    const field = (name: string) =>
      page.locator('.property-table-row').filter({ has: page.locator('.property-table-key .clone-pill', { hasText: new RegExp(`^${name}$`) }) }).first()
    await expect(field('Address').locator('.property-field-values')).toContainText(url)
    await expect(field('Kept').locator('.property-field-values')).toContainText(/\d/)
    // The copy and the picture in their own fields, each a file chip named by
    // the page, the picture's figure closed (your word of 2026-11-17)…
    await expect(field('Local copy').locator('.file-chip')).toHaveText('On keeping pages')
    await expect(field('Picture').locator('.file-chip')).toHaveText('On keeping pages')
    await expect(field('Picture').locator('.attachment-image')).toHaveCount(0)
    // …and the page's rows the article alone: those two are every chip on it.
    await expect(page.locator('.file-chip')).toHaveCount(2)
    // The Address keeps its address: a field's value takes no page title as its label (2026-11-17).
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toMatch(new RegExp(`:address: \\[\\[id:[^\\]]+\\]\\[${url.replace(/[.:/]/g, (c) => `\\${c}`)}\\]\\]`))
    // The address's card stays inside its column, narrower than the card's 480 px.
    await page.setViewportSize({ width: 1000, height: 800 })
    const card = field('Address').locator('.web-embed-card')
    await expect(card).toBeVisible()
    const cell = await field('Address').locator('.property-table-values').boundingBox()
    const box = await card.boundingBox()
    expect(cell!.width).toBeLessThan(480)
    expect(box!.x + box!.width).toBeLessThanOrEqual(cell!.x + cell!.width)

    // One undo takes the page and its link back.
    await page.keyboard.press('Meta+[')
    await page.keyboard.press('Meta+z')
    await expect(page.locator('.block-editor-input', { hasText: /^On keeping pages$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A field's value takes its card off as a row does (your Inbox of
// 2026-11-17): the kept page's Address, its × and the row's menu, kept in a
// heading of the value's own under the page (FD5), through a relaunch.
test("a kept page's Address takes its card off, and keeps it off through a relaunch", async () => {
  const url = `${base}/article.html`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${url}
${drawer('kp000000-0000-4000-a000-000000000002')}`)
  let { page } = ws
  try {
    await gotoSection(page, 'Home')
    await showPreviews(page)
    await page.locator('.block-editor-input .auto-link').first().click()
    await linkBar(page).locator('[data-action="link.keep"]').click()
    const panel = page.locator('.web-embed-keep-panel')
    const archive = panel.getByLabel('Send to the Wayback Machine')
    if (await archive.isChecked()) await archive.uncheck()
    await panel.getByRole('button', { name: 'Keep' }).click()
    await panel.getByRole('button', { name: 'Open page' }).click()
    await expect(page.locator('.hoist-title')).toHaveText('On keeping pages')
    const card = page.locator('.property-table .web-embed-card')
    await expect(card).toBeVisible()
    await card.hover()
    await page.locator('.property-table .web-embed-remove').click()
    await expect(page.locator('.property-table .web-embed')).toHaveCount(0)
    // The value's own heading under the page, its address in it, its card off.
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`\\*+ ${url.replace(/[.:/]/g, (c) => `\\${c}`)}\\n:PROPERTIES:\\n(?:.*\\n)*?:LINK_PREVIEW: off\\n(?:.*\\n)*?:KIND: value\\n`))
    // Still off after a relaunch, the address kept.
    page = await ws.relaunch()
    await gotoSection(page, 'Library')
    await page.locator('.block-editor-input', { hasText: /^On keeping pages$/ }).first().click({ button: 'right' })
    await page.keyboard.press('Escape')
    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^On keeping pages$/ }) }).first().locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('On keeping pages')
    await expect(page.locator('.property-table .property-field-values').first()).toContainText(url)
    await expect(page.locator('.property-table .web-embed')).toHaveCount(0)
    // Show preview from the value's own menu brings it back.
    await page.locator('.property-table .property-field-values .block-editor-input').first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show preview' }).click()
    await expect(page.locator('.property-table .web-embed-card')).toBeVisible()
  } finally {
    await ws.close()
  }
})

// docs/plans/web-link-pill.md, your answers of 2026-11-17: once the address
// has a kept page its toolbar opens it, and keeping it again adds today's
// version beside the first, dated, from the row's menu.
test('a kept address opens its page from the toolbar, and today’s version is kept beside it', async () => {
  const url = `${base}/article.html`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${url}
${drawer('kp000000-0000-4000-a000-000000000003')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await showPreviews(page)
    const pill = page.locator('.block-editor-input .auto-link').first()
    await pill.click()
    await linkBar(page).locator('[data-action="link.keep"]').click()
    await expect(linkBar(page)).toHaveCount(0)
    const panel = page.locator('.web-embed-keep-panel')
    const archive = panel.getByLabel('Send to the Wayback Machine')
    if (await archive.isChecked()) await archive.uncheck()
    await panel.getByRole('button', { name: 'Keep' }).click()
    await expect(panel.getByRole('button', { name: 'Open page' })).toBeVisible()

    // Kept: the toolbar's Keep page is Open page.
    await pill.click()
    await expect(linkBar(page).locator('[data-action="link.open-page"]')).toBeVisible()
    expect(await linkBar(page).locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['Open link', 'Open page', 'Remove preview', 'Edit link'])
    // The row's menu: Open page, and today's version.
    await page.keyboard.press('Escape')
    await pill.click({ button: 'right' })
    const item = (name: string) => page.locator('.block-context-menu-item', { hasText: name })
    await expect(item('Open page')).toBeVisible()
    await expect(item('Keep page…')).toHaveCount(0)
    await item('Keep today’s version…').click()
    const again = page.locator('.web-embed-keep-panel')
    await again.getByRole('button', { name: 'Keep' }).click()
    await expect(again.locator('.web-embed-keep-line', { hasText: 'Page' })).toContainText('done · added under your row')
    const d = new Date()
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    const dated = `On keeping pages (${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()})`
    await expect.poll(() => workspaceText(ws.dir)).toContain(dated)

    // Open page opens the newest.
    await pill.click()
    await linkBar(page).locator('[data-action="link.open-page"]').click()
    await expect(page.locator('.hoist-title')).toHaveText(dated)
  } finally {
    await ws.close()
  }
})
