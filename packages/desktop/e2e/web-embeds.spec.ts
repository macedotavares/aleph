// Web embeds (MD3, docs/plans/media-figures.md): a row whose whole text is
// one web link asks "Show previews from …?" once per site, once the row is
// left and its page has something to show (read first unless Settings ›
// Previews turns that off, your answer of 2026-10-16), then shows the page's
// card; the answer is kept and listed in Settings › Previews. A local server
// stands in for the web.

import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { centreBelow, inkIn, textInk } from './ink.js'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// A 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

let server: Server
let requests: string[] = []
let origin = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push(req.url ?? '')
    // A page behind a sign-in: one answers 401, one sends you to another host's sign-in page.
    if (req.url === '/private') {
      res.writeHead(401, { 'Content-Type': 'text/html' })
      return res.end('<!doctype html><title>Sign in</title>')
    }
    if (req.url === '/folder') {
      res.writeHead(302, { Location: `http://localhost:${(server.address() as AddressInfo).port}/ServiceLogin?continue=x` })
      return res.end()
    }
    if (req.url?.startsWith('/ServiceLogin') === true) {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      return res.end('<!doctype html><html><head><title>Sign in to continue</title></head><body><form><input type="email" name="identifier"></form></body></html>')
    }
    if (req.url === '/empty') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html><head></head><body>nothing here</body></html>')
      return
    }
    // A site's front page naming its icon, as the stand-in serves it (docs/plans/web-link-pill.md).
    if (req.url === '/site/127.0.0.1/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end('<!doctype html><html><head><link rel="icon" type="image/svg+xml" href="/site-icon.svg"></head><body>home</body></html>')
    }
    if (req.url === '/site-icon.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
      return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#c03020"/></svg>`)
    }
    if (req.url === '/cover.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' })
      res.end(PNG)
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html><head><title>Fallback</title>
<meta property="og:title" content="A Field Guide to Moss">
<meta property="og:description" content="Forty kinds, and where they grow.">
<meta property="og:site_name" content="Moss Society">
<meta property="og:image" content="/cover.png">
</head><body>moss</body></html>`)
  })
  // Every interface, so `localhost` reaches it as a second site.
  await new Promise<void>((resolve) => server.listen(0, resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(() => {
  server.close()
})

test('a link alone on a row reads its page, asks once per site when there is something to show, then shows its card', async () => {
  requests = []
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000001')}*** Read ${origin}/moss later
${drawer('md300000-0000-4000-a000-000000000002')}*** [[${origin}/moss][the moss guide]]
${drawer('md300000-0000-4000-a000-000000000003')}*** ${origin}/empty
${drawer('md300000-0000-4000-a000-000000000004')}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const ask = page.locator('.web-embed-ask')
    // The rows that are a link alone, an address or one in Org's form, with
    // a page that has something to show; the page read first.
    await expect(ask).toHaveCount(2)
    await expect(ask.first()).toContainText('Show previews from 127.0.0.1?')
    expect(requests).toContain('/moss')
    await expect.poll(() => requests.includes('/empty')).toBe(true)
    await page.waitForTimeout(300)
    await expect(ask).toHaveCount(2)

    await ask.first().getByRole('button', { name: 'Show', exact: true }).click()
    const card = page.locator('.web-embed-card').first()
    await expect(page.locator('.web-embed-card')).toHaveCount(2)
    await expect(card.locator('.web-embed-card-title')).toHaveText('A Field Guide to Moss')
    await expect(card.locator('.web-embed-card-description')).toHaveText('Forty kinds, and where they grow.')
    await expect(card.locator('.web-embed-card-site')).toHaveText('Moss Society')
    await expect(card.locator('img.web-embed-card-image')).toHaveAttribute('src', /^data:image\/png;base64,/)

    // Kept, and listed in Settings › Previews.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Previews' }).click()
    await expect(page.locator('.settings-pane .settings-item-label')).toHaveText(['Read pages before asking', '127.0.0.1'])
    await page.getByRole('switch', { name: 'Show previews from 127.0.0.1' }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('.web-embed')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a link being typed asks once its row is left; with reading off, it asks first and fetches nothing before a yes', async () => {
  requests = []
  const port = new URL(origin).port
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a row
${drawer('md300000-0000-4000-a000-000000000001')}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const ask = page.locator('.web-embed-ask')
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.type(`${origin}/moss`)
    // Nothing shows, and nothing is read, while the row is edited.
    await page.waitForTimeout(1200)
    await expect(ask).toHaveCount(0)
    expect(requests).toEqual([])
    await page.locator('.section-title').first().click()
    await expect(ask).toHaveCount(1)
    expect(requests).toContain('/moss')

    // Off: a site asks at once, its page unread.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Previews' }).click()
    const readFirst = page.getByRole('switch', { name: 'Read pages before asking' })
    await expect(readFirst).toHaveAttribute('aria-checked', 'true')
    await readFirst.click()
    await expect(readFirst).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    requests = []
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.type(`[[http://localhost:${port}/moss][moss, nearby]]`)
    await page.locator('.section-title').first().click()
    await expect(page.locator('.web-embed-ask', { hasText: 'localhost' })).toHaveCount(1)
    await page.waitForTimeout(500)
    expect(requests).toEqual([])
  } finally {
    await ws.close()
  }
})

test('an answer given in one window shows in the other at once', async () => {
  // Each window read the answers once, as it loaded: one given in quick
  // capture was asked again in the outline (2026-10-11).
  requests = []
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000001')}`
  const ws = await launchWith(source)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Home')
    await expect(page.locator('.web-embed-ask')).toHaveCount(1)

    const next = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Window')?.click()
    })
    const second = await next
    await second.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(second, 'Home')
    const ask = second.locator('.web-embed-ask')
    await expect(ask).toContainText('Show previews from 127.0.0.1?')
    await ask.getByRole('button', { name: 'Show', exact: true }).click()

    await expect(page.locator('.web-embed-ask')).toHaveCount(0)
    await expect(page.locator('.web-embed-card .web-embed-card-title')).toHaveText('A Field Guide to Moss')
  } finally {
    await ws.close()
  }
})

test('under a task row, a web embed and a figure start where its text starts, as its note does', async () => {
  // They started under the task's box, 22px short of its text (filed
  // 2026-10-29, beside the fix for a task's note).
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000011')}*** TODO see the pic [[file:assets/pic.png][pic.png]]
${drawer('md300000-0000-4000-a000-000000000012')}*** see the pic again [[file:assets/pic.png][pic.png]]
${drawer('md300000-0000-4000-a000-000000000013')}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'pic.png'), PNG)
    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(page, 'Home')
    const rowWith = (inner: string) => page.locator('.outline-item-row[data-row-key]', { has: page.locator(inner) }).first()
    const left = async (selector: string, row: ReturnType<typeof rowWith>) => (await row.locator(selector).first().boundingBox())!.x

    await expect(page.locator('.web-embed-ask')).toHaveCount(1)
    const linkRow = rowWith('.web-embed')
    await expect(linkRow.locator('.task-checkbox')).toHaveCount(1)
    expect(Math.abs((await left('.web-embed', linkRow)) - (await left('.block-editor-input', linkRow)))).toBeLessThan(0.5)

    for (const title of ['see the pic', 'see the pic again']) {
      const row = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title} `) }) }).first()
      await row.locator('.file-chip').click()
      await expect(row.locator('.attachment-image')).toHaveCount(1)
      expect(Math.abs((await left('.attachment-image', row)) - (await left('.block-editor-input', row))), title).toBeLessThan(0.5)
    }
  } finally {
    await ws.close()
  }
})

// Your answer of 2026-11-17 (01a1e97a-4): a card comes off its row by its ×,
// kept as the row's `:LINK_PREVIEW: off`; undo brings it back, and so does
// the row's menu, which reads the page again.
test('a card taken off its row stays off, and comes back by undo or by Show preview, read again', async () => {
  requests = []
  const ROW = 'md300000-0000-4000-a000-000000000011'
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer(ROW)}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.web-embed-ask').getByRole('button', { name: 'Show', exact: true }).click()
    const card = page.locator('.web-embed-card')
    await expect(card).toHaveCount(1)
    // Its × waits for the pointer.
    const remove = page.locator('.web-embed-remove')
    await expect(remove).toHaveCSS('opacity', '0')
    await card.hover()
    await expect(remove).toHaveCSS('opacity', '1')
    await remove.click()
    await expect(page.locator('.web-embed')).toHaveCount(0)
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`:ID: ${ROW}\\n(?:.*\\n)*?:LINK_PREVIEW: off\\n`))

    // Undo puts it back.
    await page.keyboard.press('Meta+z')
    await expect(card).toHaveCount(1)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(':LINK_PREVIEW: off')

    // Off again, then back from the row's menu, the page read again.
    await card.hover()
    await remove.click()
    await expect(page.locator('.web-embed')).toHaveCount(0)
    const reads = requests.filter((r) => r === '/moss').length
    await page.locator('.block-editor-input', { hasText: '/moss' }).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show preview' }).click()
    await expect(card).toHaveCount(1)
    expect(requests.filter((r) => r === '/moss').length).toBeGreaterThan(reads)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(':LINK_PREVIEW: off')
    // With the card showing, the menu offers to take it off.
    await page.locator('.block-editor-input', { hasText: '/moss' }).click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Remove preview' })).toBeVisible()
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

// Your answer of 2026-11-17 (01a1e980-b): a link just pasted or typed, the
// row's whole text, takes its page's title as its label once the card has
// it, one undo step that stays undone; a link you labelled keeps yours, and
// an address written before keeps its text.
test("a bare address just typed takes its page's title as its label, one undo step; older and labelled ones stay", async () => {
  const OLD = 'md300000-0000-4000-a000-000000000021'
  const OWN = 'md300000-0000-4000-a000-000000000022'
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer(OLD)}*** [[${origin}/moss][the moss guide]]
${drawer(OWN)}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.web-embed-ask').first().getByRole('button', { name: 'Show', exact: true }).click()
    await expect(page.locator('.web-embed-card')).toHaveCount(2)
    // A new row, the address typed.
    await page.locator('.block-editor-input', { hasText: 'the moss guide' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type(`${origin}/moss`)
    await page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`\\*\\*\\* \\[\\[${origin.replace(/[.:/]/g, (c) => `\\${c}`)}/moss\\]\\[A Field Guide to Moss\\]\\]\\n`))
    await expect(page.locator('.web-embed-card')).toHaveCount(3)
    // The address written before, and the label of yours, as they were.
    const text = workspaceText(ws.dir)
    expect(text).toContain(`*** ${origin}/moss\n:PROPERTIES:\n:ID: ${OLD}`)
    expect(text).toContain(`[[${origin}/moss][the moss guide]]\n:PROPERTIES:\n:ID: ${OWN}`)
    // One undo puts the address back, and it stays.
    await page.keyboard.press('Meta+z')
    await expect.poll(() => (workspaceText(ws.dir).match(/\]\[A Field Guide to Moss\]\]/g) ?? []).length).toBe(0)
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).not.toContain('][A Field Guide to Moss]]')
  } finally {
    await ws.close()
  }
})

// Your Inbox of 2026-11-17: a link's row offers its own group in the menu,
// Keep page…, the preview's switch and Edit link…, together; with no
// card, Keep page… opens its panel alone, and Cancel closes it.
test("a link's row groups Keep page, its preview and Edit link label in its menu; Keep page opens with no card", async () => {
  const ROW = 'md300000-0000-4000-a000-000000000031'
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer(ROW)}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const row = page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`)
    const items = page.locator('.block-context-menu-item')
    // A site not said yes to: no card, no preview switch, Keep page and the label.
    await expect(page.locator('.web-embed-ask')).toHaveCount(1)
    await row.locator('.block-editor-input').click({ button: 'right' })
    await expect(items.filter({ hasText: 'Keep page…' })).toBeVisible()
    const labels = await items.allTextContents()
    // The link's group, first in the menu.
    expect(labels.slice(0, 3)).toEqual(['Open link', 'Keep page…', 'Edit link…'])
    await items.filter({ hasText: 'Keep page…' }).click()
    const panel = page.locator('.web-embed-keep-panel')
    await expect(panel).toBeVisible()
    await expect(panel.locator('.web-embed-keep-size')).toContainText(/words/)
    await panel.getByRole('button', { name: 'Cancel' }).click()
    await expect(panel).toHaveCount(0)
    await expect(page.locator('.web-embed-ask')).toHaveCount(1)

    // Said yes to, its card taken off: the three together, Keep page opening its panel alone.
    await page.locator('.web-embed-ask').getByRole('button', { name: 'Show', exact: true }).click()
    await expect(page.locator('.web-embed-card')).toHaveCount(1)
    await page.locator('.web-embed-card').hover()
    await page.locator('.web-embed-remove').click()
    await expect(page.locator('.web-embed')).toHaveCount(0)
    await row.locator('.block-editor-input').click({ button: 'right' })
    await expect(items.filter({ hasText: 'Show preview' })).toBeVisible()
    const three = await items.allTextContents()
    expect(three.slice(0, 4)).toEqual(['Open link', 'Keep page…', 'Show preview', 'Edit link…'])
    await items.filter({ hasText: 'Keep page…' }).click()
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Cancel' }).click()
    await expect(panel).toHaveCount(0)

    // Edit link…: a label of yours, then empty, back to the address.
    await row.locator('.block-editor-input').click({ button: 'right' })
    await items.filter({ hasText: 'Edit link…' }).click()
    const field = page.getByLabel('Link label')
    // A bare address has no label yet: the label starts empty, the address under it.
    await expect(field).toHaveValue('')
    await expect(page.getByLabel('Link address')).toHaveValue(`${origin}/moss`)
    await field.fill('The moss guide')
    await field.press('Enter')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[${origin}/moss][The moss guide]]\n`)
    // The label and the address together, in one panel (your Inbox of 2026-11-17).
    await row.locator('.block-editor-input').click({ button: 'right' })
    await items.filter({ hasText: 'Edit link…' }).click()
    await page.getByLabel('Link label').fill('Lichens')
    await page.getByLabel('Link address').fill(`${origin}/lichens`)
    await page.getByLabel('Link address').press('Enter')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[${origin}/lichens][Lichens]]\n`)
    await page.keyboard.press('Meta+z')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[${origin}/moss][The moss guide]]\n`)
    await row.locator('.block-editor-input').click({ button: 'right' })
    await items.filter({ hasText: 'Edit link…' }).click()
    await page.getByLabel('Link label').fill('')
    await page.getByLabel('Link label').press('Enter')
    // Empty goes back to the address, as a link pill's label goes back to its target's name.
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** [[${origin}/moss]]\n`)
  } finally {
    await ws.close()
  }
})

// Your answer of 2026-11-17 (01a1e996-a): a page behind a sign-in (a 401, or
// a redirect to another host's sign-in page) offers its preview, and shows a
// plain card: the site and the address, read without your account.
test('a page behind a sign-in offers its preview and shows a plain card, the site and the address', async () => {
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/private
${drawer('md300000-0000-4000-a000-000000000041')}*** ${origin}/folder
${drawer('md300000-0000-4000-a000-000000000042')}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await expect(page.locator('.web-embed-ask')).toHaveCount(2)
    await page.locator('.web-embed-ask').first().getByRole('button', { name: 'Show', exact: true }).click()
    const cards = page.locator('.web-embed-card')
    await expect(cards).toHaveCount(2)
    for (const path of ['/private', '/folder']) {
      const card = cards.filter({ hasText: `${origin}${path}` })
      await expect(card.locator('.web-embed-card-site')).toHaveText('127.0.0.1')
      await expect(card.locator('.web-embed-card-title')).toHaveCount(0)
    }
    // The sign-in page's own title never stands for the page.
    await expect(cards.filter({ hasText: 'Sign in to continue' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// docs/plans/web-link-pill.md: every web link's pill shows its site's icon
// once you've said yes to the site, read from the site itself, and nothing
// before; its centre on the capitals', in both themes.
test("a web link's pill shows its site's icon once its site is said yes to, and none is read before", async () => {
  requests = []
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000051')}*** READ ${origin}/moss NOW
${drawer('md300000-0000-4000-a000-000000000052')}`
  const ws = await launchWith(source, { env: { ALEPH_SITE_ICON_URL: origin } })
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const pills = page.locator('.block-editor-input .auto-link')
    await expect(pills).toHaveCount(2)
    const icon = (i: number) => pills.nth(i).evaluate((p) => getComputedStyle(p, '::before').backgroundImage)
    await expect(page.locator('.web-embed-ask')).toHaveCount(1)
    // Before a yes: the globe, and nothing asked of the site.
    expect(await icon(0)).toBe('none')
    expect(requests.filter((r) => r.startsWith('/site'))).toEqual([])
    await page.locator('.web-embed-ask').getByRole('button', { name: 'Show', exact: true }).click()
    await expect.poll(() => icon(0)).toContain('data:image/svg+xml')
    expect(await icon(1)).toContain('data:image/svg+xml')
    expect(requests.filter((r) => r.startsWith('/site'))).toEqual(['/site/127.0.0.1/', '/site-icon.svg'])

    const row = page.locator('.block-editor-input', { hasText: /^READ/ })
    const pill = row.locator('.auto-link')
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const clip = await pill.evaluate((p) => {
        const box = p.getClientRects()[0]!
        const label = p.querySelector('.web-link-label')!.getBoundingClientRect()
        return { x: box.left, y: box.top - 2, width: label.left - box.left - 1, height: box.height + 4 }
      })
      const mark = await inkIn(page, clip)
      expect(mark, theme).not.toBeNull()
      expect(Math.abs(centreBelow(mark!, await textInk(page, row, 'READ'))), theme).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})
