// What the specs that share with a person by handle stand on (docs/plans/network-1-people.md,
// 1a.5 to 1e): a relay, an instance that gives handles, the copies a test opens on both, and the
// Share window's and Network's own parts. Every name is invented.

import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { BEA, sharingEnv, showTrip, startRelay, tripRow, type Relay } from './shared-node-support.js'
import { launchWith, type Workspace } from './workspace.js'

export const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
export const buttonOf = (page: Page, name: string): Locator => dialogOf(page).getByRole('button', { name, exact: true })
/** `name`'s line in the Share window. */
export const member = (page: Page, name: string): Locator => dialogOf(page).locator('.share-person', { hasText: name })
export const group = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true })
export const countOf = (page: Page): Locator => page.locator('.network-count')

export interface Stand {
  relay: Relay
  instance: ScratchInstance
  open: (org: string) => Promise<Workspace>
}

/** Runs `body` with a relay, an instance and the copies it opens, and stops them all after. */
export async function withStand(body: (stand: Stand) => Promise<void>): Promise<void> {
  const relay = await startRelay()
  const instance = await startScratchInstance({ registration: 'open' })
  const opened: Workspace[] = []
  try {
    await body({
      relay,
      instance,
      open: async (org) => {
        const ws = await launchWith(org, { env: sharingEnv(relay, instance.domain) })
        opened.push(ws)
        return ws
      },
    })
  } finally {
    for (const ws of opened) await ws.close().catch(() => undefined)
    await instance.stop()
    await relay.stop()
  }
}

/** Share… on a node of `page`'s own, which walks the handle's set-up the first time. */
export async function firstShare(page: Page, row: Locator, title: string, name: string, handle: string): Promise<void> {
  await row.locator('.block-editor-input').first().click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Where do you want your handle?')
  await buttonOf(page, 'Continue').click()
  await dialogOf(page).getByLabel('Handle', { exact: true }).fill(handle)
  await dialogOf(page).getByLabel('Name', { exact: true }).fill(name)
  await buttonOf(page, 'Claim handle').click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText(`Share ${title}`, { timeout: 15_000 })
}

/** Opens Ana's Share window on the node, gives Bea `role`, and presses Share. */
export async function give(a: Page, role: 'Can edit' | 'Can view'): Promise<void> {
  await showTrip(a)
  await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
  await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  const choice = dialogOf(a).getByLabel(`What ${BEA} can do`, { exact: true })
  await expect(buttonOf(a, 'Done')).toBeEnabled()
  await choice.selectOption(role)
  await buttonOf(a, 'Share').click()
  await expect(dialogOf(a)).toHaveCount(0)
  await expect(a.getByText(`${BEA} ${role === 'Can edit' ? 'can edit' : 'can view'} this node now`)).toBeVisible()
}

/**
 * The rows on screen, and the page's title, whose text gives up room to what stands after it, each with what that is. An
 * icon or a count may stand there, in a column of its own; words never do, since they take their width from every line of the text.
 */
export function squeezedRows(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    /** Two columns: a mark's, and the reference count's. */
    const COLUMNS = 64
    const out: string[] = []
    for (const row of document.querySelectorAll<HTMLElement>('.app-main .outline-item-row')) {
      const cell = row.querySelector<HTMLElement>(':scope > .block-title-cell')
      if (cell === null || row.getClientRects().length === 0) continue
      const after = [...row.children].filter(
        (el): el is HTMLElement => el instanceof HTMLElement && (cell.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      )
      const beside = after.filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().left >= cell.getBoundingClientRect().right - 1)
      const words = beside.map((el) => el.innerText.trim()).filter((text) => /\p{L}/u.test(text))
      const taken = Math.round(row.getBoundingClientRect().right - cell.getBoundingClientRect().right)
      const name = cell.innerText.trim().slice(0, 40)
      if (words.length > 0) out.push(`${name}: “${words.join(' ')}” beside it`)
      else if (taken > COLUMNS) out.push(`${name}: ${String(taken)} px of its row`)
    }
    for (const title of document.querySelectorAll<HTMLElement>('.app-main .hoist-title-wrapper .hoist-title')) {
      const end = title.getBoundingClientRect().right
      const beside = [...(title.closest('.hoist-title-wrapper')?.querySelectorAll('button, .chip') ?? [])].filter(
        (el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0 && el.getBoundingClientRect().left >= end - 1,
      )
      const words = beside.map((el) => el.innerText.trim()).filter((text) => /\p{L}/u.test(text))
      if (words.length > 0) out.push(`the title ${title.innerText.trim().slice(0, 40)}: “${words.join(' ')}” beside it`)
    }
    return out
  })
}

/** Three windows side by side on a laptop: each about this wide. */
export const NARROW = 640

/** `ws`'s window, `width` px wide. */
export async function widen(ws: Pick<Workspace, 'app'>, width: number): Promise<void> {
  await ws.app.evaluate(({ BrowserWindow }, w) => {
    const window = BrowserWindow.getAllWindows()[0]
    window?.setSize(w, window.getSize()[1] ?? 800)
  }, width)
}
