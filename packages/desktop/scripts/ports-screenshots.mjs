// Screenshots of an unpacked build on the platform the Ports workflow runs it
// on (.github/workflows/ports.yml, its `screenshots` input): the Welcome
// screen, a new workspace's today and the Notebook (its tips, no one's notes) and
// Settings, and on Windows the whole screen with the window maximized, its
// controls and all, light and dark.
//
//   node scripts/ports-screenshots.mjs <the app's executable> <out folder>

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const [, , appPath, outArg] = process.argv
if (!appPath || !outArg) throw new Error('usage: ports-screenshots.mjs <app> <out>')
const out = resolve(outArg)
mkdirSync(out, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'aleph-shots-'))
const userData = join(root, 'userdata')
mkdirSync(userData)

const os = process.platform === 'win32' ? 'windows' : process.platform
const shot = name => join(out, `aleph-${os}-${name}.png`)

/** The whole primary screen, by PowerShell: what Playwright's page screenshot leaves out, the window's frame. */
function captureScreen(path) {
  if (process.platform !== 'win32') return
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
    '$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
    '$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height',
    '$g = [System.Drawing.Graphics]::FromImage($bmp)',
    '$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)',
    `$bmp.Save('${path}', [System.Drawing.Imaging.ImageFormat]::Png)`,
  ].join('; ')
  execFileSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit' })
}

const app = await electron.launch({
  executablePath: resolve(appPath),
  args: [`--user-data-dir=${userData}`, '--force-device-scale-factor=2'],
  env: { ...process.env, ALEPH_BACKGROUND: '0' },
})
let page
try {
  page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1280, height: 800 })
  })
  await page.waitForSelector('.workspace-setup-title', { timeout: 60_000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shot('welcome') })

  // The Save dialog answers with a folder of the run's own.
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, join(root, 'Notes'))
  await page.locator('.workspace-setup-btn', { hasText: 'Create new workspace' }).click()
  await page.waitForSelector('.sidebar-item-label', { timeout: 60_000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shot('today') })

  await page.locator('.sidebar-item-label', { hasText: /^Notebook$/ }).first().click()
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shot('home') })

  // Settings: its window's controls in the system's look (design-system D143).
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.waitForSelector('.settings-pane', { timeout: 10_000 })
  await page.waitForTimeout(1000)
  await page.screenshot({ path: shot('settings') })
  await page.getByRole('button', { name: 'Close settings' }).click()
  await page.waitForTimeout(500)

  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.maximize()
    window.moveTop()
    window.focus()
  })
  await page.waitForTimeout(2000)
  captureScreen(shot('desktop'))

  // Dark: the window's controls take the theme with the page (`windowControls`).
  await app.evaluate(({ nativeTheme }) => {
    nativeTheme.themeSource = 'dark'
  })
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await page.waitForTimeout(1500)
  captureScreen(shot('desktop-dark'))
} catch (error) {
  writeFileSync(join(out, 'error.txt'), String(error?.stack ?? error))
  if (page) await page.screenshot({ path: shot('error') }).catch(() => {})
  captureScreen(shot('error-desktop'))
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  rmSync(root, { recursive: true, force: true })
}
