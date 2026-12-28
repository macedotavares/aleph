// Sharing a node with people, as the prototype has it (docs/plans/network.md,
// docs/plans/network-1-people.md): asking, the answers, what the sender
// reads, and being removed. `pnpm check:network` runs it.

import { expect, test } from '@playwright/test'
import {
  act,
  button,
  dialog,
  listed,
  moveTo,
  openListed,
  openShare,
  request,
  row,
  section,
  shareListed,
  shareWith,
  typeAfter,
  view,
  WALKS,
  withPeople,
  words,
} from './network-acts.js'
import { FERMENT } from './network-support.js'

test('Alice shares a node by handle, Bob accepts, and each reads what the other types', async () => {
  await withPeople(2, async (alice, bob) => {
    await section(alice, 'Notebook')
    await openShare(alice, 'Notes on fermentation')
    await dialog(alice).locator('input').first().fill('@bob')
    await alice.page.keyboard.press('Enter')
    await expect(alice.page.locator('.share-found')).toContainText('Bob Tan')
    await button(dialog(alice), 'Share').click()
    await expect(alice.page.locator('.share-person', { hasText: 'Bob Tan' })).toContainText('hasn’t accepted yet')
    await button(dialog(alice), 'Done').click()

    await expect(bob.page.locator('.network-count')).toHaveText('1')
    await section(bob, 'Network')
    await button(request(bob, 'Notes on fermentation'), 'Accept').click()
    await typeAfter(bob, 'Salt', ', or three in summer')

    // By me's row names nobody: the Share window says who has the node.
    await shareListed(alice, 'Notes on fermentation')
    await expect(view(alice)).not.toContainText('Bob Tan')
    await expect(alice.page.locator('.share-person', { hasText: 'Bob Tan' })).not.toContainText('hasn’t accepted yet')
    await button(dialog(alice), 'Done').click()
    await openListed(alice, 'Notes on fermentation')
    await expect(words(alice, 'Salt')).toContainText('by weight, or three in summer')
    await typeAfter(alice, 'Kimchi', ', live')
    await expect(words(bob, 'Kimchi')).toContainText('Kimchi, live')
  })
})

test('a request puts a dot on the button of a hidden sidebar, until the sidebar is opened', async () => {
  await withPeople(2, async (alice, bob) => {
    const dot = bob.page.locator('.titlebar-dot')
    await bob.page.getByRole('button', { name: 'Hide sidebar' }).click()
    await expect(dot).toHaveCount(0)
    await shareWith(alice, FERMENT, '@bob')
    await expect(dot).toHaveCount(1)
    await bob.page.getByRole('button', { name: /Show sidebar/ }).click()
    await expect(bob.page.locator('.network-count')).toHaveText('1')
    await expect(dot).toHaveCount(0)
    await bob.page.getByRole('button', { name: 'Hide sidebar' }).click()
    await expect(bob.page.getByRole('button', { name: /Show sidebar/ })).toBeVisible()
    await expect(dot).toHaveCount(0)
  })
})

test('Alice reads the same after a decline and after a block, a decline lasts, and Unblock brings the request back', async () => {
  await withPeople(2, async (alice, bob) => {
    await shareWith(alice, FERMENT, '@bob')
    await shareWith(alice, WALKS, '@bob')
    /** Whether the Share window of `node` still reads that Bob hasn't accepted it. */
    const waits = async (node: string, waiting: boolean): Promise<void> => {
      await shareListed(alice, node)
      const bobs = alice.page.locator('.share-person', { hasText: 'Bob Tan' })
      await expect(bobs).toBeVisible()
      if (waiting) await expect(bobs).toContainText('hasn’t accepted yet')
      else await expect(bobs).not.toContainText('hasn’t accepted yet')
      await button(dialog(alice), 'Done').click()
    }
    await waits('Notes on fermentation', true)
    await waits('Walks to take', true)

    await section(bob, 'Network')
    await button(request(bob, 'Walks to take'), 'Decline').click()
    await expect(request(bob, 'Walks to take')).toHaveCount(0)
    // The line to the relay drops and comes back, as it does after a restart.
    await bob.page.reload()
    await section(bob, 'Network')
    await expect(request(bob, 'Notes on fermentation')).toBeVisible()
    await expect(request(bob, 'Walks to take')).toHaveCount(0)

    await button(request(bob, 'Notes on fermentation'), 'Block').click()
    await expect(request(bob, 'Notes on fermentation')).toHaveCount(0)
    await waits('Notes on fermentation', true)
    await waits('Walks to take', true)

    await button(view(bob), 'Unblock').click()
    await button(request(bob, 'Notes on fermentation'), 'Accept').click()
    await waits('Notes on fermentation', false)
    await waits('Walks to take', true)
  })
})

test('Bob keeps a node he put in his outline when Alice removes him, and is live again when she shares it again', async () => {
  await withPeople(2, async (alice, bob) => {
    const person = await shareWith(alice, FERMENT, '@bob')
    await section(bob, 'Network')
    await button(request(bob, 'Notes on fermentation'), 'Accept').click()
    await expect(row(bob, 'Salt')).toBeVisible()
    // Only what someone put in their outline, or wrote in, stays with them.
    expect(await act(bob, { do: 'place', node: FERMENT, under: '' })).toMatchObject({ ok: true })

    expect(await act(alice, { do: 'remove', node: FERMENT, person, reset: false })).toMatchObject({ ok: true })
    await expect(bob.page.locator('.shared-page-line')).toContainText('No longer shared')
    await section(alice, 'Notebook')
    await words(alice, 'Notes on fermentation').click()
    await alice.page.keyboard.press('ControlOrMeta+.')
    await typeAfter(alice, 'Salt', ', written apart')
    await expect(words(alice, 'Salt')).toContainText('written apart')
    await expect(words(bob, 'Salt')).not.toContainText('written apart')

    await shareWith(alice, FERMENT, '@bob')
    await expect(words(bob, 'Salt')).toContainText('by weight, written apart')
  })
})

test('a node shared with Bob takes no button to place it: a drag to the page beside, and Move to…, place it', async () => {
  await withPeople(2, async (alice, bob) => {
    await shareWith(alice, FERMENT, '@bob')
    await shareWith(alice, WALKS, '@bob')
    await section(bob, 'Network')
    await button(request(bob, 'Notes on fermentation'), 'Accept').click()
    await section(bob, 'Network')
    await button(request(bob, 'Walks to take'), 'Accept').click()

    await section(bob, 'Notebook')
    await words(bob, 'Garden jobs').click({ button: 'right' })
    await bob.page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await section(bob, 'Network')
    await expect(view(bob).getByRole('button', { name: /Add to outline/ })).toHaveCount(0)
    const side = bob.page.locator('.app-main--side')
    await listed(bob, 'Notes on fermentation').locator('.outline-item-bullet').hover()
    await bob.page.mouse.down()
    const onto = await side.locator('.outline-item-row', { hasText: 'Prune the fig' }).boundingBox()
    if (onto === null) throw new Error('The row is not drawn')
    await bob.page.mouse.move(onto.x + 40, onto.y + onto.height - 2, { steps: 8 })
    await bob.page.mouse.up()
    await expect(side.locator('.outline-item-row', { hasText: 'Notes on fermentation' })).toBeVisible()
    await expect(listed(bob, 'Notes on fermentation')).toBeVisible()
    // It landed in sight: nothing is said of it.
    await expect(bob.page.getByText(/^Placed in/)).toHaveCount(0)

    await moveTo(bob, listed(bob, 'Walks to take'), 'Recipes to try')
    await expect(bob.page.getByText('Placed in Recipes to try')).toBeVisible()
    await expect(listed(bob, 'Walks to take')).not.toContainText('not in your outline')
  })
})
