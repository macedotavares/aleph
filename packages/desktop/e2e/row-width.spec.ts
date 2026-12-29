// A node's text has its row to itself (backlog #2190): in a narrow window, with
// a long text, nothing with words stands beside it. What a list says of a node
// and its buttons stand on the line over the row, and what the row says in
// words follows the text's last word. An icon or a count may stand at the end.
// Every list of Network and the outline is measured, with every mark a row can
// have, so a new button or word at a row's end fails here.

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
} from './network-acts.js'
import { FERMENT, type Person } from './network-support.js'

/** Three windows side by side on a laptop. */
const NARROW = 640

async function holds(person: Person, where: string, shows: string): Promise<void> {
  await expect(row(person, shows), where).toBeVisible()
  await expect.poll(() => squeezedRows(person), { message: where }).toEqual([])
}

test('in a narrow window, no words or buttons stand beside a node’s text, in the outline and in Network’s lists', async () => {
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
  })
})
