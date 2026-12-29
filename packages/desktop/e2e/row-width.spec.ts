// A node's text has its row to itself (backlog #2190): in a narrow window, with
// a long text, nothing with words stands beside it. What a list says of a node
// and its buttons stand on the line over the row, and what the row says in
// words follows the text's last word. An icon or a count may stand at the end.
// A page's title has its line to itself the same way, and what the page says of
// the node stands on the line under it. Every list of Network, the outline and
// the nodes' pages are measured, with every mark a node can have, so a new
// button or word beside a text fails here.

import { expect, test } from '@playwright/test'
import {
  WALKS,
  act,
  button,
  find,
  follow,
  listed,
  moveTo,
  narrow,
  openTo,
  request,
  row,
  section,
  shareWith,
  squeezedRows,
  typeAfter,
  withPeople,
  words,
} from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

/** Three windows side by side on a laptop. */
const NARROW = 640

async function holds(person: Person, where: string, shows: string): Promise<void> {
  await expect(row(person, shows), where).toBeVisible()
  await expect.poll(() => squeezedRows(person), { message: where }).toEqual([])
}

test('in a narrow window, no words or buttons stand beside a node’s text, in the outline, in Network’s lists and on a node’s page', async () => {
  await withPeople(2, async (alice, bob) => {
    for (const person of [alice, bob]) await narrow(person, NARROW)
    await openTo(alice, WALKS, 'everyone')
    await shareWith(alice, FERMENT, '@bob')

    await section(bob, 'Network')
    const asked = request(bob, 'Notes on fermentation')
    const name = await asked.locator('.network-title').boundingBox()
    const accept = await button(asked, 'Accept').boundingBox()
    expect(accept?.y, 'a request’s buttons stand under its words').toBeGreaterThan((name?.y ?? 0) + (name?.height ?? 0))
    await button(asked, 'Accept').click()
    await section(bob, 'Network')
    await holds(bob, 'With me', 'Notes on fermentation')
    await moveTo(bob, listed(bob, 'Notes on fermentation'), 'Garden jobs')
    await act(alice, { do: 'role', node: FERMENT, person: await find(alice, '@bob'), role: 'view' })
    await follow(bob, '@alice')
    await holds(bob, 'Public', 'Walks to take')
    await moveTo(bob, listed(bob, 'Walks to take'), 'Garden jobs')
    await section(bob, 'Notebook')
    await row(bob, 'Garden jobs').hover()
    await row(bob, 'Garden jobs').locator('.outline-item-toggle').click()
    await expect(row(bob, 'Notes on fermentation').getByText('Can view')).toBeVisible()
    await holds(bob, 'the reader’s outline', 'Walks to take')

    await openTo(alice, FERMENT, 'link-view')
    await section(alice, 'Notebook')
    await typeAfter(alice, 'Walks to take', ' before the clocks go back and the paths get muddy')
    await typeAfter(alice, 'Notes on fermentation', ', from last winter')
    for (const node of ['Walks to take', 'Notes on fermentation']) await expect(button(row(alice, node), 'Release changes…')).toBeVisible()
    await holds(alice, 'the owner’s outline', 'Walks to take')
    await section(alice, 'Network')
    for (const node of ['Walks to take', 'Notes on fermentation']) await expect(button(row(alice, node), 'Release changes…')).toBeVisible()
    await holds(alice, 'By me', 'Walks to take')

    for (const [node, says] of [
      ['Walks to take', 'everyone can view'],
      ['Notes on fermentation', 'anyone with the link can view'],
    ] as const) {
      await section(alice, 'Notebook')
      const up = alice.page.locator('nav.breadcrumb-bar .crumb').first()
      if (await up.isVisible()) await up.click()
      await words(alice, node).click()
      await alice.page.keyboard.press('ControlOrMeta+.')
      await expect(alice.page.locator('.app-main .hoist-title'), node).toContainText(node)
      const line = alice.page.locator('.shared-page-line')
      await expect(line, node).toContainText(says)
      await expect(button(line, 'Release changes…'), node).toBeVisible()
      await expect.poll(() => squeezedRows(alice), { message: `the page of ${node}` }).toEqual([])
    }
  })
})
