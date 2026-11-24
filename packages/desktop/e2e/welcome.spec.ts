// The Welcome screen and the first workspace's tips in the guide's words
// (docs/plans/copy-rewrite.md, section 1; docs/voice-and-words.md), and a
// workspace error shown as the main process wrote it, without the bridge's
// prefix ("Error invoking remote method …: AppError: InvalidInput: ").
//
// Each test starts the app with a user-data folder of its own and no
// workspace open, as a new Mac does: the setup screen is what it shows.

import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { APP, gotoSection, HIDDEN_WINDOW } from './workspace.js'

const rowText = (page: Page, text: string) =>
  page.locator('.app-main .outline-item-row .block-editor-input', { hasText: new RegExp(`^${text}$`) })

async function launchSetup(config: object | null): Promise<{ app: ElectronApplication; page: Page; root: string }> {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'aleph-e2e-welcome-')))
  const userData = join(root, 'userdata')
  mkdirSync(userData)
  if (config !== null) writeFileSync(join(userData, 'config.json'), JSON.stringify(config), 'utf8')
  const app = await electron.launch({
    executablePath: APP,
    args: [`--user-data-dir=${userData}`],
    env: { ...process.env, ALEPH_BACKGROUND: HIDDEN_WINDOW } as Record<string, string>,
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.workspace-setup-title', { timeout: 30_000 })
  return { app, page, root }
}

test('the Welcome screen says what a workspace is, and the first one starts with the tips', async () => {
  const { app, page, root } = await launchSetup(null)
  try {
    await expect(page.locator('.workspace-setup-title')).toHaveText('Welcome to Aleph')
    await expect(page.locator('.workspace-setup-sub')).toHaveText(
      'Your workspace is a folder on your disk. Aleph keeps your notes in it as plain-text .org files, with your attachments beside them. Put it anywhere, including a synced folder such as iCloud Drive or Dropbox.',
    )
    await expect(page.locator('.workspace-setup-btn-sub')).toHaveText([
      'Choose its name and where its folder goes',
      'Choose a workspace folder you already have',
    ])

    // The Save dialog answers with a folder in the test's own directory.
    const target = join(root, 'Notes')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, target)
    await page.locator('.workspace-setup-btn', { hasText: 'Create new workspace' }).click()

    // The window starts over on the new workspace, on today's page.
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await expect(rowText(page, 'This is today’s page. What you write here belongs to the day.')).toHaveCount(1)
    await gotoSection(page, 'Home')
    await expect(rowText(page, 'This node is tagged idea')).toHaveCount(1)
  } finally {
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})

test('a missing workspace says where Aleph looked, and a folder that isn’t one says so in a sentence', async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'aleph-e2e-welcome-cfg-')))
  const gone = join(root, 'gone')
  const plain = join(root, 'plain')
  mkdirSync(plain)
  const { app, page, root: own } = await launchSetup({ workspaceDir: gone, recentWorkspaces: [gone, plain] })
  try {
    await expect(page.locator('.workspace-setup-title')).toHaveText('Can’t find the workspace')
    await expect(page.locator('.workspace-setup-sub')).toHaveText(
      `Aleph can’t find the workspace at ${gone}. Find its folder, or create a new workspace.`,
    )

    // A recent folder with no home.org: the open refuses it, and the screen
    // shows the main process's sentence alone.
    await page.locator('.workspace-setup-recents .recent-workspace-main', { hasText: 'plain' }).click()
    await expect(page.locator('.workspace-setup-error')).toHaveText(
      'This folder holds no home.org, so it isn’t an Aleph workspace. Choose a folder Aleph made, or create a new workspace.',
    )
  } finally {
    await app.close().catch(() => {})
    rmSync(own, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
  }
})
