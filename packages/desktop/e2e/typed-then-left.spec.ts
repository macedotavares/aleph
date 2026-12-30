// The fields that save when they are left keep their text when the window goes
// first (backlog #2266): the workspace's name, a property's settings, a file
// node's name, the publishing name, a link's label, a date's picker and a
// node's other names (#2297). Each case types and goes
// with the caret still in the field, then reads what was saved with the app
// gone and the app opened again. Beside them: a value the field refuses is
// dropped, an untouched field writes nothing, and a hand-over that no switch
// follows leaves the field as it was, its leave saving nothing twice.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { drawer, heading } from '../test-support/org-headings.js'
import { envFor, NAME, publishList, READING_LIST } from './publishing.js'
import { editorOf } from './rows.js'
import { gotoSection, launchWith, workspaceHash, workspaceText, type Workspace } from './workspace.js'

const HOME_ROWS = drawer('00000000-0000-0000-0000-000000000001') + '** Home\n' + drawer('00000000-0000-0000-0000-000000000008')

/** A hand-over no quit, close or switch follows, as before a switch the person cancels. The main process ignores its answer. */
const handOverAndStay = (ws: Workspace) =>
  ws.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('aleph:hand-over', 1_000_000)
  })

/** A quit with the caret where it is, `saved` read with the app gone, then `shown` once it opens again. */
async function quitThenOpen(ws: Workspace, saved: () => void, shown: (page: Page) => Promise<void>): Promise<void> {
  const page = await ws.relaunch(() => {
    saved()
    return Promise.resolve()
  })
  await shown(page)
}

// --- The workspace's name (Settings › Workspace), kept in `.aleph/settings.json`, its folder renamed with it.

async function workspaceNameField(page: Page) {
  await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Workspace' }).click()
  return page.getByLabel('Workspace name')
}

async function namedWorkspace(run: (ws: Workspace, parent: string) => Promise<void>): Promise<void> {
  // In a folder of its own, the app's data outside it: the workspace's folder moves.
  const parent = mkdtempSync(join(tmpdir(), 'aleph-e2e-left-'))
  const ws = await launchWith(`* Root\n${HOME_ROWS}`, { parent })
  try {
    await run(ws, parent)
  } finally {
    await ws.close()
    rmSync(parent, { recursive: true, force: true })
  }
}

const settingsFile = (dir: string) => join(dir, '.aleph', 'settings.json')

test('a workspace name typed and quit at once is its name, and its folder’s', async () => {
  await namedWorkspace(async (ws, parent) => {
    await (await workspaceNameField(ws.page)).fill('Harbour studio')
    await quitThenOpen(
      ws,
      () => {
        expect(readdirSync(parent)).toEqual(['Harbour studio'])
        expect(readFileSync(settingsFile(join(parent, 'Harbour studio')), 'utf8')).toContain('"Harbour studio"')
      },
      async (page) => {
        await expect(await workspaceNameField(page)).toHaveValue('Harbour studio')
      },
    )
  })
})

test('a workspace name field left untouched writes nothing at a quit', async () => {
  await namedWorkspace(async (ws, parent) => {
    await (await workspaceNameField(ws.page)).click()
    const written = () => {
      const file = settingsFile(ws.dir)
      return existsSync(file) ? `${statSync(file).mtimeMs} ${readFileSync(file, 'utf8')}` : 'none'
    }
    const before = written()
    const folders = readdirSync(parent)
    await quitThenOpen(
      ws,
      () => {
        expect(written()).toBe(before)
        expect(readdirSync(parent)).toEqual(folders)
      },
      async () => {},
    )
  })
})

// --- A property's settings, kept in its definition's drawer.

const STAGE = 'f2266000-0000-4000-a000-000000000001'
const NOTE = 'f2266000-0000-4000-a000-000000000002'
const PROPERTIES =
  `* Root\n${HOME_ROWS}` +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'trip', 'f2266000-0000-4000-a000-000000000010') +
  heading(4, 'Fields', 'f2266000-0000-4000-a000-000000000011', ':KIND: fields\n') +
  `***** [[ref:${STAGE}][stay]]\n` +
  heading(3, 'errand', 'f2266000-0000-4000-a000-000000000012') +
  heading(4, 'Fields', 'f2266000-0000-4000-a000-000000000013', ':KIND: fields\n') +
  `***** [[ref:${STAGE}][stay]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'stay', STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n') +
  heading(3, 'remark', NOTE, ':TYPE: free\n:MULTI: false\n:DEFAULT: later\n')

/** The drawer of the definition `name`, as the file holds it. */
const definition = (ws: Workspace, name: string) => workspaceText(ws.dir).split(`*** ${name}\n`)[1]?.split(':END:')[0] ?? ''

async function openDefinition(page: Page, name: string): Promise<void> {
  await gotoSection(page, 'Properties')
  const field = page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${name}$`) }) })
    .first()
  await field.locator('.outline-item-bullet').first().click()
}

const defaultField = (page: Page) => page.getByRole('textbox', { name: 'Default', exact: true })
const listedField = (page: Page) => page.getByRole('textbox', { name: 'Listed on the value as', exact: true })
const listedForTag = (page: Page) => page.getByRole('textbox', { name: 'Listed on the value as, for errand', exact: true })

for (const { what, property, field, typed, key } of [
  { what: 'default', property: 'remark', field: defaultField, typed: 'tomorrow', key: ':DEFAULT: tomorrow\n' },
  { what: 'heading on the value', property: 'stay', field: listedField, typed: 'Guests', key: ':INVERSE: Guests\n' },
  { what: 'heading for one tag', property: 'stay', field: listedForTag, typed: 'Chores', key: ':INVERSE_FOR: #errand "Chores"\n' },
]) {
  test(`a property’s ${what} typed and quit at once is kept`, async () => {
    const ws = await launchWith(PROPERTIES)
    try {
      await openDefinition(ws.page, property)
      await field(ws.page).fill(typed)
      await quitThenOpen(
        ws,
        () => {
          expect(definition(ws, property)).toContain(key)
        },
        async (page) => {
          await openDefinition(page, property)
          await expect(field(page)).toHaveValue(typed)
        },
      )
    } finally {
      await ws.close()
    }
  })
}

test('a property’s settings left untouched write nothing at a quit', async () => {
  const ws = await launchWith(PROPERTIES)
  try {
    await openDefinition(ws.page, 'remark')
    await defaultField(ws.page).click()
    const before = workspaceHash(ws.dir)
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceHash(ws.dir)).toBe(before)
      },
      async () => {},
    )
  } finally {
    await ws.close()
  }
})

test('a heading handed over keeps its field, and leaving it adds no second undo step', async () => {
  const ws = await launchWith(PROPERTIES)
  try {
    await openDefinition(ws.page, 'stay')
    await listedField(ws.page).fill('Guests')
    await handOverAndStay(ws)
    await expect.poll(() => definition(ws, 'stay')).toContain(':INVERSE: Guests\n')
    await expect(listedField(ws.page)).toBeFocused()
    await ws.page.keyboard.press('Enter')
    await ws.page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => definition(ws, 'stay')).not.toContain(':INVERSE:')
  } finally {
    await ws.close()
  }
})

// --- A file node's name: the file in assets/, and every link to it.

const PICTURE = 'f2266000-0000-4000-a000-000000000020'
const MENTION = 'f2266000-0000-4000-a000-000000000021'
const PICTURES = `* Root\n${HOME_ROWS}*** [[file:assets/beach.png][beach.png]]\n${drawer(PICTURE)}*** Went to the [[id:${PICTURE}][beach.png]] today\n${drawer(MENTION)}`
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const stemOf = (page: Page) => page.locator('.hoist-title--file .hoist-title-stem')
const asset = (ws: Workspace, name: string) => existsSync(join(ws.dir, 'assets', name))

/** The picture's page, the caret in its title with `text` typed over the name. */
async function typeFileName(ws: Workspace, text: string): Promise<void> {
  mkdirSync(join(ws.dir, 'assets'), { recursive: true })
  writeFileSync(join(ws.dir, 'assets', 'beach.png'), PNG)
  await gotoSection(ws.page, 'Notebook')
  await editorOf(ws.page, MENTION).locator('.file-chip').click()
  await ws.page.keyboard.press('ControlOrMeta+.')
  await stemOf(ws.page).click()
  await stemOf(ws.page).evaluate((el) => {
    getSelection()?.selectAllChildren(el)
  })
  await ws.page.keyboard.type(text)
}

function expectRenamed(ws: Workspace): void {
  expect(asset(ws, 'praia.png')).toBe(true)
  expect(asset(ws, 'beach.png')).toBe(false)
  expect(workspaceText(ws.dir)).toContain(`Went to the [[id:${PICTURE}][praia.png]] today`)
}

test('a file name typed and quit at once renames the file and its links', async () => {
  const ws = await launchWith(PICTURES)
  try {
    await typeFileName(ws, 'praia')
    await quitThenOpen(
      ws,
      () => {
        expectRenamed(ws)
      },
      async (page) => {
        await gotoSection(page, 'Notebook')
        await expect(editorOf(page, MENTION).locator('.file-chip')).toContainText('praia.png')
      },
    )
  } finally {
    await ws.close()
  }
})

test('a file name typed as its window closes renames the file', async () => {
  const ws = await launchWith(PICTURES)
  try {
    await typeFileName(ws, 'praia')
    const closed = ws.page.waitForEvent('close')
    await ws.app.evaluate(({ BrowserWindow }) => {
      setImmediate(() => {
        BrowserWindow.getAllWindows()[0]?.close()
      })
    })
    await closed
    await expect.poll(() => asset(ws, 'praia.png')).toBe(true)
    await ws.relaunch()
    expectRenamed(ws)
  } finally {
    await ws.close()
  }
})

test('a file name typed before a switch to another workspace renames the file in its own', async () => {
  const ws = await launchWith(PICTURES)
  try {
    const other = join(ws.dir, 'userdata', 'other')
    mkdirSync(other)
    await typeFileName(ws, 'praia')
    await ws.page.evaluate((dir) => window.aleph.createWorkspace(`${dir}/Allotment`), other)
    await expect.poll(() => asset(ws, 'praia.png')).toBe(true)
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${PICTURE}][praia.png]]`)
    expect(workspaceText(join(other, 'Allotment'))).not.toContain('praia')
  } finally {
    await ws.close()
  }
})

test('a file name emptied is dropped at a quit', async () => {
  const ws = await launchWith(PICTURES)
  try {
    await typeFileName(ws, ' ')
    // Handed over with no leave: nothing renamed, and the field keeps what is typed.
    await handOverAndStay(ws)
    await expect(stemOf(ws.page)).toBeFocused()
    await expect(stemOf(ws.page)).not.toContainText('beach')
    const before = workspaceHash(ws.dir)
    await quitThenOpen(
      ws,
      () => {
        expect(asset(ws, 'beach.png')).toBe(true)
        expect(workspaceHash(ws.dir)).toBe(before)
      },
      async () => {},
    )
  } finally {
    await ws.close()
  }
})

// --- A link's label (Edit label, Edit link), kept in the text of the row that holds it.

const DUNE = 'f2266000-0000-4000-a000-000000000030'
const LINKS = `* Root\n${HOME_ROWS}*** Dune\n${drawer(DUNE)}*** Read [[id:${DUNE}][Dune]] next\n${drawer('f2266000-0000-4000-a000-000000000031')}*** See [[https://example.com/tides][tides]] too\n${drawer('f2266000-0000-4000-a000-000000000032')}`

async function openLabel(page: Page, selector: string, item: string) {
  await gotoSection(page, 'Notebook')
  await page.locator(`.block-editor-input ${selector}`).first().click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: item }).click()
  const field = page.getByRole('textbox', { name: 'Link label' })
  await expect(field).toBeFocused()
  return field
}

const pillOf = `.inline-link[data-link-id="${DUNE}"]`

test('a link’s label typed and quit at once is kept', async () => {
  const ws = await launchWith(LINKS)
  try {
    await (await openLabel(ws.page, pillOf, 'Edit label')).fill('the book')
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceText(ws.dir)).toContain(`*** Read [[id:${DUNE}][the book]] next`)
      },
      async (page) => {
        await gotoSection(page, 'Notebook')
        await expect(page.locator(`.block-editor-input ${pillOf}`)).toHaveText('the book')
      },
    )
  } finally {
    await ws.close()
  }
})

test('a label panel left untouched writes nothing at a quit', async () => {
  const ws = await launchWith(LINKS)
  try {
    await openLabel(ws.page, pillOf, 'Edit label')
    const before = workspaceHash(ws.dir)
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceHash(ws.dir)).toBe(before)
      },
      async () => {},
    )
  } finally {
    await ws.close()
  }
})

test('a label handed over keeps its panel, and leaving it adds no second undo step', async () => {
  const ws = await launchWith(LINKS)
  try {
    const field = await openLabel(ws.page, pillOf, 'Edit label')
    await field.fill('the book')
    await handOverAndStay(ws)
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${DUNE}][the book]]`)
    await expect(field).toBeFocused()
    await ws.page.keyboard.press('Enter')
    await ws.page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${DUNE}][Dune]]`)
  } finally {
    await ws.close()
  }
})

test('a web link’s label handed over is still edited by what is typed next', async () => {
  const ws = await launchWith(LINKS)
  try {
    const field = await openLabel(ws.page, '.web-link', 'Edit link')
    await field.fill('tide')
    await handOverAndStay(ws)
    await expect.poll(() => workspaceText(ws.dir)).toContain('[[https://example.com/tides][tide]]')
    await expect(field).toBeFocused()
    await ws.page.keyboard.type(' tables')
    await ws.page.keyboard.press('Enter')
    await expect.poll(() => workspaceText(ws.dir)).toContain('[[https://example.com/tides][tide tables]]')
  } finally {
    await ws.close()
  }
})

// --- The publishing name (Settings › Identity), signed into the person's card.

test.describe('the publishing name', () => {
  let instance: ScratchInstance
  test.beforeAll(async () => {
    instance = await startScratchInstance({ registration: 'open' })
  })
  test.beforeEach(async () => {
    await instance.restart({ registration: 'open', wipe: true })
  })
  test.afterAll(async () => {
    await instance.stop()
  })

  async function nameField(page: Page) {
    if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
    return page.getByRole('textbox', { name: 'Your name', exact: true })
  }

  for (const { what, typed, kept } of [
    { what: 'typed and quit at once is kept', typed: 'Ana Ferreira', kept: 'Ana Ferreira' },
    { what: 'with an @, quit at once, is dropped', typed: 'Ana@Ferreira', kept: NAME },
  ]) {
    test(`a publishing name ${what}`, async () => {
      const ws = await launchWith(READING_LIST, { env: envFor(instance) })
      try {
        await publishList(ws, instance)
        const field = await nameField(ws.page)
        await expect(field).toHaveValue(NAME)
        await field.fill(typed)
        const page = await ws.relaunch()
        await expect(await nameField(page)).toHaveValue(kept)
      } finally {
        await ws.close()
      }
    })
  }
})

// --- A date's picker and Other names (backlog #2297).

const WHEN = 'f2297000-0000-4000-a000-000000000001'
const MEETING = 'f2297000-0000-4000-a000-000000000002'
const DATED =
  `* Root\n${HOME_ROWS}` +
  heading(3, 'Meeting', MEETING, ':when: <2026-10-01 Thu>\n') +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'when', WHEN, ':TYPE: date\n:MULTI: false\n')

async function openMeetingsDate(page: Page) {
  await gotoSection(page, 'Notebook')
  const meeting = page.locator('.outline-item', { has: editorOf(page, MEETING) }).first()
  await meeting.locator('.outline-item-bullet').first().click()
  return meeting.locator('.outline-item-row[data-property-value-id]').first()
}

test('a time typed in a date’s picker and quit at once is kept', async () => {
  const ws = await launchWith(DATED)
  try {
    const value = await openMeetingsDate(ws.page)
    await value.locator('.date-property-trigger').click()
    await ws.page.getByLabel('Start time').fill('14:30')
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceText(ws.dir)).toContain('<2026-10-01 Thu 14:30>')
      },
      async (page) => {
        await expect((await openMeetingsDate(page)).locator('.pill-widget .clone-pill')).toContainText('14:30')
      },
    )
  } finally {
    await ws.close()
  }
})

test('a date’s picker left untouched writes nothing at a quit', async () => {
  const ws = await launchWith(DATED)
  try {
    const value = await openMeetingsDate(ws.page)
    await value.locator('.date-property-trigger').click()
    await ws.page.getByLabel('Start time').click()
    const before = workspaceHash(ws.dir)
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceHash(ws.dir)).toBe(before)
      },
      () => Promise.resolve(),
    )
  } finally {
    await ws.close()
  }
})

test('a name typed under Other names and quit at once is kept', async () => {
  const ws = await launchWith(DATED)
  try {
    await gotoSection(ws.page, 'Notebook')
    await editorOf(ws.page, MEETING).click({ button: 'right' })
    await ws.page.locator('.block-context-menu-item', { hasText: 'Other names…' }).click()
    await ws.page.getByLabel('Add another name').fill('Standup')
    await quitThenOpen(
      ws,
      () => {
        expect(workspaceText(ws.dir)).toMatch(/:ALIASES: Standup\n/)
      },
      () => Promise.resolve(),
    )
  } finally {
    await ws.close()
  }
})
