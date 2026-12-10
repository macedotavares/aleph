// The Alfred step that logs a search under a row in today's day
// (`scripts/alfred-log-search.py`, backlog #66), run as Alfred runs it,
// against the local API: the first search makes the row, the next ones go
// under it, a search made while Aleph can't be reached waits in the
// workflow's cache and lands with the next, and a [[ stays as typed.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

const SCRIPT = join(import.meta.dirname, '..', 'scripts', 'alfred-log-search.py')

/** A port nothing holds now, so the user's own Aleph on 7316 never meets the test's. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => {
        resolve(port)
      })
    })
  })
}

interface Row {
  id: string
  text: string
  rows?: Row[]
}

test('an Alfred search lands under its row in today, made once, and one made while Aleph is away lands with the next', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_API_PORT: String(await freePort()) } })
  const { page } = ws
  const cache = mkdtempSync(join(tmpdir(), 'aleph-alfred-'))
  try {
    await gotoSection(page, 'Notebook')
    const on = await page.evaluate(() => window.aleph.setConnections({ api: true }))
    if (!on) throw new Error('the connections did not answer')
    const alfred = (entry: string, api = on.apiUrl) => {
      const run = spawnSync('python3', [SCRIPT, entry], {
        env: { ...process.env, ALEPH_API: api, ALEPH_TOKEN: on.token, heading: 'Searches', alfred_workflow_cache: cache },
        encoding: 'utf8',
        timeout: 20_000,
      })
      // The step hands the search on unchanged.
      expect(run.stdout).toBe(entry)
      return run
    }
    const today = async (): Promise<Row[]> => {
      const res = await fetch(`${on.apiUrl}/tools/today`, { method: 'POST', headers: { Authorization: `Bearer ${on.token}` }, body: '{}' })
      return (JSON.parse(((await res.json()) as { text: string }).text) as { rows: Row[] }).rows
    }
    const under = async () => (await today()).filter((r) => r.text === 'Searches').map((r) => (r.rows ?? []).map((c) => c.text))

    alfred('olive oil')
    expect(await under()).toEqual([['olive oil']])
    alfred('tide tables [[porto]]')
    expect(await under()).toEqual([['olive oil', 'tide tables [​[porto]]']])

    // Aleph away: the search waits, with a word in the step's log.
    const away = alfred('ferry times', 'http://127.0.0.1:1')
    expect(away.stderr).toContain('Aleph:')
    expect(readFileSync(join(cache, 'searches-waiting.txt'), 'utf8')).toBe('ferry times\n')
    expect(await under()).toEqual([['olive oil', 'tide tables [​[porto]]']])
    // The next one that reaches it brings it.
    alfred('bus to the coast')
    expect(await under()).toEqual([['olive oil', 'tide tables [​[porto]]', 'ferry times', 'bus to the coast']])
    expect(readFileSync(join(cache, 'searches-waiting.txt'), 'utf8')).toBe('')
  } finally {
    rmSync(cache, { recursive: true, force: true })
    await ws.close()
  }
})
