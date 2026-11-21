// A large version's scan in the jobs process (EA15b part 2e,
// docs/plans/ea15-the-budgets.md): the commit's message reads the same
// whether the job scanned its files or the commit did, a small version asks
// no job, and a scan that fails or a commit that holds the process leaves
// the scan to the commit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGit } from './git.js'
import { HISTORY_REPO, WorkspaceHistory, type HistoryOptions } from './workspace-history.js'
import { runVersionScan, type ScanFile } from './version-scan.js'
import { HOME_BLOCK_ID as HOME, LIBRARY_BLOCK_ID as LIBRARY, ROOT_BLOCK_ID as ROOT, splitText } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'

const GIT = fileURLToPath(new URL('../../../node_modules/dugite/git/bin/git', import.meta.url))
const drawer = (id: string, created = '[2026-01-05 Mon 09:00]') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n:END:\n`
/** Home with a row, and a Library of two months, 4,000 pages each, about 1.2 M characters. */
function text(label: string, gone = false): string {
  let t = `* Root\n${drawer(ROOT)}** Home\n${drawer(HOME)}*** Ana\n${drawer('ana')}** Library\n${drawer(LIBRARY)}`
  for (let m = 1; m <= 2; m++) {
    for (let n = 0; n < 4000; n++) {
      if (gone && m === 2 && n === 7) continue
      const id = `ab000000-0000-4000-a00${m}-${String(n).padStart(12, '0')}`
      t += `*** Page ${m}.${n}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-0${m}-0${(n % 9) + 1} Thu 10:00]\n:fase: [[id:ana][${n % 2 === 0 ? label : 'Other'}]]\n:END:\n`
    }
  }
  return t
}
const files = (t: string) => splitText(t, hostTimeZone())
let root: string
let clock: number
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-history-scan-'))
  clock = Date.UTC(2026, 9, 8, 9, 0, 0)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
const body = (dir: string) => createGit(GIT, join(dir, HISTORY_REPO)).runSync(['log', '-1', '--format=%s|%b', 'main'])

describe('a large version', () => {
  it('scanned by the job reads as one the commit scans itself', async () => {
    const run = async (dir: string, scan: boolean) => {
      mkdirSync(dir, { recursive: true })
      const asked: ScanFile[][] = []
      const opts: HistoryOptions = {
        gitPath: GIT,
        dir,
        build: 'b1',
        now: () => clock,
        ...(scan
          ? {
              scan: async list => {
                asked.push(list)
                return runVersionScan({ kind: 'scan', gitPath: GIT, repo: join(dir, HISTORY_REPO), files: list })
              },
            }
          : {}),
      }
      const h = WorkspaceHistory.open(opts)!
      h.record(files(text('Phase 1')), 'aleph')
      clock += 60_000
      h.saved(files(text('Phase 1 — Local', true)))
      h.commitPending()
      await h.settled()
      h.close()
      return { message: body(dir), asked }
    }
    const here = await run(join(root, 'here'), false)
    const job = await run(join(root, 'job'), true)
    expect(job.asked).toHaveLength(1)
    expect(job.asked[0]!.map(f => f.path).sort()).toEqual(['library/2026-01.org', 'library/2026-02.org'])
    const parts = (m: string) => {
      const blocks = /^Blocks: (.*)$/m.exec(m)?.[1]?.split(' ').sort()
      const pages = /^Pages: (.*)$/m.exec(m)?.[1]?.split(' ').sort()
      return { subject: m.split('|')[0], blocks, pages }
    }
    expect(parts(job.message).blocks!.length).toBe(4002)
    expect(parts(job.message)).toEqual(parts(here.message))
  }, 60_000)

  it('a small version asks no job', async () => {
    const dir = join(root, 'small')
    mkdirSync(dir, { recursive: true })
    let asked = 0
    const h = WorkspaceHistory.open({ gitPath: GIT, dir, build: 'b1', now: () => clock, scan: async () => (asked++, []) })!
    const V1 = `* Root\n${drawer(ROOT)}** Home\n${drawer(HOME)}*** Ana\n${drawer('ana')}`
    h.record(files(V1), 'aleph')
    clock += 60_000
    h.saved(files(V1.replace('*** Ana\n', '*** Ana Silva\n')))
    h.commitPending()
    await h.settled()
    h.close()
    expect(asked).toBe(0)
    expect(body(dir)).toContain('Blocks: ana')
  })

  it('a scan that fails leaves the commit to scan its files, and a commit that holds the process asks no job', async () => {
    const run = async (dir: string, how: 'fails' | 'sync') => {
      mkdirSync(dir, { recursive: true })
      let asked = 0
      const h = WorkspaceHistory.open({
        gitPath: GIT,
        dir,
        build: 'b1',
        now: () => clock,
        scan: async () => {
          asked++
          throw new Error('no process')
        },
      })!
      h.recordSync(files(text('Phase 1')), 'aleph')
      clock += 60_000
      if (how === 'sync') h.recordSync(files(text('Phase 1 — Local', true)), 'aleph')
      else {
        h.saved(files(text('Phase 1 — Local', true)))
        h.commitPending()
        await h.settled()
      }
      h.close()
      return { asked, blocks: /^Blocks: (.*)$/m.exec(body(dir))?.[1]?.split(' ').length }
    }
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await run(join(root, 'fails'), 'fails')).toEqual({ asked: 1, blocks: 4002 })
      expect(errors.mock.calls.filter(call => String(call[0]).includes('the scan of a large version failed'))).toHaveLength(1)
      expect(await run(join(root, 'sync'), 'sync')).toEqual({ asked: 0, blocks: 4002 })
    } finally {
      errors.mockRestore()
    }
  }, 60_000)
})
