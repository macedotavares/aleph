// Where a node was made (docs/plans/where-made.md): Settings › Places turned
// on, the window reads where the Mac is (emulated here), a row made after
// is stamped with the place the lookup names (a stand-in for OpenStreetMap),
// the places made once, chained up to the country; its bullet's tooltip and
// its page say "Made in Alvalade", the place alone. Off, nothing is read or
// recorded. About says how close the reading is, and Places says where
// to allow it when the system can't tell. The places' field, their tag and
// a place itself, renamed, keep working (CLAUDE.md, rule 12).

import { createServer, type Server } from 'node:http'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { elementInk, textInk } from './ink.js'
import { aboutSaysWhereYouAre } from './about.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A first row
${drawer('wm000000-0000-4000-a000-000000000001')}`

let server: Server
let base = ''
let asked = 0

test.beforeAll(async () => {
  server = createServer((req, res) => {
    asked += 1
    res.writeHead(200, { 'Content-Type': 'application/json' })
    // Across the river (east of 9° W) is Montijo, which the lookup still calls Lisboa.
    const lon = Number(new URL(req.url ?? '/', 'http://x').searchParams.get('lon'))
    const neighbourhood = lon > -9 ? 'Montijo' : 'Alvalade'
    res.end(JSON.stringify({ address: { road: 'Avenida de Roma', neighbourhood, city: 'Lisboa', country: 'Portugal' } }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

test.afterAll(() => server.close())

test('a row made with Places on links to where it was made, shown on its page', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_PLACES_URL: base } })
  const { page } = ws
  try {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setGeolocationOverride', { latitude: 38.7486, longitude: -9.1452, accuracy: 15 })
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await expect(page.locator('.settings-pane-title')).toHaveText('Places')
    // Off, the switch alone: what's under it shows once it's on (the Inbox of 2026-11-17).
    // The Map's group below stays, whatever Places records (docs/plans/map-section.md).
    const MAP_ROWS = ['Draw streets and detail from the web', 'Search places in the world', 'Kept on this computer']
    const labels = page.locator('.settings-pane .settings-item-label')
    await expect(labels).toHaveText(['Record where notes are made', ...MAP_ROWS])
    await expect(page.getByRole('button', { name: 'Name where you are…' })).toHaveCount(0)
    // The guide's words (docs/voice-and-words.md, section 6 of the copy rewrite): what leaves the Mac in a sentence of its own.
    await expect(page.locator('.settings-pane .settings-group-note').first()).toHaveText(
      'Aleph records where a node was made. Later edits leave it as it was. While this is on, your location goes to OpenStreetMap, which names it. macOS asks once whether Aleph may read your location.',
    )
    await expect(page.locator('.settings-item', { hasText: 'Kept on this computer' }).locator('.settings-item-description')).toHaveText(
      'Nothing yet. Each area the Map draws from the web is kept here, and draws again offline.',
    )
    await page.getByLabel('Record where notes are made').click()
    // How close the reading is is a fact, so it is in About (backlog #2299); Places has the row only when it has something to ask of you.
    await expect(labels).toHaveText(['Record where notes are made', 'How finely', ...MAP_ROWS])
    await expect(page.getByRole('button', { name: 'Name where you are…' })).toBeVisible()
    await aboutSaysWhereYouAre(page, 'Places')
    await expect(page.getByRole('button', { name: 'Open location settings' })).toHaveCount(0)
    await expect(page.locator('.settings-pane .settings-empty')).toHaveText('No locations yet. Name where you are to add one.')
    await page.getByRole('button', { name: 'Name where you are…' }).click()
    await expect(page.getByLabel("The place's name")).toHaveAttribute('placeholder', 'Name this location…')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.keyboard.press('Escape')

    await gotoSection(page, 'Notebook')
    // The window's reading reaches the main process before the row is made.
    await page.waitForTimeout(800)
    await page.locator('.block-editor-input', { hasText: 'A first row' }).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Written in Alvalade')
    await page.keyboard.press('Escape')

    await expect.poll(() => workspaceText(ws.dir)).toMatch(/Written in Alvalade\n:PROPERTIES:\n(?:.*\n)*?:MADE_AT: \[\[id:[^\]]+\]\]/)
    // One request names the places; one for each of the three it makes asks
    // where it stands (docs/plans/map-section.md, part 2).
    expect(asked).toBe(4)
    const text = workspaceText(ws.dir)
    for (const place of ['Alvalade', 'Lisboa', 'Portugal']) expect(text).toContain(`* ${place}  :place:`)

    // Its bullet's tooltip says where, under its times.
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Written in Alvalade' }) })
    await expect(row.locator('[title*="Made in"]').first()).toHaveAttribute('title', /^Created .+\nMade in Alvalade$/)
    // A row made before it was on says nothing of where.
    const first = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'A first row' }) })
    await expect(first.locator('[title*="Made in"]')).toHaveCount(0)

    // Its page says where.
    await row.locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Written in Alvalade')
    await expect(page.locator('.page-made-in')).toHaveText('Made in Alvalade')
  } finally {
    await ws.close()
  }
})

// The quick-capture window lands its row through file_capture: a row made on
// the Mac like any other, stamped with where the Mac is (backlog, Map,
// 2026-11-20: the channel was missing from MAKES_ROWS).
test('a row landed from the quick-capture window with Places on links to where it was made', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_PLACES_URL: base } })
  const { page, app } = ws
  try {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setGeolocationOverride', { latitude: 38.7486, longitude: -9.1452, accuracy: 15 })
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await page.getByLabel('Record where notes are made').click()
    await aboutSaysWhereYouAre(page, 'Places')
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Notebook')
    // The window's reading reaches the main process before the row is made.
    await page.waitForTimeout(800)

    const opened = app.waitForEvent('window')
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Actions' })
    await expect(palette).toBeVisible()
    await page.keyboard.type('quick capture')
    await expect(palette.locator('.global-search-item--selected')).toContainText('Quick capture')
    await page.keyboard.press('Enter')
    const capture = await opened
    const row = capture.locator('.capture-window .block-editor-input')
    await expect(row).toHaveCount(1)
    await row.click()
    await capture.keyboard.type('Captured in Alvalade')
    await capture.keyboard.press('Enter')

    await expect.poll(() => workspaceText(ws.dir)).toMatch(/Captured in Alvalade\n:PROPERTIES:\n(?:.*\n)*?:MADE_AT: \[\[id:[^\]]+\]\]/)
    expect(workspaceText(ws.dir)).toContain('* Alvalade  :place:')
  } finally {
    await ws.close()
  }
})

test('Settings says when the system can’t tell where you are, and where to allow it', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_PLACES_URL: base } })
  const { page } = ws
  try {
    const cdp = await page.context().newCDPSession(page)
    // No coordinates: the reading fails as the system's would.
    await cdp.send('Emulation.setGeolocationOverride', {})
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await page.getByLabel('Record where notes are made').click()
    await expect(page.getByText(/couldn’t tell where you are\. Check that location services are on under System Settings/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open location settings' })).toBeVisible()
    // A warning (the Inbox of 2026-11-17): its wash, its icon centred on the label's capitals, from the pixels, both themes.
    const row = page.locator('.settings-item.is-warning')
    await expect(row.locator('.settings-item-label')).toHaveText('Where you are')
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(200)
      const icon = await elementInk(page, row.locator('.settings-item-warning-icon'), 0)
      const cap = await textInk(page, row.locator('.settings-item-label'), 'W')
      expect(Math.abs((icon.top + icon.bottom) / 2 - (cap.top + cap.bottom) / 2), theme).toBeLessThanOrEqual(0.75)
    }
    await page.evaluate(() => { document.documentElement.removeAttribute('data-theme') })
    // Naming a place reads again first, and says why it can't.
    await page.getByRole('button', { name: 'Name where you are…' }).click()
    await page.getByLabel("The place's name").fill('Casa')
    await page.getByRole('button', { name: 'Name it' }).click()
    await expect(page.locator('.toast')).toContainText('couldn’t tell where you are')
    await expect(page.locator('.toast')).not.toContainText('AppError')
  } finally {
    await ws.close()
  }
})

/** A row's text replaced as you type it: the caret at its end, its letters erased, the new name typed, the edit left. */
async function rename(page: Page, from: string, to: string): Promise<void> {
  const input = page.locator('.block-editor-input', { hasText: new RegExp(`^${from}$`) }).first()
  await input.click()
  await input.evaluate((el) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(range)
  })
  for (const key of Array.from(from, () => 'Backspace')) await page.keyboard.press(key)
  await page.keyboard.type(to)
  await page.keyboard.press('Escape')
}

test('the places keep their field, their tag and their names through your renames', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_PLACES_URL: base } })
  const { page } = ws
  try {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setGeolocationOverride', { latitude: 38.7486, longitude: -9.1452, accuracy: 15 })
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await page.getByLabel('Record where notes are made').click()
    await aboutSaysWhereYouAre(page, 'Places')
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Notebook')
    await page.waitForTimeout(800)
    await page.locator('.block-editor-input', { hasText: 'A first row' }).click()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Written in Alvalade')
    await page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toContain('* Lisboa  :place:')

    // Each renamed where you see it: the field in Properties, the tag in Tags, the city in the Library.
    await gotoSection(page, 'Properties')
    await rename(page, 'within', 'Pertence a')
    await gotoSection(page, 'Tags')
    await rename(page, 'place', 'lugar')
    await gotoSection(page, 'Library')
    await rename(page, 'Lisboa', 'Lisbon')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\* Lisbon {2}:lugar:\n:PROPERTIES:\n(?:.*\n)*?:ALIASES: Lisboa\n/)

    // A note across the river, outside Lisboa's circle: its place joins the chain by the renamed field and tag.
    await page.evaluate(() => (window as unknown as { aleph: { placeReading(r: unknown): Promise<void> } }).aleph.placeReading({ lat: 38.7486, lon: -8.97, accuracy: 15 }))
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: 'Written in Alvalade' }).click()
    await page.keyboard.press('Enter')
    await page.keyboard.type('Written in Montijo')
    await page.keyboard.press('Escape')
    // Montijo's part-of value, in its Properties outline under the field's
    // name as renamed (docs/plans/fields-as-rows.md).
    await expect
      .poll(() => workspaceText(ws.dir))
      .toMatch(/^\*+ Montijo {2}:lugar:\n:PROPERTIES:\n(?:.*\n)*?:END:\n\*+ Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n\*+ \[\[id:[^\]]+\]\[Pertence a\]\]\n\*+ \[\[id:[^\]]+\]\[Lisbon\]\]$/m)
    const text = workspaceText(ws.dir)
    expect(text).not.toMatch(/^\* within$/m)
    expect(text).not.toMatch(/^(?::place:|\*+ place$)/mu)
    expect(text).not.toMatch(/^\* Lisboa /m)
    expect(text).toMatch(/\* lugar\n:PROPERTIES:\n(?:.*\n)*?:ALEPH_ROLE: places\n:END:/)
    expect(text).toMatch(/\* Pertence a\n:PROPERTIES:\n(?:.*\n)*?:ALEPH_ROLE: place-within\n:END:/)
    const row = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Written in Montijo' }) })
    await expect(row.locator('[title*="Made in"]').first()).toHaveAttribute('title', /\nMade in Montijo$/)
  } finally {
    await ws.close()
  }
})
