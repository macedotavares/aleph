// An open whose kept index can't serve (macedotavares/aleph-backlog#1420, docs/plans/files-kept-online-only.md): it
// builds the index again in the jobs process, so the window shows the opening card where it froze, and then the rows.
//
// The index can't serve because another computer put a row in the trash file while Aleph was closed, which an open
// loads by building the index again (EA4). The job is slowed by `ALEPH_OPEN_PAUSE_MS`, as in `opening-card.spec.ts`,
// so the card has the time to show.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication } from 'playwright'
import { APP, gotoSection, HIDDEN_WINDOW, quitApp, writeWorkspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** A row to open to\n${drawer('1c000000-0000-4000-a000-000000000001')}`
/** A row another computer put in the Trash. */
const LET_GO = `* A row let go elsewhere\n${drawer('1c000000-0000-4000-a000-000000000002', ':TRASHED: [2026-10-06 Tue 09:00]\n')}`

/** How the last open went: here, and in the jobs process. */
function lastOpen(userData: string): { path: string; job?: { path: string } } | null {
  const root = join(userData, 'workspaces')
  if (!existsSync(root)) return null
  const file = readdirSync(root)
    .map((key) => join(root, key, 'last-open.json'))
    .find((at) => existsSync(at))
  return file === undefined ? null : (JSON.parse(readFileSync(file, 'utf8')) as { path: string; job?: { path: string } })
}

test('an open that has to build the index again shows the opening card, then the rows (#1420)', async () => {
  test.setTimeout(120_000)
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'aleph-e2e-handover-')))
  const dir = join(root, 'Notes')
  mkdirSync(dir)
  writeWorkspaceText(dir, SOURCE)
  const userData = join(root, 'userdata')
  mkdirSync(userData)
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }), 'utf8')
  const launch = (env: Record<string, string> = {}): Promise<ElectronApplication> =>
    electron.launch({
      executablePath: APP,
      args: [`--user-data-dir=${userData}`],
      env: { ...process.env, ALEPH_BACKGROUND: HIDDEN_WINDOW, ...env } as Record<string, string>,
    })
  const row = 'A row to open to'
  let app = await launch()
  try {
    const first = await app.firstWindow()
    await first.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await quitApp(app)
    writeFileSync(join(dir, '.aleph', 'trash.org'), LET_GO)

    app = await launch({ ALEPH_OPEN_PAUSE_MS: '4000' })
    const page = await app.firstWindow()
    // The window is there and answers while the index is built elsewhere: the card, naming what it does.
    await expect(page.locator('.workspace-opening-line')).toHaveText('Reading your notes…', { timeout: 30_000 })
    expect(await page.evaluate(() => 1 + 1)).toBe(2)
    await expect(page.locator('.outline-item-row')).toHaveCount(0)
    // Then the rows, the card gone.
    await page.waitForSelector('.sidebar-item-label', { timeout: 60_000 })
    await expect(page.locator('.workspace-opening')).toHaveCount(0)
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.outline-item-row .block-editor-input', { hasText: new RegExp(`^${row}$`) })).toHaveCount(1)
    // Built by the job, once, and opened here as kept.
    expect(lastOpen(userData)).toMatchObject({ path: 'kept', job: { path: 'rebuilt' } })
    await expect.poll(() => readFileSync(join(dir, '.aleph', 'trash.org'), 'utf8')).toContain('A row let go elsewhere')
  } finally {
    await quitApp(app)
    rmSync(root, { recursive: true, force: true })
  }
})
