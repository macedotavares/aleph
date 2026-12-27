// A file whose bytes iCloud keeps online only is downloaded by a read of its own and read once it is down
// (macedotavares/aleph-backlog#1399, docs/plans/icloud-placeholders-reads.md). Since macOS 14 a file iCloud keeps
// online only keeps its name, size and time, and a read downloads it, holding the reader meanwhile (Apple's TN3150).
// Aleph finds such a file before it reads it, has `/bin/cat` read it in a process of its own, and reads it once it is
// down: the session logs it `reads again`. A read on Aleph's main process would show the page too, and log nothing.
//
// An open reads only what changed (#1423, docs/plans/files-kept-online-only.md), so the trash, a file of the Graph's
// places and an earlier month's bundle of the history, taken online only while Aleph is closed, stay so through an open.
//
// It needs iCloud Drive: the workspace is made there for the run and removed after. It runs only with
// ALEPH_E2E_ICLOUD=1 on a Mac signed in to iCloud Drive (docs/testing.md); the ratchet counts a skipped test, so none
// is written elsewhere.

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { waitForGraph, waitForSettled } from './graph.js'
import { fileHolding, gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'
import { present } from '@aleph/shared'

const ICLOUD_DRIVE = join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
const STAMP = '[2026-10-05 Mon 09:00]'
const { drawer } = madeAt(STAMP)
const OCTOBER = 'oo000000-0000-4000-a000-000000000001'
const SEPTEMBER = 'oo000000-0000-4000-a000-000000000002'
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** A page of October\n${drawer(OCTOBER)}`

const LOST = 'ee000000-0000-4000-a000-000000000003'
const ringed = (n: number) => `ee000000-0000-4000-a000-00000000001${String(n % 6)}`
/** The same workspace with rows in Home: one to trash, and six linked in a ring, whose layout the Graph keeps in the folder. */
const WITH_ROWS = ORG.replace(
  '** Library\n',
  `*** A row to lose\n${drawer(LOST)}` +
    [0, 1, 2, 3, 4, 5].map((n) => `*** Row ${String(n)} [[id:${ringed(n + 1)}][the next]]\n${drawer(ringed(n))}`).join('') +
    '** Library\n',
)

/** iCloud's call that sends a file's bytes back to the cloud and leaves its name: the Finder's Remove Download. */
const EVICT =
  'function run(argv) { ObjC.import("Foundation"); return $.NSFileManager.defaultManager.evictUbiquitousItemAtURLError($.NSURL.fileURLWithPath(argv[0]), null) ? "evicted" : "kept" }'

/** Whether `file`'s bytes are online only: its flags hold SF_DATALESS. */
const dataless = (file: string): boolean =>
  (Number.parseInt(execFileSync('/usr/bin/stat', ['-f', '%Xf', file], { encoding: 'utf8' }).trim(), 16) & 0x40000000) !== 0

/** `file` evicted once iCloud has uploaded it: asked every 2 s, for 3 minutes at most. */
async function evictOnceUploaded(file: string): Promise<void> {
  const until = Date.now() + 180_000
  while (!dataless(file)) {
    if (Date.now() > until) throw new Error(`iCloud did not take ${file} online only within 3 minutes`)
    execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', EVICT, file])
    await new Promise((done) => setTimeout(done, 2_000))
  }
}

if (process.env['ALEPH_E2E_ICLOUD'] === '1' && existsSync(ICLOUD_DRIVE)) {
  test('a month iCloud keeps online only is downloaded by a read of its own and read once it is down', async () => {
    test.setTimeout(420_000)
    const ws = await launchWith(ORG, { parent: ICLOUD_DRIVE })
    try {
      await gotoSection(ws.page, 'Library')
      await expect(ws.page.locator('.app-main').getByText('A page of October')).toBeVisible()
      const september = join(ws.dir, 'library', '2026-09.org')
      // A month made on another computer while this one was closed, which iCloud keeps online only here.
      const page = await ws.relaunch(async () => {
        const october = readFileSync(fileHolding(ws.dir, OCTOBER), 'utf8')
        writeFileSync(
          september,
          october.replace(OCTOBER, SEPTEMBER).replace('A page of October', 'A page of September').replaceAll('2026-10-05 Mon', '2026-09-07 Mon'),
        )
        await evictOnceUploaded(september)
      })
      await expect.poll(() => ws.lines.some((line) => line.includes('library/2026-09.org reads again')), { timeout: 120_000 }).toBe(true)
      expect(dataless(september)).toBe(false)
      await gotoSection(page, 'Library')
      await expect(page.locator('.app-main').getByText('A page of September')).toBeVisible()
      expect(ws.lastOpen()).toBe('kept')
    } finally {
      await ws.close()
    }
  })

  test('the trash, the Graph’s places and an old bundle kept online only stay so through an open (#1423)', async () => {
    test.setTimeout(900_000)
    const ws = await launchWith(WITH_ROWS, { parent: ICLOUD_DRIVE })
    try {
      // A trash file, and the Graph's places, written once its first layout rests.
      await gotoSection(ws.page, 'Notebook')
      await ws.page.locator('.block-editor-input', { hasText: /^A row to lose$/ }).click()
      await ws.page.keyboard.press('ControlOrMeta+Shift+Backspace')
      const trash = join(ws.dir, '.aleph', 'trash.org')
      await expect.poll(() => existsSync(trash) && readFileSync(trash, 'utf8').includes(LOST)).toBe(true)
      await gotoSection(ws.page, 'Graph')
      await waitForGraph(ws.page)
      await waitForSettled(ws.page)
      const places = join(ws.dir, '.aleph', 'graph-places')
      await expect.poll(() => existsSync(places), { timeout: 15_000 }).toBe(true)

      const history = join(ws.dir, '.aleph', 'history')
      const old = join(history, '2020-01.bundle')
      // An earlier month's bundle, which the next open reads in and lists.
      await ws.relaunch(() => {
        copyFileSync(join(history, present(readdirSync(history).find((name) => name.endsWith('.bundle')))), old)
        return Promise.resolve()
      })
      let evicted: string[] = []
      const page = await ws.relaunch(async () => {
        evicted = [trash, join(places, present(readdirSync(places).find((name) => name.endsWith('.json')))), old]
        for (const file of evicted) await evictOnceUploaded(file)
      })
      expect(ws.lastOpen()).toBe('kept')
      await gotoSection(page, 'Trash')
      await expect(page.locator('.trash-entry')).toHaveCount(1)
      // Two of the session's looks at the folder, 5 s apart, and a quit.
      await page.waitForTimeout(12_000)
      expect(
        evicted.filter((file) => !dataless(file)),
        'downloaded by the open',
      ).toEqual([])
      await ws.relaunch(() => {
        expect(
          evicted.filter((file) => !dataless(file)),
          'downloaded by the quit',
        ).toEqual([])
        return Promise.resolve()
      })
    } finally {
      await ws.close()
    }
  })
}
