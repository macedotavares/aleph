// The walk log (TR2, docs/plans/trails.md), in the packaged app.
//
// Each view is recorded with the gesture that opened it, the row holding the
// caret as a span, and a write with the page it was made on; the log is
// `walks.db` beside the index, and outlives a relaunch. Settings › Trails ›
// Record walks turns it off: nothing is written while off.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { dayHeading } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const PROJECT = 'wk000000-0000-4000-a000-000000000001'
const STEP = 'wk000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Project
${drawer(PROJECT)}**** A step
${drawer(STEP)}`

interface Event {
  kind: string
  block: string | null
  page: string | null
  detail: Record<string, unknown> | null
}

/** The log as the app has written it, read beside the running app. */
function log(dir: string): Event[] {
  const root = join(dir, 'userdata', 'workspaces')
  const key = readdirSync(root).find(k => existsSync(join(root, k, 'walks.db')))
  if (key === undefined) return []
  const db = new DatabaseSync(join(root, key, 'walks.db'), { readOnly: true })
  try {
    return (db.prepare('SELECT kind, block, page, detail FROM walk_events ORDER BY at, id').all() as Array<Omit<Event, 'detail'> & { detail: string | null }>)
      .map(e => ({ ...e, detail: e.detail === null ? null : (JSON.parse(e.detail) as Record<string, unknown>) }))
  } finally {
    db.close()
  }
}

const views = (dir: string) => log(dir).filter(e => e.kind === 'view').map(e => [e.detail?.['via'], e.block])
const rowOf = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()

test('views, rows and writes are recorded with their page, and the switch stops it', async () => {
  const ws = await launchWith(ORG)
  const page = ws.page
  try {
    await gotoSection(page, 'Home')
    await rowOf(page, PROJECT).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText('Project')
    await rowOf(page, STEP).locator('.block-editor-input').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' one')
    await page.keyboard.type(' two')
    // The text saves 300 ms after the last key: a save still pending when the
    // page changes lands on the next one, and only the row's span keeps
    // where it was typed (the plan, TR2 settled).
    await expect.poll(() => log(ws.dir).some(e => e.kind === 'action' && e.block === STEP)).toBe(true)
    await page.keyboard.press('Meta+[')
    await expect.poll(() => views(ws.dir).slice(-3)).toEqual([
      ['section', HOME],
      ['hoist', PROJECT],
      ['back', HOME],
    ])
    expect(views(ws.dir)[0]![0]).toBe('launch')

    const events = log(ws.dir)
    expect(events[0]!.kind).toBe('open')
    // Typing in the row is one write, on the page it was typed on.
    const writes = events.filter(e => e.kind === 'action' && e.block === STEP)
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({ page: PROJECT, detail: { channel: 'update_block' } })
    // The row held the caret until Back split it at the view.
    const rows = events.filter(e => e.kind === 'row' && e.block === STEP)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0]).toMatchObject({ page: PROJECT })

    // Off: nothing more is written.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .app-menu-item', { hasText: 'Trails' }).click()
    await page.getByRole('switch', { name: 'Record walks' }).click()
    await expect.poll(() => log(ws.dir).at(-1)?.detail).toEqual({ what: 'recording-off' })
    const before = log(ws.dir).length
    await page.keyboard.press('Meta+,')
    await page.keyboard.press('Meta+]')
    await page.waitForTimeout(500)
    expect(log(ws.dir)).toHaveLength(before)
    const prefs = JSON.parse(readFileSync(join(ws.dir, 'userdata', 'app-preferences.json'), 'utf8')) as unknown
    // Beside the keymap Settings › Shortcuts keeps there (K2).
    expect(prefs).toMatchObject({ recordWalks: false })

    // It stays off across a relaunch, and the log stays.
    const again = await ws.relaunch()
    await again.waitForTimeout(500)
    expect(log(ws.dir)).toHaveLength(before)
    await again.keyboard.press('Meta+,')
    await again.locator('.settings-pane-nav .app-menu-item', { hasText: 'Trails' }).click()
    await expect(again.getByRole('switch', { name: 'Record walks' })).toHaveAttribute('aria-checked', 'false')
    await again.getByRole('switch', { name: 'Record walks' }).click()
    await expect.poll(() => log(ws.dir).at(-1)?.detail).toEqual({ what: 'recording-on' })
  } finally {
    await ws.close()
  }
})

// Came by and Keep (TR3): a walk recorded here, read under the rules. A
// write on a page keeps it as a stop, and a row written on the last page
// is what the walk made; nothing reaches the file until the walk is kept.
const id3 = (n: number) => `wk300000-0000-4000-a000-${String(n).padStart(12, '0')}`
const NODES = ['Node A', 'Node B', 'Node C', 'Node D'].map((name, i) => ({ name, id: id3(i + 1), row: id3(i + 11) }))
const TRAIL_TAG = id3(30)
const WALK_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}${NODES.map(n => `*** ${n.name}\n${drawer(n.id)}**** note on ${n.name}\n${drawer(n.row)}`).join('')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** reading
:PROPERTIES:
:ID: ${TRAIL_TAG}
:CREATED: ${STAMP}
:TRAILS: on
:END:
`

test('a walk that made something shows as Came by: Discard drops it, Keep makes it a trail on its day', async () => {
  const ws = await launchWith(WALK_ORG)
  const page = ws.page
  const org = () => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  const open = async (id: string, name: string) => {
    await rowOf(page, id).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText(name)
  }
  try {
    await gotoSection(page, 'Home')
    for (const n of NODES.slice(0, 3)) {
      await open(n.id, n.name)
      await rowOf(page, n.row).locator('.block-editor-input').click()
      await page.keyboard.press('End')
      await page.keyboard.type(' read')
      await expect.poll(() => log(ws.dir).some(e => e.kind === 'action' && e.block === n.row)).toBe(true)
      await page.keyboard.press('Meta+[')
    }
    const d = NODES[3]!
    await open(d.id, d.name)
    await rowOf(page, d.row).locator('.block-editor-input').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('A thought from the walk')
    await expect.poll(() => log(ws.dir).some(e => e.kind === 'action' && e.detail?.['channel'] === 'create_block')).toBe(true)
    // Read as the page opens: on D now, nothing yet.
    await expect(page.locator('.came-by')).toHaveCount(0)
    await page.keyboard.press('Meta+[')
    await open(d.id, d.name)

    const cameBy = page.locator('.came-by')
    await expect(cameBy).toHaveText(/Came by\s*4 stops/)
    await cameBy.click()
    const steps = page.locator('.came-by-walks .walk-step')
    await expect(steps).toHaveCount(4)
    expect(await steps.evaluateAll(els =>
      els.map(el => el.querySelector<HTMLElement>('.outline-item-row')?.dataset['rowBlockId']))).toEqual(NODES.map(n => n.id))
    expect(org()).not.toMatch(/:KIND: trail/)

    // Discard: the walk is offered no more, and one undo offers it again.
    await page.locator('.came-by-walks .walk-entry-foot .btn', { hasText: 'Discard' }).click()
    await expect(cameBy).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    await expect(cameBy).toHaveText(/Came by\s*4 stops/)
    if ((await cameBy.getAttribute('aria-expanded')) !== 'true') await cameBy.click()
    await expect(steps).toHaveCount(4)

    // Keep: the walk's row becomes the trail's, its text selected; one undo takes it back.
    await page.locator('.came-by-walks .walk-entry-foot .btn', { hasText: 'Keep as trail' }).click()
    const kept = page.locator('.came-by-walks .walk-entry--kept')
    await expect(kept).toHaveCount(1)
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(d.name)
    await page.keyboard.press('Meta+z')
    await expect(kept).toHaveCount(0)
    await expect(page.locator('.came-by-walks .walk-entry-foot .btn', { hasText: 'Keep as trail' })).toBeVisible()

    await page.locator('.came-by-walks .walk-entry-foot .btn', { hasText: 'Keep as trail' }).click()
    await expect(kept).toHaveCount(1)
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(d.name)
    await page.keyboard.type('Why D')
    await expect(kept.locator('.block-editor-input').first()).toHaveText('Why D')

    // In the file: a trail on today's day, its stops in order, with the trail tag.
    await expect.poll(org, { timeout: 5000 }).toMatch(/\*+ Why D +:reading:\n:PROPERTIES:[\s\S]*?:KIND: trail[\s\S]*?:END:\n/)
    const file = org()
    // Each stop by its id, as a placement line or written in full there.
    const ids = new Set(NODES.map(n => n.id))
    const stops = [...file.slice(file.indexOf('Why D')).matchAll(/\[\[id:([^\]]+)\]|:ID: (\S+)/g)]
      .map(m => m[1] ?? m[2]).filter(x => x !== undefined && ids.has(x))
    expect([...new Set(stops)]).toEqual(NODES.map(n => n.id))
    const today = new Date()
    expect(file).toMatch(new RegExp(`\\*\\* ${today.getFullYear()}[\\s\\S]*\\*\\*\\*\\*\\* ${dayHeading(today.getFullYear(), today.getMonth() + 1, today.getDate())}\\n[\\s\\S]*Why D`))

    // Kept, the walk leaves the day's Walks: the trail is in the day's outline.
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Calendar')
    const trailRow = page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Why D$/ }) }).first()
    await expect(trailRow).toBeVisible()
    await expect(page.locator('.day-walks')).toHaveCount(0)

    // D taken out of the trail: with no trail left holding D, D's Came by
    // shows no more. (Deleting the trail's row on the day leaves a trail with
    // a tag in the Library, still holding D.)
    await trailRow.locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText('Why D')
    await rowOf(page, d.id).click({ button: 'right' })
    await page.locator('.block-context-menu .block-context-menu-label', { hasText: 'Delete block' }).click()
    await expect(rowOf(page, d.id)).toHaveCount(0)
    // D itself stays: only its place on the trail went.
    await expect.poll(org, { timeout: 5000 }).not.toMatch(new RegExp(`Why D[\\s\\S]*\\[\\[id:${d.id}\\]`))
    expect(org()).toContain(`:ID: ${d.id}`)
    // Home comes back on D's page, where it was, and reads Came by anew.
    await gotoSection(page, 'Home')
    await expect(page.locator('.hoist-title').last()).toHaveText(d.name)
    await page.waitForTimeout(500)
    await expect(cameBy).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
