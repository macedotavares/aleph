// Removing a computer that published (docs/plans/n4-publish.md, 4.9 and 4.12,
// step 15): two computers of one person on one folder, the second approved by
// its five words as in N1's spec. The second publishes a node, the first edits
// one of its rows without publishing, then removes the second from Settings ›
// Identity. The Remove dialog counts what the second published, what matches
// the notes here and what changed, with the choice for the changed row; after
// Remove the node's page answers 200 and the first computer signed every block
// the instance holds.
//
// The identity is set up and the second computer approved through their
// channels (N1's `identity.spec.ts` walks those steps on screen); what is
// tested here is the dialog. The instance is the tests' own
// (`test-support/scratch-instance.ts`), started here and stopped by its pid.

import { expect, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { REQUEST_WORD_COUNT, present, type IdentityResult } from '@aleph/shared'
import { instanceClient } from '@aleph/shared/instance-api'
import { REMOVE } from '../src/lib/published-words.js'
import { startScratchInstance } from '../test-support/scratch-instance.js'
import { launchPeer, launchWith } from './workspace.js'

const STAMP = '[2026-12-20 Sun 10:00]'
const GARDEN = 'ae000000-0000-4000-a000-000000000001'
const FENCE = 'ae000000-0000-4000-a000-000000000003'
const FENCE_EDITED = 'Mend the fence before spring'
/** The page follows the folder every 5 seconds (`identity-ipc.ts`), and a change reaches the other computer within one more. */
const WITHIN_TICKS = 20_000

const block = (stars: string, title: string, id: string): string => `${stars} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

/** A node in the Library with three rows, every name invented. */
const GARDEN_ORG = [
  block('*', 'Root', '00000000-0000-0000-0000-000000000001'),
  block('**', 'Library', '00000000-0000-0000-0000-000000000002'),
  block('***', 'Garden plans', GARDEN),
  block('****', 'Sow the beans', 'ae000000-0000-4000-a000-000000000002'),
  block('****', 'Mend the fence', FENCE),
  block('****', 'Order seeds', 'ae000000-0000-4000-a000-000000000004'),
  block('**', 'Tags', '00000000-0000-0000-0000-000000000004'),
  block('**', 'Properties', '00000000-0000-0000-0000-000000000005'),
].join('')

/** A publishing channel's answer. */
type Answer<T = unknown> = { ok: true; value: T } | { ok: false; reason: string }

/** The first computer's identity, made through its channels with three words of the sheet checked. */
async function setUpIdentity(page: Page): Promise<void> {
  const done = await page.evaluate(async () => {
    const made = (await window.aleph.identityCreate(null)) as IdentityResult<{ words: string[] }>
    if (!made.ok) return made
    const asked = (await window.aleph.identityChallenge()) as IdentityResult<{ ask: number[] }>
    if (!asked.ok) return asked
    return window.aleph.identityConfirmSheet(asked.ask.map((n) => made.words[n - 1] ?? ''))
  })
  expect(done).toMatchObject({ ok: true })
}

/** The identity view's fields this spec reads. */
interface Seen {
  status?: string
  canShare?: boolean
  person?: string
  folderIdentity?: { person: string | null } | null
  request?: { words: string[] } | null
  devices?: Array<{ device: string; thisDevice: boolean }>
}

const seenOn = (page: Page): Promise<Seen> => page.evaluate(async () => (await window.aleph.identityState()) as Seen)

/**
 * The second computer asks to join once it has read the identity in the folder, and the first
 * approves it by the five words its request shows, as N1's spec does on screen.
 */
async function approveSecond(dir: string, first: Page, second: Page): Promise<void> {
  await expect.poll(async () => typeof (await seenOn(second)).folderIdentity?.person, { timeout: WITHIN_TICKS }).toBe('string')
  expect(await second.evaluate(() => window.aleph.identityAsk())).toMatchObject({ ok: true })
  const words = (await seenOn(second)).request?.words ?? []
  expect(words).toHaveLength(REQUEST_WORD_COUNT)
  const file = join(dir, '.aleph', 'identity', 'requests', `${present(words[0])}.json`)
  await expect.poll(() => existsSync(file), { timeout: WITHIN_TICKS }).toBe(true)
  expect(await first.evaluate((typed) => window.aleph.identityApprove(typed), words)).toMatchObject({ ok: true })
  await expect.poll(async () => (await seenOn(second)).canShare, { timeout: WITHIN_TICKS }).toBe(true)
}

/** Opens Settings on its Identity page. */
async function openIdentity(page: Page): Promise<void> {
  if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
}

test('removing a computer that published signs again what matches the notes here, publishes the changed row from here, and keeps the page up', async () => {
  test.setTimeout(240_000)
  const instance = await startScratchInstance({ registration: 'open' })
  const env = { ALEPH_IDENTITY: '1', ALEPH_INSTANCE: instance.domain }
  const ws = await launchWith(GARDEN_ORG, { env })
  try {
    await setUpIdentity(ws.page)
    const peer = await launchPeer(ws, { env })
    try {
      await approveSecond(ws.dir, ws.page, peer.page)

      // The second computer names the person, takes a handle and publishes the node: four blocks.
      const handle = `garden-${String(Date.now() % 100_000)}`
      expect(await peer.page.evaluate(() => window.aleph.identitySetName('Ana Lima'))).toMatchObject({ ok: true })
      expect(await peer.page.evaluate(([domain, name]) => window.aleph.publishedClaim(domain, name), [instance.domain, handle] as const)).toMatchObject({
        ok: true,
      })
      const sent = (await peer.page.evaluate((id) => window.aleph.publishedSend(id), GARDEN)) as Answer<{ address: string; sent: number }>
      expect(sent).toMatchObject({ ok: true, value: { sent: 4 } })
      const address = sent.ok ? sent.value.address : ''

      // The first computer edits a row without publishing, and finds the node changed against its public copy.
      await ws.page.evaluate(([id, content]) => window.aleph.invoke('update_block', { id, content, blockType: null }), [FENCE, FENCE_EDITED] as const)
      await expect
        .poll(async () => ((await ws.page.evaluate(() => window.aleph.publishedState())) as { changed: string[] }).changed, { timeout: WITHIN_TICKS })
        .toContain(GARDEN)

      await openIdentity(ws.page)
      await ws.page.getByRole('button', { name: /^Remove / }).click()
      const dialog = ws.page.locator('.confirm-dialog')
      const name = present(/^Remove (.+)\?$/.exec(await dialog.locator('.confirm-title').innerText())?.[1])
      const body = dialog.locator('.confirm-body')
      const changed = REMOVE.changed({ count: 1, titles: [FENCE_EDITED] })
      await expect(body).toContainText(REMOVE.published(name, 4, 3), { timeout: WITHIN_TICKS })
      await expect(body).toContainText(changed)
      await expect(body).toContainText(REMOVE.card)
      const choice = dialog.getByRole('radiogroup', { name: changed })
      await expect(choice.getByRole('radio')).toHaveText([REMOVE.publishMine, REMOVE.unpublish])
      await expect(choice.getByRole('radio', { name: REMOVE.publishMine })).toHaveAttribute('aria-checked', 'true')
      await expect(dialog.getByRole('button')).toContainText(['Cancel', 'Remove'])
      await dialog.getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(dialog).toHaveCount(0, { timeout: WITHIN_TICKS })

      // The page is up, and every block the instance holds for the person is signed by the first computer.
      const first = await seenOn(ws.page)
      const device = first.devices?.find((one) => one.thisDevice)?.device
      expect((await fetch(address)).status).toBe(200)
      const listed = await instanceClient({ origin: instance.origin }).listBlocks({ params: { author: present(first.person) }, query: { limit: '1000' } })
      expect(listed.ok).toBe(true)
      const blocks = listed.ok ? listed.value.blocks : []
      expect(blocks).toHaveLength(4)
      expect(new Set(blocks.map((one) => one.device))).toEqual(new Set([device]))
      expect(blocks.filter((one) => one.withheld === true)).toEqual([])
      const fence = await instanceClient({ origin: instance.origin }).readBlock({ params: { author: present(first.person), id: FENCE } })
      expect(fence.ok ? fence.value.block.content : null).toBe(FENCE_EDITED)
    } finally {
      await peer.close()
    }
  } finally {
    await ws.close()
    await instance.stop()
  }
})
