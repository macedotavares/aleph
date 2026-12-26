// The publishing set-up's other ways (docs/plans/n4-publish.md, step 12): an
// instance that gives handles only to listed keys shows the whole key with
// Copy key, and Try again reaches the handle once the key is listed; a
// handle another person holds is taken; a handle that doesn't fit the pattern
// and an address that is no instance each read their line; and a second
// computer of the same person, approved as N1's spec approves one, opens
// straight on the dialog with the handle shown. The `@` and `@domain` around
// the Handle field, and Copy key beside the key, are held within 0.75 px of
// the text they sit beside in both themes, read from the pixels.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { REQUEST_WORD_COUNT, present } from '@aleph/shared'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { centreBelow, inkIn, textInk, type Ink } from './ink.js'
import {
  READING_LIST,
  WITHIN,
  bodyOf,
  buttonOf,
  choose,
  claimHandle,
  confirmInstance,
  dialogOf,
  envFor,
  flowToDialog,
  personOf,
  refusalOf,
  setUpIdentity,
  titleOf,
  toNotebook,
} from './publishing.js'
import { launchPeer, launchWith, type Workspace } from './workspace.js'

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

const THEMES = ['light', 'dark'] as const
/** The page follows the identity folder every 5 seconds, and a change reaches the other computer within one more. */
const WITHIN_A_TICK = 10_000

/** From "Publish…" on a computer with no identity to the handle step: N1's set-up, the sheet's check, the instance. */
async function toHandle(ws: Workspace): Promise<void> {
  await toNotebook(ws.page)
  await choose(ws.page, 'Publish…')
  await setUpIdentity(ws.page)
  await confirmInstance(ws.page, instance.domain)
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(500)
}

function expectWithin(what: string, theme: string, dy: number): void {
  console.log(`${what}, ${theme}: ${dy.toFixed(2)}px`)
  expect(Math.abs(dy), `${what}, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
}

/** The ink of what a field holds: inside its border and its corners, so the box draws none of it. */
async function fieldInk(page: Page, field: Locator): Promise<Ink> {
  const b = present(await field.boundingBox())
  return present(await inkIn(page, { x: b.x + 4, y: b.y + 3, width: b.width - 8, height: b.height - 6 }))
}

/** The `@` before the Handle field and the one starting `@domain` after it, against `@` typed in the field. */
async function holdHandleAffixes(page: Page): Promise<void> {
  const field = dialogOf(page).getByLabel('Handle', { exact: true })
  await field.fill('@@@')
  // Out of the field, so no caret draws in it.
  await page.keyboard.press('Tab')
  const affixes = dialogOf(page).locator('.publish-handle-affix')
  for (const theme of THEMES) {
    await setTheme(page, theme)
    const typed = await fieldInk(page, field)
    expectWithin('the @ before the Handle field', theme, centreBelow(await textInk(page, affixes.first(), '@'), typed))
    expectWithin('the @domain after the Handle field', theme, centreBelow(await textInk(page, affixes.last(), '@'), typed))
  }
  await setTheme(page, 'light')
}

/** Copy key against the key's first line: a capital of its label against a digit of the line. */
async function holdCopyKey(page: Page, key: string): Promise<void> {
  const digit = present(/[0-9]/.exec(key.slice(0, 16))?.[0])
  const keyText = dialogOf(page).locator('.publish-key-text')
  const button = buttonOf(page, 'Copy key')
  for (const theme of THEMES) {
    await setTheme(page, theme)
    expectWithin('Copy key beside the key', theme, centreBelow(await textInk(page, button, 'C'), await textInk(page, keyText, digit)))
  }
  await setTheme(page, 'light')
}

/** Opens Settings on its Identity page. */
async function openIdentity(page: Page): Promise<void> {
  if ((await page.locator('.settings-pane').count()) === 0) await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
}

/** The second computer asks to join, and shows its five words. */
async function asks(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: 'Ask to approve this computer', exact: true }).click({ timeout: WITHIN_A_TICK })
  await expect(page.locator('.identity-words')).toBeVisible()
  const shown = (await page.locator('.identity-words').innerText()).trim().split(/\s+/)
  expect(shown).toHaveLength(REQUEST_WORD_COUNT)
  return shown
}

/** The computer that holds the key approves another by its five words, from Settings › Identity. */
async function approveByWords(holder: Page, words: readonly string[]): Promise<void> {
  await openIdentity(holder)
  await holder.getByRole('button', { name: 'Approve a computer…', exact: true }).click()
  await expect(titleOf(holder)).toHaveText('Approve a computer')
  await dialogOf(holder).getByLabel('Words on the other computer', { exact: true }).fill(words.join(' '))
  await buttonOf(holder, 'Approve').click()
  await expect(dialogOf(holder)).toHaveCount(0)
}

async function closeSettings(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

test.describe('the publishing set-up', () => {
  test.setTimeout(180_000)

  test('1. an instance for listed keys shows the whole key with Copy key, and Try again reaches the handle once it is listed', async () => {
    await instance.restart({ registration: 'listed', wipe: true })
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await toHandle(ws)
      await holdHandleAffixes(page)
      await claimHandle(page)
      await expect(titleOf(page)).toHaveText(`${instance.domain} needs to add you first`, { timeout: WITHIN })
      await expect(bodyOf(page)).toContainText(
        `${instance.domain} gives handles only to people its operator has added. Send the operator your key, then try again.`,
      )
      const person = await personOf(page)
      await expect(dialogOf(page).locator('.publish-key-text')).toHaveText(present(person.match(/.{4}/g)).join(' '))
      await holdCopyKey(page, person)
      await buttonOf(page, 'Copy key').click()
      await expect(dialogOf(page).getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
      await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(person)
      await expect(buttonOf(page, 'Copy key')).toBeVisible({ timeout: 4_000 })

      await instance.restart({ registration: 'listed', keys: [person] })
      await buttonOf(page, 'Try again').click()
      await expect(titleOf(page)).toHaveText('What’s your handle?')
      await expect(dialogOf(page).getByLabel('Handle', { exact: true })).toHaveValue('ana')
      await buttonOf(page, 'Claim handle').click()
      await expect(titleOf(page)).toHaveText('Publish “Reading list”?', { timeout: WITHIN })
    } finally {
      await ws.close()
    }
  })

  test('2. a handle another person holds on the instance reads as taken', async () => {
    const first = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await flowToDialog(first, instance)
    } finally {
      await first.close()
    }
    const second = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await toHandle(second)
      await claimHandle(second.page, 'ana', 'Bruno Sousa')
      await expect(refusalOf(second.page)).toHaveText(`@ana is taken on ${instance.domain}. Try another handle.`, { timeout: WITHIN })
      await expect(titleOf(second.page)).toHaveText('What’s your handle?')
    } finally {
      await second.close()
    }
  })

  test('3. a handle of two characters reads the pattern’s line when the field is left, and claims nothing', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    const rule = 'Use lowercase letters, digits and hyphens, 3 to 32 characters, with a letter or digit first and last and no two hyphens in a row.'
    try {
      await toHandle(ws)
      await dialogOf(page).getByLabel('Handle', { exact: true }).fill('an')
      await expect(refusalOf(page)).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(refusalOf(page)).toHaveText(rule)
      await buttonOf(page, 'Claim handle').click()
      await expect(refusalOf(page)).toHaveText(rule)
      await expect(titleOf(page)).toHaveText('What’s your handle?')
      expect((await fetch(`${instance.origin}/v1/handles/an`)).status).not.toBe(200)
    } finally {
      await ws.close()
    }
  })

  test('4. a typed address that is no instance reads its line under the field', async () => {
    // A server that answers every request with 404, as a web host with no instance does.
    const host: Server = createServer((_, res) => {
      res.statusCode = 404
      res.end()
    })
    host.listen(0, '127.0.0.1')
    await once(host, 'listening')
    const other = `localhost:${String((host.address() as AddressInfo).port)}`
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    const { page } = ws
    try {
      await toNotebook(page)
      await choose(page, 'Publish…')
      await setUpIdentity(page)
      await expect(titleOf(page)).toHaveText('Where do you want to publish?', { timeout: WITHIN })
      await dialogOf(page).getByLabel('Instance', { exact: true }).fill(other)
      await buttonOf(page, 'Continue').click()
      await expect(refusalOf(page)).toHaveText(`${other} didn’t answer as an Aleph instance. Check the address.`, { timeout: WITHIN })
      await expect(titleOf(page)).toHaveText('Where do you want to publish?')
    } finally {
      await ws.close()
      host.close()
      await once(host, 'close')
    }
  })

  test('5. a second computer of the same person, once approved, opens Publish straight on the dialog with the handle shown', async () => {
    const ws = await launchWith(READING_LIST, { env: envFor(instance) })
    try {
      await flowToDialog(ws, instance)
      await buttonOf(ws.page, 'Cancel').click()
      await expect(dialogOf(ws.page)).toHaveCount(0)

      const peer = await launchPeer(ws, { env: envFor(instance) })
      try {
        await openIdentity(peer.page)
        await approveByWords(ws.page, await asks(peer.page))
        await expect
          .poll(async () => ((await peer.page.evaluate(() => window.aleph.identityState())) as { status: string }).status, { timeout: WITHIN_A_TICK })
          .toBe('ready')
        await closeSettings(peer.page)
        await toNotebook(peer.page)
        await choose(peer.page, 'Publish…')
        await expect(titleOf(peer.page)).toHaveText('Publish “Reading list”?', { timeout: WITHIN })
        await expect(bodyOf(peer.page)).toContainText(`Signed by this computer as Ana Lima (@ana@${instance.domain}).`, { timeout: WITHIN })
      } finally {
        await peer.close()
      }
    } finally {
      await ws.close()
    }
  })
})
