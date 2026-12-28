// Opening a node to whoever has its link, as the prototype has it
// (docs/plans/network-2-links.md): a view link shows the last release, and
// someone with nothing set up can come in by a link that edits.
// `pnpm check:network` runs it.

import { expect, test } from '@playwright/test'
import { button, dialog, linkTo, openListed, openTo, row, section, shareWith, typeAfter, withPeople, words } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

async function openNode(person: Person, own = false): Promise<void> {
  if (own) {
    await section(person, 'Network')
    await person.page.locator('.network-open', { hasText: 'Notes on fermentation' }).first().click()
  } else await openListed(person, 'Notes on fermentation')
  await expect(row(person, 'Salt')).toBeVisible()
}

test('a view link shows the last release, Release changes brings the rest, and naming the reader makes it live', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, FERMENT, 'link-view')
    const link = await linkTo(alice, FERMENT)
    await openNode(alice, true)
    await typeAfter(alice, 'Salt', ', not released')

    expect(await bob.page.evaluate((address) => window.aleph.sharingJoin(address), link)).toMatchObject({ ok: true })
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

test('Carla, with nothing set up, opens a link that can edit by giving a name, and Alice sees her in it', async () => {
  await withPeople(3, async (alice, _bob, carla) => {
    await openTo(alice, FERMENT, 'link-edit')
    const link = await linkTo(alice, FERMENT)
    await section(carla, 'Network')
    await button(carla.page, 'Open a link…').click()
    await dialog(carla).getByRole('textbox', { name: 'Link' }).fill(link)
    await dialog(carla)
      .getByRole('textbox', { name: /^Your name/ })
      .fill('Carla Reis')
    // A Mac's own key store asks for nothing more; a computer without one asks for a passphrase.
    for (const secret of await dialog(carla).locator('input[type="password"]').all()) await secret.fill('correct horse staple')
    await button(dialog(carla), 'Open').click()
    await typeAfter(carla, 'Kimchi', ', from Carla')
    await openNode(alice, true)
    await expect(words(alice, 'Kimchi')).toContainText('Kimchi, from Carla')
  })
})
