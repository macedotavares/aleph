// Making a node public and following the people who do, as the prototype has
// them (docs/plans/network-3-following.md): Public is an outline of nodes with
// the page's own View, opening a node takes its mark away, and the people are
// behind Following.
// `pnpm check:network` runs it.

import { expect, test } from '@playwright/test'
import { button, dialog, entry, follow, openShare, openTo, row, section, view, WALKS, withPeople } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

const node = entry
const marks = (person: Person) => person.page.locator('.network-public .network-mark')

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

test('an open Public takes a new release and a new node by itself, and keeps its rows still under the pointer', async () => {
  await withPeople(2, async (alice, bob) => {
    const stopSharing = (id: string) => alice.page.evaluate((one) => window.aleph.publishedUnpublish(one), id)
    await openTo(alice, WALKS, 'everyone')
    await follow(bob, '@alice')
    await node(bob, 'Walks to take').locator('.outline-item-row').first().click({ button: 'right' })
    await bob.page.locator('.block-context-menu-item', { hasText: 'Mark as read' }).click()
    await expect(marks(bob)).toHaveCount(0)

    // The pointer is on the open row while Alice makes another node public and stops sharing this one.
    await node(bob, 'Walks to take').hover()
    await node(bob, 'Walks to take').locator('.outline-item-toggle').first().click()
    await expect(row(bob, 'The river path to the mill')).toBeVisible()
    await openTo(alice, FERMENT, 'everyone')
    await stopSharing(WALKS)
    await expect(node(bob, 'Walks to take')).toContainText('No longer public', { timeout: 15_000 })
    await expect(row(bob, 'The river path to the mill')).toBeVisible()
    await expect(bob.page.locator('.network-public .references-entry')).toHaveCount(1)

    await bob.page.locator('.sidebar-item', { hasText: 'Network' }).first().hover()
    await expect(node(bob, 'Notes on fermentation')).toContainText('New')
    await expect(node(bob, 'Walks to take')).toHaveCount(0)
  })
})

test('Public lists nodes: opening one or Mark as read clears its mark, and View groups and sorts them', async () => {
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
    await bob.page.locator('.block-context-menu-item', { hasText: 'Mark as read' }).click()
    await expect(marks(bob)).toHaveCount(0)

    const names = () =>
      bob.page
        .locator('.network-public .references-entry')
        .evaluateAll((rows) => rows.map((each) => (each.textContent.includes('Walks to take') ? 'walks' : 'notes')))
    await button(bob.page, 'View').click()
    await bob.page.getByLabel('Sort', { exact: true }).selectOption('text')
    await bob.page.getByRole('radio', { name: 'Ascending' }).click()
    await expect.poll(names).toEqual(['notes', 'walks'])
    await bob.page.getByRole('radio', { name: 'Descending' }).click()
    await expect.poll(names).toEqual(['walks', 'notes'])
    await bob.page.getByLabel('Group').selectOption('person')
    await expect(bob.page.locator('.network-public .view-group-label')).toContainText('Alice Moreau')
  })
})

test('Carla follows someone in an empty Public, and the people she follows open from Following', async () => {
  await withPeople(3, async (alice, _bob, carla) => {
    await openTo(alice, WALKS, 'everyone')
    await follow(carla, '@alice')
    await expect(node(carla, 'Walks to take')).toBeVisible()
    await button(carla.page, 'Following (1)').click()
    const alices = dialog(carla).locator('.share-person', { hasText: 'Alice Moreau' })
    await expect(alices).toContainText('1 public node')
    // Whoever was just followed comes first (backlog #2173).
    await dialog(carla).getByLabel('Follow someone').fill('@bob')
    await carla.page.keyboard.press('Enter')
    await expect(dialog(carla).locator('.share-person').first()).toContainText('Nothing public yet')
    await button(alices, 'Unfollow').click()
    await expect(alices).toHaveCount(0)
    await button(dialog(carla), 'Done').click()
    await expect(node(carla, 'Walks to take')).toHaveCount(0)
    await expect(view(carla)).toContainText('Nothing public to show')
  })
})

test('Back, Forward and the sidebar return to the list Network was left on', async () => {
  await withPeople(2, async (alice) => {
    const shown = (name: string) => expect(alice.page.getByRole('radio', { name })).toBeChecked()
    await section(alice, 'Network')
    await shown('Shared')
    await alice.page.getByRole('radio', { name: 'Public' }).click()
    await section(alice, 'Notebook')
    await expect(row(alice, 'Walks to take')).toBeVisible()
    await button(alice.page, 'Back').click()
    await shown('Public')
    await button(alice.page, 'Forward').click()
    await section(alice, 'Network')
    await shown('Public')
  })
})
