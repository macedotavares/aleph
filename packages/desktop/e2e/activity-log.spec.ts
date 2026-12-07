// The activity log, in the packaged app.
//
// Each view is recorded with the gesture that opened it, the row holding the
// caret as a span, and a write with the page it was made on; the log is
// `activity.db` beside the index, and outlives a relaunch. Settings ›
// Storage › Record activity turns it off: nothing is written while off.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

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
  const key = readdirSync(root).find(k => existsSync(join(root, k, 'activity.db')))
  if (key === undefined) return []
  const db = new DatabaseSync(join(root, key, 'activity.db'), { readOnly: true })
  try {
    return (db.prepare('SELECT kind, block, page, detail FROM activity_events ORDER BY at, id').all() as Array<Omit<Event, 'detail'> & { detail: string | null }>)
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
    await gotoSection(page, 'Notebook')
    await rowOf(page, PROJECT).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText('Project')
    await rowOf(page, STEP).locator('.block-editor-input').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' one')
    await page.keyboard.type(' two')
    // The text saves 300 ms after the last key: a save still pending when the
    // page changes lands on the next one, and only the row's span keeps
    // where it was typed.
    await expect.poll(() => log(ws.dir).some(e => e.kind === 'action' && e.block === STEP)).toBe(true)
    await page.keyboard.press('ControlOrMeta+[')
    await expect.poll(() => views(ws.dir).slice(-3)).toEqual([
      ['section', HOME],
      ['hoist', PROJECT],
      ['back', HOME],
    ])
    expect(present(views(ws.dir)[0])[0]).toBe('launch')

    const events = log(ws.dir)
    expect(present(events[0]).kind).toBe('open')
    // Typing in the row is one write, on the page it was typed on.
    const writes = events.filter(e => e.kind === 'action' && e.block === STEP)
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({ page: PROJECT, detail: { channel: 'update_block' } })
    // The row held the caret until Back split it at the view.
    const rows = events.filter(e => e.kind === 'row' && e.block === STEP)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0]).toMatchObject({ page: PROJECT })

    // Off: nothing more is written.
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Storage' }).click()
    await page.getByRole('switch', { name: 'Record activity' }).click()
    await expect.poll(() => log(ws.dir).at(-1)?.detail).toEqual({ what: 'recording-off' })
    const before = log(ws.dir).length
    await page.keyboard.press('ControlOrMeta+,')
    await page.keyboard.press('ControlOrMeta+]')
    await page.waitForTimeout(500)
    expect(log(ws.dir)).toHaveLength(before)
    const prefs = JSON.parse(readFileSync(join(ws.dir, 'userdata', 'app-preferences.json'), 'utf8')) as unknown
    // Beside the global keys Settings › Shortcuts keeps there, this Mac's (K2).
    expect(prefs).toMatchObject({ recordActivity: false })

    // It stays off across a relaunch, and the log stays.
    const again = await ws.relaunch()
    await again.waitForTimeout(500)
    expect(log(ws.dir)).toHaveLength(before)
    await again.keyboard.press('ControlOrMeta+,')
    await again.locator('.settings-pane-nav .sidebar-item', { hasText: 'Storage' }).click()
    await expect(again.getByRole('switch', { name: 'Record activity' })).toHaveAttribute('aria-checked', 'false')
    await again.getByRole('switch', { name: 'Record activity' }).click()
    await expect.poll(() => log(ws.dir).at(-1)?.detail).toEqual({ what: 'recording-on' })
  } finally {
    await ws.close()
  }
})
