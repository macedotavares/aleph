// `pnpm grow-workspace --history` (scripts/grow-workspace.ts): the last
// versions of a source's History, each grown by the folder's copies, one
// version at a time into one bundle (macedotavares/aleph-backlog#168, where
// a million's History ran node's heap out after 50 versions).
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, splitText } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { copyId, grow, growHistory } from '../scripts/grow-workspace.js'

const GIT = resolve(import.meta.dirname, '../node_modules/dugite/git/bin/git')

const PAGE = '11111111-1111-4111-8111-111111111111'
const PAGE_ROW = '22222222-2222-4222-8222-222222222222'
const YEAR = '33333333-3333-4333-8333-333333333333'
const MONTH = '44444444-4444-4444-8444-444444444444'
const DAY = '55555555-5555-4555-8555-555555555555'
const DAY_ROW = '66666666-6666-4666-8666-666666666666'
const NOTE = '77777777-7777-4777-8777-777777777777'
const NEXT_YEAR = '88888888-8888-4888-8888-888888888888'
const NEXT_MONTH = '99999999-9999-4999-8999-999999999999'
const NEXT_DAY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:END:\n`
const home = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** a note on Home\n${drawer(NOTE)}`
const library = (row: string) => `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page\n${drawer(PAGE)}**** ${row}\n${drawer(PAGE_ROW)}`
const calendar = (row: string) =>
  `** Calendar\n${drawer(DAYS_BLOCK_ID)}*** 2026\n${drawer(YEAR)}**** 2026-11 November\n${drawer(MONTH)}` +
  `***** 2026-11-05 Thursday\n${drawer(DAY)}****** ${row}\n${drawer(DAY_ROW)}`

/** The source's versions, oldest first: the first has no Calendar yet, so it stays as it was. */
const VERSIONS = [
  { text: home + library('a row of the page'), message: 'History starts\n\nWriter: aleph' },
  { text: home + library('a row of the page') + calendar('a row on the day'), message: `1 node changed\n\nWriter: aleph\nBlocks: ${DAY_ROW}` },
  { text: home + library('a row of the page, longer') + calendar('a row on the day'), message: `1 node changed\n\nWriter: aleph\nBlocks: ${PAGE_ROW}` },
]

function git(gitDir: string, args: string[], cwd?: string): string {
  const run = spawnSync(GIT, ['-c', 'user.name=Probe', '-c', 'user.email=probe@example.com', ...args], {
    env: { ...process.env, GIT_DIR: gitDir, ...(cwd === undefined ? {} : { GIT_WORK_TREE: cwd }) },
    cwd,
    encoding: 'utf8',
  })
  if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr}`)
  return run.stdout
}

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-grow-test-'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** A source folder whose History holds `VERSIONS`, one commit each, in a bundle of its own. */
function sourceWithHistory(): string {
  const from = join(root, 'source')
  const work = join(root, 'work')
  const repo = join(root, 'work.git')
  mkdirSync(work, { recursive: true })
  git(repo, ['init', '--quiet', '--initial-branch=main'], work)
  for (const v of VERSIONS) {
    rmSync(work, { recursive: true, force: true })
    for (const [path, text] of splitText(v.text, hostTimeZone())) {
      mkdirSync(dirname(join(work, path)), { recursive: true })
      writeFileSync(join(work, path), text)
    }
    git(repo, ['add', '--all'], work)
    git(repo, ['commit', '--quiet', '--allow-empty', '-m', v.message], work)
  }
  mkdirSync(join(from, '.aleph', 'history'), { recursive: true })
  git(repo, ['bundle', 'create', '--quiet', join(from, '.aleph', 'history', '2026-11.bundle'), 'main'])
  return from
}

/** The grown bundle's versions, oldest first: each one's message and files. */
function grownVersions(out: string): Array<{ message: string; files: Map<string, string> }> {
  const dir = join(out, '.aleph', 'history')
  const bundles = readdirSync(dir)
  expect(bundles).toHaveLength(1)
  const repo = join(root, 'grown.git')
  git(repo, ['init', '--bare', '--quiet'])
  git(repo, ['fetch', '--quiet', '--no-tags', join(dir, bundles[0] ?? ''), 'refs/heads/main:refs/heads/main'])
  return git(repo, ['rev-list', '--reverse', 'main'])
    .split('\n')
    .filter((c) => c !== '')
    .map((commit) => {
      const files = new Map<string, string>()
      for (const path of git(repo, ['ls-tree', '-r', '--name-only', commit])
        .split('\n')
        .filter((p) => p !== '')) {
        files.set(path, git(repo, ['show', `${commit}:${path}`]))
      }
      return { message: git(repo, ['log', '-1', '--format=%B', commit]).trim(), files }
    })
}

describe('pnpm grow-workspace --history', () => {
  it('grows each of the last versions by the copies, into one bundle', async () => {
    const from = sourceWithHistory()
    const out = join(root, 'out')
    await growHistory({ from, out, last: 3, copies: 2 })
    const [first, second, third] = grownVersions(out)

    // A version with no year is kept as it was.
    expect(first?.files.has('calendar/2025-11.org')).toBe(false)
    expect(first?.message).toBe('History starts\n\nWriter: aleph')

    // Each grown version holds the year twice more, a year back each, with ids of their own.
    for (const v of [second, third]) {
      expect([...(v?.files.keys() ?? [])].filter((p) => /^calendar\/\d{4}-\d{2}\.org$/u.test(p)).sort()).toEqual([
        'calendar/2024-11.org',
        'calendar/2025-11.org',
        'calendar/2026-11.org',
      ])
      expect(v?.files.get('calendar/2025-11.org')).toContain(`:ID: ${copyId(1, DAY_ROW)}`)
      expect(v?.files.get('calendar/2024-11.org')).toContain(`:ID: ${copyId(2, DAY_ROW)}`)
      expect(v?.files.get('calendar/2024-11.org')).toContain('2024-11-05 Tuesday')
    }
    // The Library's page, copied with its rows, the change in the last version in every copy.
    const all = [...(third?.files.values() ?? [])].join('')
    for (const id of [PAGE_ROW, copyId(1, PAGE_ROW), copyId(2, PAGE_ROW)]) expect(all).toContain(`:ID: ${id}`)
    expect(all.split('a row of the page, longer')).toHaveLength(4)

    // A message names the copies of what it names, its count with them.
    expect(second?.message).toBe(`3 nodes changed\n\nWriter: aleph\nBlocks: ${DAY_ROW} ${copyId(1, DAY_ROW)} ${copyId(2, DAY_ROW)}`)
    expect(third?.message).toBe(`3 nodes changed\n\nWriter: aleph\nBlocks: ${PAGE_ROW} ${copyId(1, PAGE_ROW)} ${copyId(2, PAGE_ROW)}`)
  })

  it('takes the last N versions alone', async () => {
    const from = sourceWithHistory()
    const out = join(root, 'out')
    await growHistory({ from, out, last: 1, copies: 1 })
    const versions = grownVersions(out)
    expect(versions).toHaveLength(1)
    expect(versions[0]?.message).toBe(`2 nodes changed\n\nWriter: aleph\nBlocks: ${PAGE_ROW} ${copyId(1, PAGE_ROW)}`)
  })

  it('refuses a source with no History', async () => {
    const from = join(root, 'bare')
    mkdirSync(from, { recursive: true })
    await expect(growHistory({ from, out: join(root, 'out'), last: 1, copies: 1 })).rejects.toThrow(/no history/)
  })
})

describe('pnpm grow-workspace', () => {
  // A calendar whose last year holds one day ahead of the busy one, as a date set next
  // year makes: copies of that year, a year back each, took the busy year's number, and
  // the Calendar held two headings of it, which made every save render the folder whole
  // (backlog #1633).
  const twoYears =
    home +
    library('a row of the page') +
    calendar('a row on the day') +
    `*** 2027\n${drawer(NEXT_YEAR)}**** 2027-12 December\n${drawer(NEXT_MONTH)}***** 2027-12-03 Friday\n${drawer(NEXT_DAY)}`

  it('copies the busiest year into the years below the earliest, so no year is held twice', () => {
    const grown = grow(twoYears.split('\n'), { copies: 2 })
    const years = grown.lines.filter((l) => /^\*\*\* \d{4}$/u.test(l)).map((l) => l.slice(4))
    expect(years).toEqual(['2024', '2025', '2026', '2027'])
    expect(grown.year).toBe(2026)
    const files = splitText(grown.lines.join('\n'), hostTimeZone())
    expect(files.get('calendar/2025-11.org')).toContain(`:ID: ${copyId(1, DAY_ROW)}`)
    expect(files.get('calendar/2024-11.org')).toContain('2024-11-05 Tuesday')
    expect(files.get('calendar/2026-11.org')).not.toContain(copyId(1, DAY_ROW))
  })
})
