// Opening a node to whoever has its link, as the prototype has it
// (docs/plans/network-2-links.md): a view link shows the last release, a link
// pasted on an empty row brings the node there, whoever pastes it, and the
// row says what it waits for or why the node won't come.
// `pnpm check:network` runs it.

import { expect, test } from '@playwright/test'
import { act, button, dialog, emptyRow, linkTo, openTo, paste, row, section, shareWith, typeAfter, view, WALKS, withPeople, words } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

async function openNode(person: Person): Promise<void> {
  await section(person, 'Network')
  await person.page.locator('.network-open', { hasText: 'Notes on fermentation' }).first().click()
  await expect(row(person, 'Salt')).toBeVisible()
}

test('a view link shows the last release, Release changes brings the rest, and naming the reader makes it live', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, FERMENT, 'link-view')
    const link = await linkTo(alice, FERMENT)
    await openNode(alice)
    await typeAfter(alice, 'Salt', ', not released')

    await emptyRow(bob, 'Garden jobs')
    await paste(bob, link)
    await expect(row(bob, 'Notes on fermentation')).toBeVisible()
    await openNode(bob)
    await typeAfter(alice, 'Kimchi', ', nor this')
    await expect(words(alice, 'Kimchi')).toContainText('nor this')
    await expect(words(bob, 'Salt')).toHaveText(/by weight\u200B?$/)
    await expect(words(bob, 'Kimchi')).not.toContainText('nor this')

    await alice.page.getByRole('button', { name: /Share/ }).last().click()
    await button(dialog(alice), 'Release changes').click()
    await expect(words(bob, 'Salt')).toContainText('by weight, not released')
    await expect(words(bob, 'Kimchi')).toContainText('Kimchi, nor this')
    await alice.page.keyboard.press('Escape')

    await shareWith(alice, FERMENT, '@bob')
    await typeAfter(alice, 'Sourdough', ', live')
    await expect(words(bob, 'Sourdough')).toContainText('Sourdough, live')
  })
})

test('Carla, with nothing set up, pastes a link that can edit and gives a name, and Alice sees her in it', async () => {
  await withPeople(3, async (alice, _bob, carla) => {
    await openTo(alice, FERMENT, 'link-edit')
    const link = await linkTo(alice, FERMENT)
    await emptyRow(carla, 'Reading list')
    await paste(carla, link)
    // Cancelled, the row is empty again.
    await button(dialog(carla), 'Cancel').click()
    await expect(row(carla, '@alice’s node')).toHaveCount(0)
    await emptyRow(carla, 'Reading list')
    await paste(carla, link)
    await dialog(carla)
      .getByRole('textbox', { name: /^Your name/ })
      .fill('Carla Reis')
    // A Mac's own key store asks for nothing more; a computer without one asks for a passphrase.
    for (const secret of await dialog(carla).locator('input[type="password"]').all()) await secret.fill('correct horse staple')
    await button(dialog(carla), 'Open').click()
    await expect(row(carla, 'Notes on fermentation')).toBeVisible()
    await openNode(carla)
    await typeAfter(carla, 'Kimchi', ', from Carla')
    await openNode(alice)
    await expect(words(alice, 'Kimchi')).toContainText('Kimchi, from Carla')
  })
})

test('a link pasted on a row brings a public node, a node you have and your own, and one pasted on Network’s page opens', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, WALKS, 'everyone')
    await openTo(alice, FERMENT, 'link-edit')
    const [walks, ferment] = [await linkTo(alice, WALKS), await linkTo(alice, FERMENT)]

    await emptyRow(bob, 'Garden jobs')
    await paste(bob, walks)
    await expect(row(bob, 'Walks to take')).toBeVisible()
    // The page's own address, with nothing after it, is the same node.
    await emptyRow(bob, 'Recipes to try')
    await paste(bob, walks.split('#')[0] ?? '')
    await expect(bob.page.locator('.outline-item-row', { hasText: 'Walks to take' })).toHaveCount(2)

    await section(bob, 'Network')
    await expect(view(bob)).toBeVisible()
    await paste(bob, ferment)
    await button(dialog(bob), 'Open').click()
    await expect(row(bob, 'Kimchi')).toBeVisible()
    await emptyRow(bob, 'Garden jobs')
    await paste(bob, ferment)
    await expect(row(bob, 'Notes on fermentation')).toBeVisible()

    // Alice's own link, on a row of today: her node, there too.
    await section(alice, 'Calendar')
    await alice.page.locator('.outline-item-add-row').first().click()
    await expect(alice.page.locator('.block-editor-input:focus')).toBeVisible()
    await paste(alice, ferment)
    await expect(row(alice, 'Kimchi')).toBeVisible()
  })
})

test('a row says why the node won’t come once the link is closed, and Network lists it until it is dismissed', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, FERMENT, 'link-edit')
    const link = await linkTo(alice, FERMENT)
    expect(await act(alice, { do: 'audience', node: FERMENT, audience: 'people', keep: false })).toMatchObject({ ok: true })
    await emptyRow(bob, 'Garden jobs')
    await paste(bob, link)
    const line = bob.page.locator('.remote-note--state')
    await expect(line).toHaveText('This link no longer opens the node. Ask Alice Moreau to share it with you.')
    await expect(row(bob, '@alice’s node')).toBeVisible()
    await section(bob, 'Network')
    await button(bob.page, 'Dismiss').click()
    await expect(bob.page.locator('.network-request')).toHaveCount(0)
    await section(bob, 'Notebook')
    await expect(row(bob, '@alice’s node')).toBeVisible()
    await expect(line).toHaveCount(0)
  })
})

test('a row and Network say whose Aleph a link waits for while the owner is away', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, FERMENT, 'link-edit')
    const link = await linkTo(alice, FERMENT)
    await alice.app.close()
    await emptyRow(bob, 'Garden jobs')
    await paste(bob, link)
    const waits = 'Waiting for @alice’s Aleph to answer…'
    await expect(bob.page.locator('.remote-note--state')).toHaveText(waits)
    await section(bob, 'Network')
    await expect(bob.page.locator('.network-request', { hasText: '@alice’s node' })).toContainText(waits)
    await button(bob.page, 'Cancel').click()
    await expect(bob.page.locator('.network-request')).toHaveCount(0)
  })
})
