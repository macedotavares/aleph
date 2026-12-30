// A shared node's gestures for the budgets (docs/plans/shared-node.md, step 10): the measured app joins a node a
// second app shares, a letter is typed each way in one of its rows, and the measured app shares a node of its own.
// Then it joins a second node of the other app's, of 1,000 rows, places it and takes it out of its outline
// (docs/plans/network-1-people.md, 1b.1, Cost).
// They run last, after the relaunch, on an app started again with sharing on, so no gesture before them meets it.
// The second app is a scratch workspace of its own (`launchWith`), on the same build, and the relay a child process
// of `packages/relay`; both stop, by pid, before the run ends.

import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import { HOME_BLOCK_ID, dayBlockId, generateNKeysBetween, nowDate, present, type ChildPlace, type SharingResult } from '@aleph/shared'
import { keyAfterLast } from '../test-support/in-app.js'
import { launchWith, type Workspace } from '../e2e/workspace.js'
import {
  ANA_TREE,
  BEA,
  FERRY,
  closeShare,
  fillJoin,
  joined,
  makeIdentity,
  rowEditor,
  rowText,
  selectIn,
  sharingEnv,
  shareTrip,
  startRelay,
  showTrip,
  takeHandle,
  type Relay,
} from '../e2e/shared-node-support.js'
import { invokeIn, openUrl, type Session } from './harness.js'

/** The run's build, which Ana's app runs too: `AUDIT_APP`, else the one `launchWith` takes. */
const AUDIT_APP = process.env['AUDIT_APP']

/** The gestures' `step`: a gesture measured, with its set-up before it, `prepare`, not. */
type Step = (name: string, act: () => Promise<void>, opts?: { prepare?: () => Promise<void> }) => Promise<void>

/** The measured app's own node, shared in "share a node": a row with two rows under it, made at the end of the run's day. */
async function makeOwnNode(s: Session, dayId: string): Promise<string> {
  const make = (content: string, parentId: string, position: string) =>
    invokeIn<{ block: { id: string } }>(s.page, 'create_block', { content, blockType: null, parentId, position })
  const node = (await make('Garden plan', dayId, await keyAfterLast(s.page, dayId))).block.id
  const [first, second] = generateNKeysBetween(null, null, 2)
  await make('Order the seeds', node, present(first))
  await make('Fix the gate', node, present(second))
  return node
}

/** The rows of the node that is placed and taken out. */
const PLACED_ROWS = 1000

/** A call of the sharing service's from a window: its channels are the bridge's own, outside `invoke`. */
function sharing<R>(page: Session['page'], method: 'sharingSetName' | 'sharingShare' | 'sharingInvite' | 'sharingJoin', arg: string): Promise<R> {
  return page.evaluate(([name, value]) => (Reflect.get(globalThis, 'aleph') as Record<typeof name, (given: string) => Promise<unknown>>)[name](value), [
    method,
    arg,
  ] as const) as Promise<R>
}

/** Ana's node of `PLACED_ROWS` rows, made on her Notebook and shared, with a link that invites to it. */
async function shareBigNode(ana: Session['page']): Promise<{ node: string; link: string }> {
  const position = await keyAfterLast(ana, HOME_BLOCK_ID)
  const made = await invokeIn<{ block: { id: string } }>(ana, 'create_block', { content: 'Reading list', blockType: null, parentId: HOME_BLOCK_ID, position })
  const node = made.block.id
  const text = Array.from({ length: PLACED_ROWS }, (_, i) => `Book ${String(i + 1)}`).join('\n')
  await invokeIn(ana, 'paste_rows', { request: { target: { kind: 'end', parentId: node }, payload: null, text } })
  expect(await sharing<SharingResult>(ana, 'sharingShare', node)).toMatchObject({ ok: true })
  let link = ''
  // An invitation is made once the relay holds the node's room.
  await expect
    .poll(
      async () => {
        const invited = await sharing<SharingResult<{ link: string }>>(ana, 'sharingInvite', node)
        if (invited.ok) link = invited.link
        return invited.ok
      },
      { timeout: 120_000 },
    )
    .toBe(true)
  return { node, link }
}

/**
 * "place a shared node of 1,000 rows" and "take a shared node of 1,000 rows out": Ana's big node, joined and taken
 * off today's page, where a link's node lands, is placed under the run's day and taken out again, each by the channel
 * the window's gesture calls.
 */
async function measurePlacing(s: Session, ana: Session['page'], step: Step, dayId: string): Promise<void> {
  const { node, link } = await shareBigNode(ana)
  expect(await sharing<SharingResult>(s.page, 'sharingSetName', BEA)).toMatchObject({ ok: true })
  expect(await sharing<SharingResult>(s.page, 'sharingJoin', link)).toMatchObject({ ok: true })
  const at = nowDate()
  const today = dayBlockId(at.getFullYear(), at.getMonth() + 1, at.getDate())
  let landed = ''
  await expect
    .poll(
      async () => {
        const places = await invokeIn<ChildPlace[]>(s.page, 'child_places', { parentId: today })
        landed = places.find((p) => p.blockId === node)?.placementId ?? ''
        return landed
      },
      { timeout: 180_000 },
    )
    .not.toBe('')
  // The join's own later work ends before the place a link's node lands in is taken away.
  await s.quiet()
  await invokeIn(s.page, 'delete_rendering', { placementId: landed })
  await s.quiet()

  const placementId = randomUUID()
  const position = await keyAfterLast(s.page, dayId)
  await step('place a shared node of 1,000 rows', () =>
    invokeIn(s.page, 'create_placement', { blockId: node, parentId: dayId, position, isReference: false, placementId }),
  )
  await step('take a shared node of 1,000 rows out', () => invokeIn(s.page, 'delete_rendering', { placementId }))
}

/**
 * "join a shared node", "a letter typed in a shared row", "another member's letter lands", "share a node", "place a
 * shared node of 1,000 rows" and "take a shared node of 1,000 rows out". `dayId` is the run's day, where the measured
 * app's own node is made and the big node is placed.
 */
export async function measureSharedGestures(s: Session, step: Step, dayId: string): Promise<void> {
  let relay: Relay | null = null
  let other: Workspace | null = null
  try {
    relay = await startRelay()
    await s.restart(sharingEnv(relay))
    await makeIdentity(s.page)
    // Since 1a.4 a first share asks where the person's handle lives, so each app claims one first, as the e2e specs do.
    await takeHandle(s.page, relay, 'bea')
    // Ana's app, on the run's build, shares "Trip plan".
    other = await launchWith(ANA_TREE, { env: sharingEnv(relay), checkChanges: false, ...(AUDIT_APP === undefined ? {} : { app: AUDIT_APP }) })
    const ana = other.page
    await makeIdentity(ana)
    await takeHandle(ana, relay, 'ana')
    const link = await shareTrip(ana)
    await closeShare(ana)
    await s.quiet()

    await step(
      'join a shared node',
      () =>
        s.page
          .locator('.confirm-dialog')
          .getByRole('button', { name: 'Join', exact: true })
          .click()
          .then(() => joined(s.page)),
      {
        prepare: () => fillJoin(s.page, link, BEA),
      },
    )

    // Both carets in the ferry's row: the measured app's at its end, Ana's at its start.
    await showTrip(ana)
    await selectIn(ana, FERRY, 0)
    await step('a letter typed in a shared row', () => s.page.keyboard.type('x'), {
      prepare: async () => {
        await rowEditor(s.page, FERRY).click()
        await s.page.keyboard.press('End')
      },
    })
    await step("another member's letter lands", async () => {
      await ana.keyboard.type('y')
      await expect.poll(() => rowText(s.page, FERRY), { intervals: [10] }).toMatch(/^y/)
    })

    const own = await makeOwnNode(s, dayId)
    await step(
      'share a node',
      async () => {
        await s.page.locator('.confirm-dialog').getByRole('button', { name: 'Copy invitation link' }).click()
        await expect(s.page.getByText('Invitation link copied')).toBeVisible({ timeout: 60_000 })
      },
      {
        prepare: async () => {
          await openUrl(s, `aleph://id/${dayId}`)
          await s.page.locator(`.outline-item-row[data-row-block-id="${own}"] .block-editor-input`).first().click({ button: 'right' })
          await s.page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
          await expect(s.page.locator('.confirm-dialog .confirm-title')).toHaveText('Share Garden plan')
        },
      },
    )
    await closeShare(s.page).catch(() => undefined)

    await measurePlacing(s, ana, step, dayId)
  } finally {
    await other?.close().catch(() => undefined)
    await relay?.stop()
  }
}
