// What the specs that share with a person by handle stand on (docs/plans/network-1-people.md,
// 1a.5 to 1e): an instance that gives handles and runs the relay, the copies a test opens on it, and the
// Share window's and Network's own parts. Every name is invented.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { REQUEST_WORD_COUNT, present } from '@aleph/shared'
import { BEA, sharingEnv, showTrip, startRelay, tripRow, type Relay } from './shared-node-support.js'
import { launchWith, type Peer, type Workspace } from './workspace.js'

export const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
export const buttonOf = (page: Page, name: string): Locator => dialogOf(page).getByRole('button', { name, exact: true })
/** `name`'s line in the Share window. */
export const member = (page: Page, name: string): Locator => dialogOf(page).locator('.share-person', { hasText: name })
export const group = (page: Page, name: string): Locator => page.getByRole('region', { name, exact: true })
export const countOf = (page: Page): Locator => page.locator('.network-count')

export interface Stand {
  open: (org: string) => Promise<Workspace>
  /** The instance, which gives handles, keeps the inboxes and runs the relay. */
  relay: Relay
}

/** Runs `body` with an instance, its relay and the copies it opens, and stops them all after. */
export async function withStand(body: (stand: Stand) => Promise<void>): Promise<void> {
  const relay = await startRelay()
  const opened: Workspace[] = []
  try {
    await body({
      relay,
      open: async (org) => {
        const ws = await launchWith(org, { env: sharingEnv(relay) })
        opened.push(ws)
        return ws
      },
    })
  } finally {
    for (const ws of opened) await ws.close().catch(() => undefined)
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

/** The page follows the folder every 5 seconds (`identity-ipc.ts`), and a change reaches the other computer within one more. */
export const WITHIN_A_TICK = 10_000

/** Opens Settings on its Identity page. */
export async function openIdentity(page: Page): Promise<void> {
  if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
}

/** The folder of requests in the workspace's identity folder, which any computer on it can write to. */
export const requestsOf = (ws: Workspace): string => join(ws.dir, '.aleph', 'identity', 'requests')

/**
 * The second computer asks to join: its page shows the five words, and the
 * request is in the folder under the first word. With a passphrase key store it
 * chooses `passphrase` on the way. The five words, in order.
 */
export async function asks(ws: Workspace, peer: Peer, passphrase?: string): Promise<string[]> {
  await peer.page.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click({ timeout: WITHIN_A_TICK })
  if (passphrase !== undefined) {
    await dialogOf(peer.page).getByLabel('Passphrase', { exact: true }).fill(passphrase)
    await dialogOf(peer.page).getByLabel('Type it again', { exact: true }).fill(passphrase)
    await dialogOf(peer.page).getByRole('button', { name: 'Continue', exact: true }).click()
  }
  await expect(peer.page.locator('.identity-words')).toBeVisible()
  const shown = (await peer.page.locator('.identity-words').innerText()).trim().split(/\s+/)
  expect(shown).toHaveLength(REQUEST_WORD_COUNT)
  for (const word of shown) expect(word).toMatch(/^[a-z]+$/)
  await expect.poll(() => existsSync(join(requestsOf(ws), `${present(shown[0])}.json`)), { timeout: WITHIN_A_TICK }).toBe(true)
  return shown
}

/** Settings › Identity on `holder`, the "Approve a computer…" dialog open, and its field. */
export async function openApprove(holder: Page): Promise<Locator> {
  await openIdentity(holder)
  await holder.getByRole('button', { name: 'Approve a computer…', exact: true }).click()
  await expect(dialogOf(holder).locator('.confirm-title')).toHaveText('Approve a computer')
  return dialogOf(holder).getByLabel('Words on the other computer', { exact: true })
}

/** A computer that holds the key approves another by its five words: opens Settings › Identity, chooses "Approve a computer…", types them and confirms. */
export async function approveByWords(holder: Page, words: readonly string[]): Promise<void> {
  const field = await openApprove(holder)
  await field.fill(words.join(' '))
  await dialogOf(holder).getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(dialogOf(holder)).toHaveCount(0)
}
