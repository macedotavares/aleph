// What the network prototype's specs share (docs/plans/network.md): the copies
// `network-support.ts` opens, closed again whatever happens, and the gestures
// a person makes in them. The steps that only set a flow up go through the
// bridge, so each spec clicks what it is about. Every name is invented.

import { expect, type Locator, type Page } from '@playwright/test'
import type { NetworkAction, NetworkAnswer, NodeAudience, PublicKeyHex } from '@aleph/shared'
import { openNetwork, type Network, type Person } from './network-support.js'

export const WALKS = '7c000000-0000-4000-8000-000000000016'

/** Runs `flow` with Alice, Bob and Carla's copies, the first `count` of them, on an instance of their own. */
export async function withPeople(count: 2 | 3, flow: (alice: Person, bob: Person, carla: Person, net: Network) => Promise<void>): Promise<void> {
  const net = await openNetwork({ hidden: true, count })
  try {
    const [alice, bob, carla = bob] = net.people
    if (alice === undefined || bob === undefined || carla === undefined) throw new Error('A copy did not open')
    await flow(alice, bob, carla, net)
  } finally {
    await net.stop()
  }
}

export const act = (person: Person, action: NetworkAction): Promise<NetworkAnswer> =>
  person.page.evaluate((asked) => window.aleph.sharingNetwork(asked), action)

/** A section of the sidebar, opened. */
export const section = (person: Person, name: string): Promise<void> => person.page.locator('.sidebar-item', { hasText: name }).first().click()

export const view = (person: Person): Locator => person.page.locator('.network-view')
export const dialog = (person: Person): Locator => person.page.locator('.confirm-dialog').last()
export const button = (within: Page | Locator, name: string): Locator => within.getByRole('button', { name, exact: true })
export const request = (person: Person, node: string): Locator => person.page.locator('.network-request', { hasText: node })
/** A row of the outline by its words, as a page or a list shows it; never the sidebar's. */
export const row = (person: Person, words: string): Locator => person.page.locator('.app-main .outline-item-row', { hasText: words }).first()
export const words = (person: Person, holding: string): Locator => row(person, holding).locator('.block-editor-input').first()

/** A node in one of Network's lists: its row, with whose it is and when over it. */
export const entry = (person: Person, node: string): Locator => person.page.locator('.network-outline .references-entry', { hasText: node })
/** The row itself. */
export const listed = (person: Person, node: string): Locator => entry(person, node).locator('.outline-item-row').first()

/** Opens a node from its row in Network's list, by its bullet. */
export async function openListed(person: Person, node: string): Promise<void> {
  await section(person, 'Network')
  await listed(person, node).locator('.outline-item-bullet').click()
}

/** By me's Share… over a node's row: the Share window, where its owner reads who has it. */
export async function shareListed(person: Person, node: string): Promise<void> {
  await section(person, 'Network')
  await button(entry(person, node), 'Share…').click()
  await expect(dialog(person)).toBeVisible()
}

/** Move to… from the menu a right-click on `on` opens, and picks the node named `under`. */
export async function moveTo(person: Person, on: Locator, under: string): Promise<void> {
  await on.click({ button: 'right' })
  await person.page.getByText('Move to…', { exact: true }).first().click()
  await person.page.keyboard.type(under)
  await person.page
    .getByRole('button', { name: new RegExp(`^${under}`, 'u') })
    .first()
    .click()
}

/** The person behind a handle, as Share… finds them. */
export async function find(by: Person, handle: string): Promise<PublicKeyHex> {
  const found = await act(by, { do: 'find', typed: handle })
  if (!found.ok || found.person === undefined) throw new Error(`${handle} was not found`)
  return found.person.person
}

/** Shares `node` with whoever has `handle`, and answers their key. */
export async function shareWith(by: Person, node: string, handle: string): Promise<PublicKeyHex> {
  const person = await find(by, handle)
  await by.page.evaluate((id) => window.aleph.sharingShare(id), node)
  expect(await act(by, { do: 'share', node, person, role: 'edit' })).toMatchObject({ ok: true })
  return person
}

/** Opens a node to a wider audience, and releases it when that is everyone. */
export async function openTo(by: Person, node: string, audience: NodeAudience): Promise<void> {
  await by.page.evaluate((id) => window.aleph.sharingShare(id), node)
  expect(await act(by, { do: 'audience', node, audience, keep: false })).toMatchObject({ ok: true })
  if (audience === 'everyone') expect(await by.page.evaluate((id) => window.aleph.publishedSend(id), node)).toMatchObject({ ok: true })
}

/** A node's link, as Copy link gives it. */
export async function linkTo(by: Person, node: string): Promise<string> {
  const answer = await act(by, { do: 'link', node })
  if (!answer.ok || answer.link === undefined) throw new Error('The node has no link')
  return answer.link
}

/** Share… from a row's menu. */
export async function openShare(person: Person, node: string): Promise<void> {
  await row(person, node).click({ button: 'right' })
  await person.page.getByText('Share…', { exact: true }).first().click()
  await expect(dialog(person)).toBeVisible()
}

/**
 * The key that takes the caret to the end of a short row, as a person presses it: on a Mac, Playwright turns End into
 * "scroll to the end of the page" and the caret stays where the click put it, mid-row, so a Mac takes ⌘→.
 */
const LINE_END = process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'

/** Types at the end of a row. */
export async function typeAfter(person: Person, holding: string, typed: string): Promise<void> {
  await words(person, holding).click()
  await person.page.keyboard.press(LINE_END)
  await person.page.keyboard.type(typed)
}

/** Pastes `text` where the caret is, or on the page with none, as ⌘V does, without the system clipboard. */
export async function paste({ page }: Pick<Person, 'page'>, text: string): Promise<void> {
  await page.evaluate((pasted) => {
    const data = new DataTransfer()
    data.setData('text/plain', pasted)
    ;(document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
}

/** An empty row after the row of the Notebook holding `after`, the caret in it. */
export async function emptyRow(person: Person, after: string): Promise<void> {
  await section(person, 'Notebook')
  await words(person, after).click()
  await person.page.keyboard.press(LINE_END)
  await person.page.keyboard.press('Enter')
  await expect(person.page.locator('.block-editor-input:focus')).toHaveText(/^\u200b?$/u)
}

/** Follows whoever has `handle`: Public asks for the first person itself. */
export async function follow(person: Person, handle: string): Promise<void> {
  await section(person, 'Network')
  await person.page.getByRole('radio', { name: 'Public' }).click()
  await person.page.locator('.network-follow input').fill(handle)
  await person.page.keyboard.press('Enter')
}

/** The person's window made `width` wide. */
export const narrow = (person: Person, width: number): Promise<void> =>
  person.app.evaluate(({ BrowserWindow }, w) => {
    const window = BrowserWindow.getAllWindows()[0]
    window?.setSize(w, window.getSize()[1] ?? 800)
  }, width)

/**
 * The rows on screen, and the page's title, whose text gives up room to what stands after it, each with what that is. An
 * icon or a count may stand there, in a column of its own; words never do, since they take their width from every line of the text.
 */
export function squeezedRows({ page }: Pick<Person, 'page'>): Promise<string[]> {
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
