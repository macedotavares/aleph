// A shared node's gestures for the budgets (docs/plans/shared-node.md, step 10): the measured app joins a node a
// second app shares, a letter is typed each way in one of its rows, and the measured app shares a node of its own.
// They run last, after the relaunch, on an app started again with sharing on, so no gesture before them meets it.
// The second app is a scratch workspace of its own (`launchWith`), on the same build, and the relay a child process
// of `packages/relay`; both stop, by pid, before the run ends.

import { expect } from '@playwright/test'
import { generateNKeysBetween, present } from '@aleph/shared'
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

/**
 * "join a shared node", "a letter typed in a shared row", "another member's letter lands" and "share a node".
 * `dayId` is the run's day, where the measured app's own node is made.
 */
export async function measureSharedGestures(s: Session, step: Step, dayId: string): Promise<void> {
  let relay: Relay | null = null
  let other: Workspace | null = null
  try {
    relay = await startRelay()
    await s.restart(sharingEnv(relay))
    await makeIdentity(s.page)
    // Ana's app, on the run's build, shares "Trip plan".
    other = await launchWith(ANA_TREE, { env: sharingEnv(relay), checkChanges: false, ...(AUDIT_APP === undefined ? {} : { app: AUDIT_APP }) })
    const ana = other.page
    await makeIdentity(ana)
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
  } finally {
    await other?.close().catch(() => undefined)
    await relay?.stop()
  }
}
