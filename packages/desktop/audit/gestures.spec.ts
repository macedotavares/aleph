// The efficiency audit's gestures (docs/plans/efficiency-audit.md, section B),
// measured in order on one workspace: `AUDIT_WORKSPACE` (showoff by default),
// its results under `AUDIT_LABEL`.
//
//   pnpm package && AUDIT_LABEL=6k pnpm efficiency
//
// Each gesture is a step: one that fails is logged and the run goes on, so
// a run always ends with every gesture it could measure. The workspace is a
// copy, and the gestures write to it.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection } from '../e2e/workspace.js'
import { openSession, saveRun, type Session } from './harness.js'
import { findTargets } from './targets.js'

const label = process.env['AUDIT_LABEL'] ?? 'run'

/**
 * The caret at the end of a row in the main outline: the `index`th of the
 * plain rows on screen (-1 the last), plain so the click lands on text, never
 * on a link or a chip that would open something.
 */
async function clickRow(page: Page, index: number): Promise<void> {
  // A page opened after a heavy one can take seconds to show its rows at the larger sizes.
  const deadline = Date.now() + 20_000
  let box = await plainRow(page, index)
  while (box === null && Date.now() < deadline) {
    await page.waitForTimeout(250)
    box = await plainRow(page, index)
  }
  if (box === null) throw new Error('no plain row on screen')
  await page.mouse.click(box.x, box.y)
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

/** Where to click the `index`th plain row on screen, or null while there is none. */
function plainRow(page: Page, index: number): Promise<{ x: number; y: number } | null> {
  return page.evaluate((i) => {
    const editors = [...document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id] .block-editor-input[contenteditable="true"]')].filter(e => {
      const r = e.getBoundingClientRect()
      const onScreen = r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.bottom < window.innerHeight - 20
      // The page's own rows: a reference below them edits its block, but Enter and Tab don't apply there.
      const own = e.closest('.references-section, .property-table') === null
      return onScreen && own && e.children.length === 0 && (e.textContent ?? '').trim().length > 3
    })
    const e = i < 0 ? editors.at(i) : editors[i]
    if (e === undefined) return null
    const r = e.getBoundingClientRect()
    return { x: r.left + 3, y: r.top + r.height / 2 }
  }, index)
}

async function openUrl(s: Session, url: string): Promise<void> {
  await s.app.evaluate(({ app }, u) => app.emit('open-url', { preventDefault() {} }, u), url)
}

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)

test('the gestures', async () => {
  const s = await openSession(label)
  const t = findTargets(s.text())
  console.log(`${s.run.blocks} blocks; page "${t.page.title}" (${t.page.rows} rows), day ${t.day.title} (${t.day.rows}), tag #${t.tag.name} (${t.tag.rows}), word "${t.word}"`)
  const failed: string[] = []

  /** A gesture measured; set-up before it, `prepare`, is not. */
  const step = async (name: string, act: () => Promise<void>, opts: { prepare?: () => Promise<void>; quiet?: number; max?: number; settle?: boolean; profile?: boolean } = {}) => {
    try {
      if (opts.prepare !== undefined) {
        await opts.prepare()
        await pause(s.page, 500)
      }
      await s.measure(name, act, opts)
    } catch (err) {
      failed.push(name)
      console.log(`${name}: FAILED ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`)
      await s.page.keyboard.press('Escape').catch(() => {})
    }
  }

  try {
    // Views.
    await step('Home', () => gotoSection(s.page, 'Home'))
    await step('the continuous calendar', () => gotoSection(s.page, 'Calendar'))
    await step('a page', () => openUrl(s, `aleph://id/${t.page.id}`))
    await step('a day', () => openUrl(s, `aleph://id/${t.day.id}`))
    await step('Tags', () => gotoSection(s.page, 'Tags'))
    await step('a tag', () => openUrl(s, `aleph://id/${t.tag.id}`))
    await step('Properties', () => gotoSection(s.page, 'Properties'))
    await step('the Library', () => gotoSection(s.page, 'Library'))
    await step('the Trash', () => gotoSection(s.page, 'Trash'))

    // Moving through a page.
    const onPage = async () => {
      await openUrl(s, `aleph://id/${t.page.id}`)
      await pause(s.page, 1500)
      await clickRow(s.page, 0)
    }
    await step('arrows down, 20 fast', async () => {
      for (let i = 0; i < 20; i++) await s.page.keyboard.press('ArrowDown')
    }, { prepare: onPage })
    await step('arrows up, 20 fast', async () => {
      for (let i = 0; i < 20; i++) await s.page.keyboard.press('ArrowUp')
    })
    await step('open a row', () => s.page.keyboard.press('Meta+ArrowDown'))
    await step('close a row', () => s.page.keyboard.press('Meta+ArrowUp'))
    await step('Cmd+Opt+→', () => s.page.keyboard.press('Meta+Alt+ArrowRight'))
    await step('Cmd+Opt+←', () => s.page.keyboard.press('Meta+Alt+ArrowLeft'))
    await step('Collapse all', async () => {
      await s.page.keyboard.press('Meta+k')
      await s.page.keyboard.type('Collapse all')
      await pause(s.page, 300)
      await s.page.keyboard.press('Enter')
    })

    // Writing, on the day.
    const onDay = async () => {
      await openUrl(s, `aleph://id/${t.day.id}`)
      await pause(s.page, 1500)
      await clickRow(s.page, -1)
    }
    await step('Enter, a new row', () => s.page.keyboard.press('Enter'), { prepare: onDay })
    await step('type a word', () => s.page.keyboard.type('audit', { delay: 60 }))
    await step('Tab', () => s.page.keyboard.press('Tab'))
    await step('Shift+Tab', () => s.page.keyboard.press('Shift+Tab'))
    // A row's gestures at the key (P4): three keys pressed with no pause
    // between, each landing on what the one before left; the tick.
    await step('three Tabs, fast', async () => {
      for (let i = 0; i < 3; i++) await s.page.keyboard.press('Tab')
    })
    await step('three Shift+Tabs, fast', async () => {
      for (let i = 0; i < 3; i++) await s.page.keyboard.press('Shift+Tab')
    })
    await step('the tick', () => s.page.keyboard.press('Meta+Enter'))
    await step('a picker, typing', async () => {
      await s.page.keyboard.type(` @${t.word}`, { delay: 60 })
      await pause(s.page, 300)
      await s.page.keyboard.press('Escape')
    })
    await step('tag a row', async () => {
      await s.page.keyboard.type(` #${t.tag.name.slice(0, 3)}`, { delay: 60 })
      await pause(s.page, 300)
      await s.page.keyboard.press('Enter')
    })
    await step('undo', () => s.page.keyboard.press('Meta+z'))
    await step('redo', () => s.page.keyboard.press('Meta+Shift+z'))
    await step('paste three rows', async () => {
      await s.app.evaluate(({ clipboard }) => clipboard.writeText('pasted one\npasted two\npasted three'))
      await s.page.keyboard.press('Enter')
      await s.page.keyboard.press('Meta+v')
    })
    // The last row pasted joins the one above it (P4).
    await step('a merge', () => s.page.keyboard.press('Backspace'), { prepare: () => s.page.keyboard.press('Meta+ArrowLeft') })
    await step('drag a row', async () => {
      const box = await s.page.evaluate(() => {
        const bullets = [...document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id] .outline-item-bullet')].filter(e => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && r.left > 260 && r.top > 60 && r.bottom < window.innerHeight - 20
        })
        const from = bullets.at(-1)?.getBoundingClientRect()
        const to = bullets.at(-4)?.getBoundingClientRect()
        return from === undefined || to === undefined ? null : { x: from.left + from.width / 2, y: from.top + from.height / 2, toY: to.top + 2 }
      })
      if (box === null) throw new Error('not enough rows to drag')
      await s.page.mouse.move(box.x, box.y)
      await s.page.mouse.down()
      await s.page.mouse.move(box.x, box.toY, { steps: 10 })
      await pause(s.page, 150)
      await s.page.mouse.up()
    })
    await step('delete a row', () => s.page.keyboard.press('Meta+Shift+Backspace'), { prepare: () => clickRow(s.page, -1) })
    await step('restore it', async () => {
      await s.page.locator('.trash-entry').first().getByRole('button', { name: 'Restore' }).click()
    }, { prepare: () => gotoSection(s.page, 'Trash') })

    // Finding.
    // From the page: the Trash, left on screen, lists again at every refresh of everything.
    await step('Cmd+F, typing', async () => {
      await s.page.keyboard.press('Meta+f')
      await s.page.locator('.global-search-input').pressSequentially(t.word, { delay: 80 })
    }, { prepare: onPage })
    await s.page.keyboard.press('Escape')

    // A gesture that saved is followed by its save's later work, `<gesture>, after` (harness.ts).
    // What comes from outside, and what runs with nothing pressed.
    await step('a live reload', async () => {
      // The page's heading, a word longer: the line before its drawer, in its file.
      const file = s.fileOf(t.page.id)
      const org = readFileSync(file, 'utf8')
      const at = org.indexOf(`\n:PROPERTIES:\n:ID: ${t.page.id}`)
      if (at === -1) throw new Error('the page has no drawer to find it by')
      writeFileSync(file, `${org.slice(0, at)} edited${org.slice(at)}`)
    }, { quiet: 6000, settle: true })
    await step('a phone capture filed', async () => {
      const folder = join(s.dir, 'captures')
      mkdirSync(folder, { recursive: true })
      const id = randomUUID()
      const d = new Date()
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const capture = { version: 1, day, draft: { id, content: 'Captured on the phone', note: '', tags: [], task: null, createdAt: Date.now() } }
      writeFileSync(join(folder, `.${id}.json.tmp`), JSON.stringify(capture))
      renameSync(join(folder, `.${id}.json.tmp`), join(folder, `${id}.json`))
    }, { quiet: 6000 })
    await step('a minute idle', () => pause(s.page, 60_000), { quiet: 500 })
    // What runs in the window with nothing pressed, by function, and the
    // animations that keep the GPU drawing. Apart from the minute: the
    // profiler's own sampling costs the window CPU.
    await step('ten seconds idle, profiled', () => pause(s.page, 10_000), { quiet: 500, profile: true })
    // The Graph last: its layout held the window for minutes after it at the
    // larger sizes, inside the gestures that followed (E3). Leaving it is a
    // gesture of its own, the ten seconds after it included. Home is pressed
    // where it sits, as a person's click arrives: a locator's click first
    // waits for frames, and a tick of the layout holds one a second and a
    // half at 25,000 blocks.
    const home = await s.page.locator('.sidebar-item-label', { hasText: 'Home' }).first().boundingBox()
    await step('the Graph', () => gotoSection(s.page, 'Graph'))
    await step('leaving the Graph', async () => {
      if (home === null) throw new Error('no Home in the sidebar')
      await s.page.mouse.click(home.x + home.width / 2, home.y + home.height / 2)
      await pause(s.page, 10_000)
    })
    await s.relaunch()
  } finally {
    console.log(`saved ${saveRun(s.run)}${failed.length > 0 ? `; failed: ${failed.join(', ')}` : ''}`)
    await s.close()
  }
})
