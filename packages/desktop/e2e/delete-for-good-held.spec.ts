// Delete for good keeps what a live field names (step 5 of
// docs/plans/values-as-places.md, commit faa7bed3). A node whose only row is
// under a trashed block, and that a field of a live node names, is held by
// that field: Delete for good takes the trashed block and leaves the node,
// with its text. Before the step it went with the block, and the field was
// left an empty stub: nothing in the node's text, its rows gone.
//
// Two ways reach it here, each a state the user's own gestures don't make,
// then the Trash's own button:
//   - a trashed property's option, named by a live node's field of another
//     property;
//   - a node on a trashed shelf that a live field comes to name by a write
//     from outside, the way a merge from another computer writes a value
//     (the file reload stands in for the merge: no spec here runs two
//     computers, which `document/devices.test.ts` does in unit form).

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-11-27 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
/** A node's Properties heading: its marker alone. */
const outline = (lvl: number) => `${'*'.repeat(lvl)} Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n`
/** A property heading, naming its definition, as the writer writes one. */
const property = (lvl: number, name: string, def: string) => `${'*'.repeat(lvl)} [[id:${def}][${name}]]\n`
/** A link line: a value whose node is written elsewhere. */
const line = (lvl: number, id: string, label: string) => `${'*'.repeat(lvl)} [[id:${id}][${label}]]\n`
const id = (n: number) => `df000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const DEFINITIONS = '00000000-0000-0000-0000-000000000005'
/** The live node whose field names the node that must stay. */
const FILM = id(1)
/** The property whose option is named, trashed in the first case. */
const STAGE = id(2)
const OPTIONS = id(3)
/** The option: its only row is under the property's Options. */
const DOING = id(4)
/** The live property that names it. */
const RELATED = id(5)
/** The shelf, trashed in the second case, and the node and the row under it. */
const SHELF = id(6)
const PERSON = id(7)
const PERSON_ROW = id(8)

const OPTION_CASE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'A film', FILM) +
  outline(4) +
  property(5, 'related', RELATED) +
  line(6, DOING, 'Doing') +
  h(2, 'Library', LIBRARY) +
  h(2, 'Properties', DEFINITIONS) +
  h(3, 'stage', STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n') +
  h(4, 'Options', OPTIONS, ':KIND: options\n') +
  h(5, 'Doing', DOING) +
  h(3, 'related', RELATED, ':TYPE: free\n:MULTI: true\n')

const SHELF_CASE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'A film', FILM) +
  h(3, 'A shelf', SHELF) +
  h(4, 'Lena Varga', PERSON) +
  h(5, 'born in Faro', PERSON_ROW) +
  h(2, 'Library', LIBRARY) +
  h(2, 'Properties', DEFINITIONS) +
  h(3, 'related', RELATED, ':TYPE: free\n:MULTI: true\n')

const org = (ws: Workspace) => workspaceText(ws.dir)

async function trash(page: Page, blockId: string): Promise<void> {
  await page.evaluate(
    (target) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: target }),
    blockId,
  )
}

/** The Trash's one entry deleted for good, through the button and the question. */
async function deleteTheEntryForGood(page: Page): Promise<void> {
  await gotoSection(page, 'Trash')
  const entry = page.locator('.trash-entry')
  await expect(entry).toHaveCount(1)
  await entry.getByRole('button', { name: 'Delete for good' }).click()
  await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete for good' }).click()
  await expect(page.locator('.trash-empty')).toBeVisible()
}

/** The film's `related` field shows the node, text and all. */
async function filmShows(page: Page, text: string): Promise<void> {
  await gotoSection(page, 'Notebook')
  const row = page.locator(`.outline-item-row[data-row-block-id="${FILM}"]`).first()
  await expect(row).toBeVisible()
  if ((await page.locator('.property-field-values').count()) === 0) await row.locator('.outline-item-bullet').first().click()
  await expect(page.locator('.property-field-values', { hasText: new RegExp(`^${text}$`) })).toHaveCount(1)
}

test('Delete for good of a trashed property leaves its option that a live field names, with its text', async () => {
  const ws = await launchWith(OPTION_CASE)
  try {
    let page = ws.page
    await filmShows(page, 'Doing')
    await trash(page, STAGE)
    await expect.poll(() => org(ws)).not.toContain(`:ID: ${STAGE}`)

    await deleteTheEntryForGood(page)
    // The property is gone, its option stays: in the film's outline, written
    // in full by its id, and in the field.
    await expect.poll(() => org(ws)).toContain(`:ID: ${DOING}`)
    expect(org(ws)).not.toContain(`:ID: ${STAGE}`)
    expect(org(ws)).not.toContain(`:ID: ${OPTIONS}`)
    await filmShows(page, 'Doing')

    // A relaunch on the kept index shows the same, and so does a reopen from
    // the files with the shared record kept.
    page = await ws.relaunch()
    await filmShows(page, 'Doing')
    expect(org(ws)).toContain(`:ID: ${DOING}`)
    page = await ws.reopen()
    await filmShows(page, 'Doing')
    expect(org(ws)).toContain(`:ID: ${DOING}`)
  } finally {
    await ws.close()
  }
})

test('Delete for good of a shelf leaves the node on it that a live field came to name by a write from outside, with the row under it', async () => {
  const ws = await launchWith(SHELF_CASE)
  try {
    let page = ws.page
    await gotoSection(page, 'Notebook')
    await expect(page.locator(`.outline-item-row[data-row-block-id="${SHELF}"]`)).toHaveCount(1)
    await trash(page, SHELF)
    await expect.poll(() => org(ws)).not.toContain(`:ID: ${SHELF}`)

    // The film's `related` comes to name the node on the shelf, written
    // into the file from outside.
    const file = join(ws.dir, 'home.org')
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        `* A film\n:PROPERTIES:\n:ID: ${FILM}\n:CREATED: ${STAMP}\n:END:\n`,
        `* A film\n:PROPERTIES:\n:ID: ${FILM}\n:CREATED: ${STAMP}\n:END:\n** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n*** [[id:${RELATED}][related]]\n**** [[id:${PERSON}][Lena Varga]]\n`,
      ),
    )
    await expect.poll(() => readFileSync(file, 'utf8')).toContain(`[[id:${PERSON}]`)
    await expect(page.locator('.toast .toast-text')).toHaveText('Updated from the file: 1 heading')
    await filmShows(page, 'Lena Varga')

    await deleteTheEntryForGood(page)
    await expect.poll(() => org(ws)).toContain(`:ID: ${PERSON}`)
    expect(org(ws)).toContain(`:ID: ${PERSON_ROW}`)
    expect(org(ws)).not.toContain(`:ID: ${SHELF}`)
    await filmShows(page, 'Lena Varga')

    page = await ws.reopen()
    await filmShows(page, 'Lena Varga')
    expect(org(ws)).toContain('born in Faro')
  } finally {
    await ws.close()
  }
})
