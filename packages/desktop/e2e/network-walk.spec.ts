// The demo's steps that the other network specs leave out, walked as a person
// does them before Miguel is given them (docs/plans/network.md): History and
// Restore in a node two people share, a node's link pasted on a row, and a
// public node placed from Following, updated and then no longer shared.
// `pnpm check:network` runs it. Every name is invented.

import { expect, test } from '@playwright/test'
import { button, dialog, follow, linkTo, openShare, openTo, request, row, section, typeAfter, WALKS, withPeople, words } from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

/** Pastes `text` into the focused row, as ⌘V does, without the system clipboard. */
async function paste(person: Person, text: string): Promise<void> {
  await person.page.evaluate((pasted) => {
    const data = new DataTransfer()
    data.setData('text/plain', pasted)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
}

/** Picks the node named `under` in Add to outline…'s field. */
async function addUnder(person: Person, under: string): Promise<void> {
  await button(person.page, 'Add to outline…').first().click()
  await person.page.keyboard.type(under)
  await person.page
    .getByRole('button', { name: new RegExp(`^${under}`, 'u') })
    .first()
    .click()
}

/** Unfolds the row holding `words` until `child` shows under it. */
async function unfold(person: Person, holding: string, child: string): Promise<void> {
  if (await row(person, child).isVisible()) return
  await row(person, holding).hover()
  await row(person, holding).locator('.outline-item-toggle').first().click()
  await expect(row(person, child)).toBeVisible()
}

/** Opens the node from Network's list, as its page. */
async function openFromNetwork(person: Person, node: string, child: string): Promise<void> {
  await section(person, 'Network')
  await person.page.locator('.network-open', { hasText: node }).first().click()
  await expect(row(person, child)).toBeVisible()
}

test('Bob accepts, adds the node to his outline, and History restores a version for both', async () => {
  await withPeople(2, async (alice, bob) => {
    await section(alice, 'Notebook')
    await openShare(alice, 'Notes on fermentation')
    await dialog(alice).locator('input').first().fill('@bob')
    await alice.page.keyboard.press('Enter')
    await button(dialog(alice), 'Share').click()
    await button(dialog(alice), 'Done').click()

    await section(bob, 'Network')
    await button(request(bob, 'Notes on fermentation'), 'Accept').click()
    await addUnder(bob, 'Recipes to try')
    await expect(bob.page.getByText('It’s in your outline, and in your files')).toBeVisible()

    await openFromNetwork(alice, 'Notes on fermentation', 'Kimchi')
    await typeAfter(bob, 'Sourdough', ', rye')
    await expect(words(alice, 'Sourdough')).toContainText('Sourdough, rye')
    await typeAfter(alice, 'Kimchi', ' and radish')
    await expect(words(bob, 'Kimchi')).toContainText('Kimchi and radish')

    await section(alice, 'Notebook')
    await words(alice, 'Notes on fermentation').click({ button: 'right' })
    await alice.page.locator('.block-context-menu').getByText('History', { exact: true }).click()
    const bar = alice.page.locator('.history-bar')
    await expect(bar).toBeVisible()
    await bar.locator('.history-bar-when').click()
    const versions = alice.page.locator('.history-menu [role="menuitem"]')
    await expect(versions.first()).toBeVisible()
    await versions.last().click()
    await button(bar, 'Restore').click()
    await expect(words(bob, 'Sourdough')).not.toContainText('rye')
    await expect(words(alice, 'Kimchi')).not.toContainText('radish')
  })
})

test('a link that can edit, pasted alone on an empty row, brings the live node; in a sentence it stays a link', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, FERMENT, 'link-edit')
    const link = await linkTo(alice, FERMENT)

    await section(bob, 'Notebook')
    await words(bob, 'Garden jobs').click()
    await bob.page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End')
    await bob.page.keyboard.press('Enter')
    await paste(bob, link)
    await expect(row(bob, 'Notes on fermentation')).toBeVisible()
    await openFromNetwork(bob, 'Notes on fermentation', 'Kimchi')
    await typeAfter(bob, 'Kimchi', ', from the link')
    await openFromNetwork(alice, 'Notes on fermentation', 'Kimchi')
    await expect(words(alice, 'Kimchi')).toContainText('Kimchi, from the link')

    await section(bob, 'Notebook')
    await typeAfter(bob, 'Recipes to try', ' from ')
    await paste(bob, link)
    // In a sentence the link stays a link, and reads as whose node it is.
    await expect(words(bob, 'Recipes to try')).toContainText('from @alice’s node')
  })
})

test('a public node added from Following takes a release, and keeps its text when its author stops sharing it', async () => {
  await withPeople(2, async (alice, bob) => {
    await openTo(alice, WALKS, 'everyone')
    await follow(bob, '@alice')
    const listed = bob.page.locator('.following-row', { hasText: 'Walks to take' })
    await listed.locator('.outline-item-row').first().click({ button: 'right' })
    await bob.page.getByRole('menuitem', { name: 'Add to outline…' }).click()
    await bob.page.keyboard.type('Garden jobs')
    await bob.page
      .getByRole('button', { name: /^Garden jobs/u })
      .first()
      .click()

    await section(alice, 'Notebook')
    await unfold(alice, 'Walks to take', 'The river path to the mill')
    await typeAfter(alice, 'The river path to the mill', ' and back')
    await expect(words(alice, 'The river path to the mill')).toHaveText(/^The river path to the mill and back\u200B?$/u)
    await openShare(alice, 'Walks to take')
    await button(dialog(alice), 'Release changes').click()
    await alice.page.keyboard.press('Escape')

    await section(bob, 'Notebook')
    // Following's row of the node leaves as the Notebook comes.
    await expect(bob.page.locator('.following-row')).toHaveCount(0)
    await unfold(bob, 'Garden jobs', 'Walks to take')
    await row(bob, 'Walks to take').click({ button: 'right' })
    await bob.page.getByText('Check for changes', { exact: true }).first().click()
    await unfold(bob, 'Walks to take', 'The river path to the mill')
    await expect(row(bob, 'The river path to the mill and back')).toBeVisible()

    await openShare(alice, 'Walks to take')
    await button(dialog(alice), 'Stop sharing').click()
    await button(dialog(alice), 'Stop sharing').click()
    await button(dialog(alice), 'Done').click()
    // The main pane's row: Following, beside it, lists the node too.
    const placed = bob.page.locator('.app-main:not(.app-main--side) .outline-item-row', { hasText: 'Walks to take' }).first()
    await placed.click({ button: 'right' })
    await bob.page.getByText('Check for changes', { exact: true }).first().click()
    await expect(row(bob, 'The river path to the mill and back')).toBeVisible()
  })
})
