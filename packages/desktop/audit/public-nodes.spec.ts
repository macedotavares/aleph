// Network with 200 public nodes (docs/plans/network-2-links.md, 2a step 5):
// what opening the page asks the main process for, and how long its last row
// takes, against the same page with none. By me's list is one call and its
// rows another, however many nodes are public. The nodes are invented, and the
// instance is the test's own.
//
//   AUDIT_SPEC=public-nodes.spec.ts AUDIT_APP=<build> pnpm efficiency

import { expect, test } from '@playwright/test'
import type { ElectronApplication } from 'playwright'
import { buttonOf, chooseEveryone, claimHandle, choose, confirmInstance, envFor, setUpIdentity, titleOf } from '../e2e/publishing.js'
import { gotoSection, launchWith } from '../e2e/workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { startScratchInstance } from '../test-support/scratch-instance.js'

const NODES = 200
const id = (n: number): string => `ac000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const heading = (level: number, title: string, of: string): string => `${'*'.repeat(level)} ${title}\n${drawer(of)}`
const TREE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  Array.from({ length: NODES }, (_, n) => heading(3, `Node ${n}`, id(n)) + heading(4, `Under ${n}`, id(1000 + n))).join('')

/** Counts every call the window makes, by channel, from here on; `take` answers the counts and starts again. */
async function counting(app: ElectronApplication): Promise<() => Promise<Record<string, number>>> {
  await app.evaluate(({ ipcMain }) => {
    const handlers: unknown = Reflect.get(ipcMain, '_invokeHandlers')
    if (!(handlers instanceof Map)) throw new Error('Electron keeps its handlers elsewhere now')
    const counts: Record<string, number> = {}
    Reflect.set(globalThis, '__counts', counts)
    for (const [channel, handler] of handlers as Map<string, (...args: unknown[]) => unknown>)
      handlers.set(channel, (...args: unknown[]) => {
        counts[channel] = (counts[channel] ?? 0) + 1
        return handler(...args)
      })
  })
  return () =>
    app.evaluate(() => {
      const counts = Reflect.get(globalThis, '__counts') as Record<string, number>
      const taken = { ...counts }
      for (const channel of Object.keys(counts)) Reflect.deleteProperty(counts, channel)
      return taken
    })
}

test('Network with 200 public nodes asks one call for the list and one for its rows', async () => {
  const instance = await startScratchInstance({ registration: 'open' })
  const ws = await launchWith(TREE, { env: envFor(instance) })
  const { page } = ws
  const byMe = page.getByRole('region', { name: 'By me', exact: true })
  try {
    const take = await counting(ws.app)
    const opened = async (rows: number) => {
      await gotoSection(page, 'Notebook')
      await page.waitForTimeout(1500)
      await take()
      const from = Date.now()
      await gotoSection(page, 'Network')
      if (rows === 0) await expect(byMe).toContainText('Nodes you share show here')
      else await expect(byMe.locator('.references-entry')).toHaveCount(rows, { timeout: 20_000 })
      const ms = Date.now() - from
      await page.waitForTimeout(500)
      return { ms, calls: await take() }
    }
    const none = await opened(0)

    await gotoSection(page, 'Notebook')
    await choose(page, 'Share…', id(0))
    await setUpIdentity(page)
    await confirmInstance(page, instance.domain)
    await claimHandle(page)
    await expect(titleOf(page)).toHaveText('Share Node 0')
    await chooseEveryone(page)
    await buttonOf(page, 'Share').click()
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    const refused = await page.evaluate(
      async (ids) => {
        const out: string[] = []
        for (const one of ids) {
          const sent = await window.aleph.publishedSend(one, false)
          if (!sent.ok) out.push(`${one}: ${sent.reason}`)
        }
        return out
      },
      Array.from({ length: NODES - 1 }, (_, n) => id(n + 1)),
    )
    expect(refused).toEqual([])

    const full = await opened(NODES)
    const sum = (calls: Record<string, number>) => Object.values(calls).reduce((a, b) => a + b, 0)
    console.log(`[public nodes] none: ${none.ms} ms, ${sum(none.calls)} calls ${JSON.stringify(none.calls)}`)
    console.log(`[public nodes] ${NODES}: ${full.ms} ms, ${sum(full.calls)} calls ${JSON.stringify(full.calls)}`)
    expect(full.calls['published:list']).toBe(1)
    const asked = Object.entries(full.calls).filter(([channel]) => channel.includes('node_entries'))
    expect(asked.map(([, n]) => n)).toEqual([1])
    // Nothing is asked once a node.
    expect(Math.max(...Object.values(full.calls))).toBeLessThan(NODES / 10)
  } finally {
    await ws.close()
    await instance.stop()
  }
})
