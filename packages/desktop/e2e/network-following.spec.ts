// Making a node public and following the people who do, as the prototype has
// them (docs/plans/network-3-following.md): Following is an outline of nodes
// with the page's own View, and opening a node takes its mark away.
// `pnpm check:network` runs it.

import { expect, test, type Locator } from '@playwright/test'
import { button, dialog, follow, openShare, openTo, row, section, view, WALKS, withPeople } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

const node = (person: Person, name: string) => person.page.locator('.following-row', { hasText: name })
const marks = (person: Person) => person.page.locator('.following-outline .network-mark')

test('Done makes a node public, and stopping takes it from whoever follows', async () => {
  await withPeople(2, async (alice, bob) => {
    await section(alice, 'Notebook')
    await openShare(alice, 'Walks to take')
    await alice.page.getByLabel('Everyone else').selectOption('everyone')
    await expect(dialog(alice)).toContainText('Press Done to make its')
    await button(dialog(alice), 'Done').click()
    await expect(dialog(alice)).toHaveCount(0)

    await follow(bob, '@alice')
    await expect(node(bob, 'Walks to take')).toContainText('Alice Moreau')

    await openShare(alice, 'Walks to take')
    await button(dialog(alice), 'Stop sharing').click()
    await button(dialog(alice), 'Stop sharing').click()
    await button(dialog(alice), 'Done').click()
    // Bob's list is open the whole time: the node leaves it by itself.
    await expect(node(bob, 'Walks to take')).toHaveCount(0, { timeout: 15_000 })
  })
})

test('an open Following takes a new release and a new node by itself, and keeps its rows still under the pointer', async () => {
  await withPeople(2, async (alice, bob) => {
    const stopSharing = (id: string) => alice.page.evaluate((one) => window.aleph.publishedUnpublish(one), id)
    await openTo(alice, WALKS, 'everyone')
    await follow(bob, '@alice')
    await node(bob, 'Walks to take').locator('.outline-item-row').first().click({ button: 'right' })
    await bob.page.getByRole('menuitem', { name: 'Mark as read' }).click()
    await expect(marks(bob)).toHaveCount(0)

    // The pointer is on the open row while Alice makes another node public and stops sharing this one.
    await node(bob, 'Walks to take').hover()
    await node(bob, 'Walks to take').locator('.outline-item-toggle').first().click()
    await expect(row(bob, 'The river path to the mill')).toBeVisible()
    await openTo(alice, FERMENT, 'everyone')
    await stopSharing(WALKS)
    await expect(node(bob, 'Walks to take')).toContainText('No longer public', { timeout: 15_000 })
    await expect(row(bob, 'The river path to the mill')).toBeVisible()
    await expect(bob.page.locator('.following-row')).toHaveCount(1)

    await bob.page.locator('.sidebar-item', { hasText: 'Network' }).first().hover()
    await expect(node(bob, 'Notes on fermentation')).toContainText('New')
    await expect(node(bob, 'Walks to take')).toHaveCount(0)
  })
})

test('Following lists nodes: opening one or Mark as read clears its mark, and View groups and sorts them', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, WALKS, 'everyone')
    await openTo(alice, FERMENT, 'everyone')
    await follow(bob, '@alice')
    await expect(marks(bob)).toHaveCount(2)
    // Releases leave no count and no dot in the sidebar.
    await expect(bob.page.locator('.network-count')).toHaveCount(0)

    await node(bob, 'Walks to take').hover()
    await node(bob, 'Walks to take').locator('.outline-item-toggle').first().click()
    await expect(row(bob, 'The river path to the mill')).toBeVisible()
    await expect(marks(bob)).toHaveCount(1)
    await node(bob, 'Notes on fermentation').locator('.outline-item-row').first().click({ button: 'right' })
    await bob.page.getByRole('menuitem', { name: 'Mark as read' }).click()
    await expect(marks(bob)).toHaveCount(0)

    const names = () =>
      bob.page.locator('.following-row').evaluateAll((rows) => rows.map((each) => (each.textContent.includes('Walks to take') ? 'walks' : 'notes')))
    await button(bob.page, 'View').click()
    await bob.page.getByLabel('Sort', { exact: true }).selectOption('text')
    await bob.page.getByRole('radio', { name: 'Ascending' }).click()
    await expect.poll(names).toEqual(['notes', 'walks'])
    await bob.page.getByRole('radio', { name: 'Descending' }).click()
    await expect.poll(names).toEqual(['walks', 'notes'])
    await bob.page.getByLabel('Group').selectOption('person')
    await expect(bob.page.locator('.following-outline')).toContainText('Alice Moreau')
  })
})

test('Carla follows and stops following with nothing set up', async () => {
  await withPeople(3, async (alice, _bob, carla) => {
    await openTo(alice, WALKS, 'everyone')
    await follow(carla, '@alice')
    await expect(node(carla, 'Walks to take')).toBeVisible()
    // Whom she now follows comes first, before what they made public (backlog #2173).
    const alices = view(carla).locator('.network-group .network-row', { hasText: 'Alice Moreau' })
    await expect(alices).toBeVisible()
    const top = async (at: Locator) => (await at.boundingBox())?.y ?? 0
    expect(await top(alices)).toBeLessThan(await top(node(carla, 'Walks to take')))
    await button(alices, 'Unfollow').click()
    await expect(node(carla, 'Walks to take')).toHaveCount(0)
  })
})
