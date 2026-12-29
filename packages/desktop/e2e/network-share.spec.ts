// The Share window's one rule (backlog #2172): what is chosen in it holds from
// Done, a node made public included, and Cancel leaves the node as it was. And
// what a released node says once it has changed (backlog #2170).
// `pnpm check:network` runs it. Every name is invented.

import { expect, test } from '@playwright/test'
import { button, dialog, entry, follow, openShare, openTo, request, row, section, typeAfter, WALKS, withPeople, words } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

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
    await expect(entry(bob, 'Walks to take')).toBeVisible()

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

test('a node readers have says Release changes once it has changed, on its row and its page, and stops once they have it', async () => {
  await withPeople(2, async (alice) => {
    await openTo(alice, WALKS, 'everyone')
    await openTo(alice, FERMENT, 'link-view')
    await section(alice, 'Notebook')
    const reminder = button(alice.page, 'Release changes…')
    await expect(row(alice, 'Notes on fermentation')).toBeVisible()
    await expect(reminder).toHaveCount(0)

    for (const [name, inside] of [
      ['Walks to take', 'The river path'],
      ['Notes on fermentation', 'Salt'],
    ] as const) {
      await words(alice, name).click()
      await alice.page.keyboard.press('ControlOrMeta+.')
      await typeAfter(alice, inside, ', again')
      await reminder.click()
      await button(dialog(alice), 'Release changes').click()
      await expect(dialog(alice)).toContainText('Readers have your latest version.')
      await button(dialog(alice), 'Done').click()
      await expect(reminder).toHaveCount(0)
      await typeAfter(alice, inside, ' and again')
      await alice.page.locator('nav.breadcrumb-bar .crumb').first().click()
      await expect(row(alice, name).getByRole('button', { name: 'Release changes…' })).toBeVisible()
      await row(alice, name).getByRole('button', { name: 'Release changes…' }).click()
      await button(dialog(alice), 'Release changes').click()
      await button(dialog(alice), 'Done').click()
      await expect(reminder).toHaveCount(0)
    }
  })
})

test('a page inside a released node says so on its path, while its readers are behind', async () => {
  await withPeople(2, async (alice) => {
    await openTo(alice, FERMENT, 'link-view')
    await section(alice, 'Notebook')
    for (const name of ['Notes on fermentation', 'Kimchi']) {
      await words(alice, name).click()
      await alice.page.keyboard.press('ControlOrMeta+.')
      await expect(alice.page.locator('.hoist-title', { hasText: name })).toBeVisible()
    }
    const onPath = button(alice.page.locator('.sticky-trail'), 'Release changes…')
    await expect(onPath).toHaveCount(0)
    await alice.page.keyboard.press('End')
    await alice.page.keyboard.type(', again')
    await onPath.click()
    await expect(dialog(alice)).toContainText('Notes on fermentation')
    await button(dialog(alice), 'Release changes').click()
    await button(dialog(alice), 'Done').click()
    await expect(onPath).toHaveCount(0)
  })
})

test('⌥ in the menu of a node others can open gives its private link in place of the one they open it by', async () => {
  await withPeople(2, async (alice) => {
    const links = alice.page.locator('.block-context-menu-label', { hasText: 'link' })
    await section(alice, 'Notebook')
    await row(alice, 'Walks to take').click({ button: 'right' })
    await expect(links).toHaveText(['Copy link'])
    await alice.page.keyboard.down('Alt')
    await expect(links).toHaveText(['Copy link'])
    await alice.page.keyboard.up('Alt')
    await alice.page.keyboard.press('Escape')

    await openTo(alice, WALKS, 'everyone')
    await section(alice, 'Notebook')
    await row(alice, 'Walks to take').click({ button: 'right' })
    await expect(links).toHaveText(['Copy link'])
    const wide = await alice.page.locator('.block-context-menu').boundingBox()
    await alice.page.keyboard.down('Alt')
    await expect(links).toHaveText(['Copy private link'])
    expect((await alice.page.locator('.block-context-menu').boundingBox())?.width).toBe(wide?.width)
    await links.click()
    await alice.page.keyboard.up('Alt')
    await expect(alice.page.getByText('Link copied. It opens only in your Aleph.')).toBeVisible()
  })
})
