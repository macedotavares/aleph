// Settings holds only what you can change, and every fact is in About
// (backlog #2299). Each page but About is walked in the running app, in the
// states that have nothing to act on yet (nothing unused to clean up, no map
// kept, no identity): every row on it holds a control. About lists the facts
// that moved: the devices, the files' time zone, search by meaning, the
// attachments and the keys that can't be changed. Screenshots at the pane's
// narrowest width, 520 px, in both themes. A source check holds the same
// rule (`settings-layout.test.ts`).

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const CONTROLS = 'button, input, textarea, select, [role="switch"], [role="slider"], [role="radio"]'

/** A port nothing listens on: the switch that lets AI apps connect never takes the running app's. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => {
        resolve(typeof address === 'object' && address !== null ? address.port : 0)
      })
    })
  })
}

test('every Settings page but About holds only rows you can act on, and About holds the facts', async () => {
  // A stand-in for Claude Desktop's folder, never the real one, so Connections draws its row.
  const claude = mkdtempSync(join(tmpdir(), 'aleph-e2e-claude-'))
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, {
    env: { ALEPH_IDENTITY: '1', ALEPH_API_PORT: String(await freePort()), ALEPH_CLAUDE_DESKTOP_DIR: claude },
  })
  const { page } = ws
  const shots = process.env['E2E_SHOTS'] ?? test.info().outputDir
  mkdirSync(shots, { recursive: true })
  try {
    // A reading of where you are that fails, so nothing is looked up.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setGeolocationOverride', {})
    await page.keyboard.press('ControlOrMeta+,')
    const pane = page.locator('.settings-pane')
    await expect(pane).toBeVisible()
    const rail = pane.locator('.settings-pane-nav .sidebar-item')
    const names = await rail.locator('.sidebar-item-label').allTextContents()
    expect(names).toEqual(expect.arrayContaining(['Workspace', 'Storage', 'Places', 'Shortcuts', 'Connections', 'Identity', 'About']))
    const open = async (name: string) => {
      await rail.filter({ hasText: name }).click()
      await expect(pane.locator('.settings-pane-title')).toHaveText(name)
      await expect(pane.locator('.settings-item').first()).toBeVisible()
    }
    const without = () =>
      pane
        .locator('.settings-item')
        .evaluateAll((rows, controls) => rows.filter((row) => row.querySelector(controls) === null).map((row) => row.textContent), CONTROLS)
    for (const name of names.filter((n) => n !== 'About')) {
      await open(name)
      if (name === 'Connections') {
        await page.getByRole('switch', { name: 'Let AI apps connect' }).click()
        await expect(pane.locator('.settings-item', { hasText: 'Claude Desktop' }).first()).toBeVisible()
      }
      if (name === 'Places') {
        await page.getByLabel('Record where notes are made').click()
        await expect(page.getByRole('button', { name: 'Open location settings' })).toBeVisible()
        // The warning grew in a fold, and its wash is its own edge: no rule across the top of the row under it.
        await expect(page.locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: 'How finely' }) })).toHaveCSS(
          'border-top-color',
          'rgba(0, 0, 0, 0)',
        )
        await expect(page.locator('.settings-item', { hasText: 'Kept on this computer' }).getByRole('button')).toBeDisabled()
      }
      if (name === 'Storage') await expect(page.getByRole('button', { name: 'Clean up…' })).toBeDisabled()
      expect(await without(), name).toEqual([])
    }

    await open('About')
    for (const title of ['Time zone', 'Search by meaning', 'Attachments', 'Fixed shortcuts', 'Devices']) {
      await expect(pane.getByRole('region', { name: title, exact: true }), title).toBeVisible()
    }
    await expect(page.getByTestId('workspace-time-zone')).toHaveText(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone))
    await expect(pane.getByRole('region', { name: 'Attachments' })).toContainText('In the workspace folder0 files')
    await expect(pane.getByRole('region', { name: 'Fixed shortcuts' }).locator('.settings-item')).toHaveText([/^Settings/, /^Select all/])

    await pane.evaluate((el) => {
      ;(el as HTMLElement).style.width = '520px'
      ;(el as HTMLElement).style.height = '760px'
    })
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      for (const name of ['About', 'Workspace', 'Storage', 'Places']) {
        await open(name)
        await page.waitForTimeout(250)
        await pane.screenshot({ path: join(shots, `2299-${name.toLowerCase()}-520-${theme}.png`) })
        if (name === 'About') {
          await pane.locator('.settings-pane-content').evaluate((el) => {
            el.scrollTop = el.scrollHeight
          })
          await page.waitForTimeout(250)
          await pane.screenshot({ path: join(shots, `2299-about-foot-520-${theme}.png`) })
        }
      }
    }
  } finally {
    await ws.close()
    rmSync(claude, { recursive: true, force: true })
  }
})
