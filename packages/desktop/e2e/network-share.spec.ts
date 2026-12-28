// The Share window's one rule (backlog #2172): what is chosen in it holds from
// Done, a node made public included, and Cancel leaves the node as it was.
// `pnpm check:network` runs it. Every name is invented.

import { expect, test } from '@playwright/test'
import { button, dialog, follow, openShare, request, section, WALKS, withPeople } from './network-acts.js'
import type { Person } from './network-support.js'

const everyoneElse = (person: Person) => person.page.getByLabel('Everyone else')
const publicState = (person: Person) =>
  person.page.evaluate(async (id) => {
    const plan = await window.aleph.publishedPlan(id)
    return plan.ok ? plan.value.state : plan.reason
  }, WALKS)

test('Done publishes what was chosen, Cancel publishes nothing, and an instance out of reach keeps the window open and says why', async () => {
  await withPeople(2, async (alice, bob, _carla, net) => {
    await section(alice, 'Notebook')
    await openShare(alice, 'Walks to take')
    await expect(button(dialog(alice), 'Cancel')).toHaveCount(0)
    await everyoneElse(alice).selectOption('everyone')
    await button(dialog(alice), 'Cancel').click()
    expect(await publicState(alice)).toBe('new')

    await openShare(alice, 'Walks to take')
    await expect(everyoneElse(alice)).toHaveValue('people')
    await everyoneElse(alice).selectOption('everyone')
    await expect(dialog(alice)).toContainText('Press Done to make its')
    await button(dialog(alice), 'Done').click()
    await expect(dialog(alice)).toHaveCount(0)
    await expect.poll(() => publicState(alice)).toBe('in-step')
    await follow(bob, '@alice')
    await expect(bob.page.locator('.following-row', { hasText: 'Walks to take' })).toBeVisible()

    // Back to no one, by the same press.
    await openShare(alice, 'Walks to take')
    await everyoneElse(alice).selectOption('people')
    await button(dialog(alice), 'Done').click()
    await expect(dialog(alice)).toHaveCount(0)
    await expect.poll(() => publicState(alice)).toBe('new')

    await net.instance.stop()
    await openShare(alice, 'Walks to take')
    await everyoneElse(alice).selectOption('everyone')
    await button(dialog(alice), 'Done').click()
    await expect(dialog(alice)).toContainText('nothing is public yet')
    await expect(everyoneElse(alice)).toHaveValue('everyone')
  })
})

test('Done shares with whoever is still in the People field, someone new after a second press', async () => {
  await withPeople(2, async (alice, bob) => {
    await section(alice, 'Notebook')
    await openShare(alice, 'Walks to take')
    await dialog(alice).locator('input').first().fill('@bob')
    await button(dialog(alice), 'Done').click()
    await expect(alice.page.locator('.share-found')).toContainText('Bob Tan')
    await button(dialog(alice), 'Done').click()
    await expect(dialog(alice)).toHaveCount(0)
    await section(bob, 'Network')
    await expect(request(bob, 'Walks to take')).toBeVisible()
  })
})
