// The bundles an earlier session read in or wrote (macedotavares/aleph-backlog#1423,
// docs/plans/files-kept-online-only.md): the repo lists each with its refs, size and time, so a new session runs no
// git for one as listed, neither reads nor asks for one gone online only since, and goes on writing this month's
// without repeating an earlier month's versions. One that changed is read in, and a list that is lost, doesn't read
// or says more than the repo holds costs one reading in. These run the git the app ships, each command counted.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, splitText } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { createGit } from './git.js'
import { HISTORY_REPO, historyBundleDir, WorkspaceHistory } from './workspace-history.js'
import { GIT } from '../../../test-support/session-waits.js'
import { download, evict } from '../../../test-support/icloud-placeholders.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless } from '../../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from '../platform.js'

/** The git commands run, each as its arguments. */
const ran = vi.hoisted(() => ({ commands: [] as string[] }))
vi.mock('node:fs', async (original) => (await import('../../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('node:child_process', async (original) => {
  const programs = (await import('../../../test-support/dataless-files.js')).withDatalessPrograms(await original<typeof import('node:child_process')>())
  const counted =
    (start: unknown) =>
    (program: unknown, args: unknown, ...rest: unknown[]): unknown => {
      if (Array.isArray(args)) ran.commands.push(args.join(' '))
      return (start as (...all: unknown[]) => unknown)(program, args, ...rest)
    }
  return { ...programs, execFile: counted(programs.execFile), spawnSync: counted(programs.spawnSync) }
})
vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const ANA = 'af000000-0000-4000-a000-000000000001'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-05 Sat 09:00]\n:END:\n`
const files = (name: string) => splitText(`* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** ${name}\n${drawer(ANA)}`, hostTimeZone())
const SEPTEMBER = Date.UTC(2026, 8, 20, 9)
const OCTOBER = Date.UTC(2026, 9, 8, 9)

let root: string
let folder: string
let clock: number
const open: WorkspaceHistory[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-bundles-known-'))
  folder = join(root, 'workspace')
  mkdirSync(folder)
  clock = SEPTEMBER
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  for (const h of open.splice(0)) h.close()
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** The history of the computer `name` over the shared folder, and the git commands its open ran. */
function historyOf(name: string, bundlesRead = false): { h: WorkspaceHistory; commands: string[] } {
  mkdirSync(join(root, name), { recursive: true })
  ran.commands = []
  const h = present(
    WorkspaceHistory.open({
      gitPath: GIT,
      dir: join(root, name),
      build: 'b1',
      now: () => clock,
      bundles: historyBundleDir(folder),
      bundlesRead,
      zone: 'Europe/Lisbon',
    }),
  )
  open.push(h)
  return { h, commands: [...ran.commands] }
}
const bundleOf = (month: string) => join(historyBundleDir(folder), `${month}.bundle`)
const [september, october] = ['2026-09', '2026-10'] as const
const listOf = (name: string) => join(root, name, HISTORY_REPO, 'aleph-bundles.json')
const versions = (name: string) =>
  createGit(GIT, join(root, name, HISTORY_REPO))
    .runSync(['log', '--format=%H', '--all'])
    .split('\n')
    .filter((v) => v !== '')
/** The commits a bundle needs the repo to hold: its header's `-` lines. */
const needs = (path: string) =>
  present(readFileSync(path, 'latin1').split('\n\n')[0])
    .split('\n')
    .filter((line) => line.startsWith('-'))
const asked = () => [...vi.mocked(downloadByReading).mock.calls.flat(), ...vi.mocked(askCloudForFile).mock.calls.flat()]
/** The commands that name a bundle in the folder. */
const onBundles = (commands: readonly string[]) => commands.filter((c) => c.includes(historyBundleDir(folder)))

/** The computer `a`, with a version in September and another in October, each in its month's bundle; closed. */
async function twoMonths(): Promise<void> {
  const { h } = historyOf('a')
  h.recordAll(files('Ana'), 'aleph')
  h.bundle()
  await h.settled()
  clock = OCTOBER
  h.recordAll(files('Ana Silva'), 'aleph')
  h.close()
  expect(existsSync(bundleOf(september)) && existsSync(bundleOf(october))).toBe(true)
}
/** Every bundle at a time of whole seconds, `second` of a made-up hour, and read in so by `name`, a session of its own. */
function wholeSeconds(name: string, second = 0): void {
  for (const month of [september, october])
    utimesSync(bundleOf(month), new Date(Date.UTC(2026, 9, 7, 9, 0, second)), new Date(Date.UTC(2026, 9, 7, 9, 0, second)))
  historyOf(name).h.close()
}

describe('a bundle an earlier session read in or wrote', () => {
  it('runs no git at the next open, on the computer that wrote it and on one that read it in', async () => {
    await twoMonths()
    expect(historyOf('a').commands).toEqual([])
    expect(onBundles(historyOf('b').commands)).toHaveLength(4)
    expect(historyOf('b').commands).toEqual([])
    expect(versions('b')).toEqual(versions('a'))
  })

  it('is known to the session that opens after the jobs process read it in', async () => {
    await twoMonths()
    historyOf('b')
    const { h } = historyOf('b', true)
    ran.commands = []
    h.recordAll(files('Ana Silva Dias'), 'aleph')
    h.bundle()
    await h.settled()
    expect(ran.commands.filter((c) => /list-heads|fetch/u.test(c))).toEqual([])
    expect(versions('b')).toHaveLength(3)
  })

  it.each(['its bytes online only', 'a placeholder'] as const)(
    'gone online only since (%s), an earlier month’s holds nothing back and is not asked for',
    async (kept) => {
      await twoMonths()
      wholeSeconds('a')
      if (kept === 'a placeholder') evict(bundleOf(september))
      else evictBytes(bundleOf(september))
      const before = readFileSync(bundleOf(october))
      const { h, commands } = historyOf('a')
      expect(commands).toEqual([])
      h.recordAll(files('Ana Silva Dias'), 'aleph')
      h.bundle()
      await h.settled()
      expect(downloadReads(bundleOf(september))).toBe(0)
      expect(asked()).toEqual([])
      expect(readFileSync(bundleOf(october)).equals(before)).toBe(false)
      // What it needs is September's last version: it repeats none.
      expect(needs(bundleOf(october))).toHaveLength(1)
      if (kept === 'a placeholder') download(bundleOf(september))
    },
  )

  it('that changed and is online only is asked for, and holds this month’s back as one never read in', async () => {
    await twoMonths()
    wholeSeconds('a')
    makeDataless(bundleOf(september))
    const before = readFileSync(bundleOf(october))
    const { h } = historyOf('a')
    h.recordAll(files('Ana Silva Dias'), 'aleph')
    h.bundle()
    await h.settled()
    expect(downloadReads(bundleOf(september))).toBe(0)
    expect(asked()).toEqual([bundleOf(september)])
    expect(readFileSync(bundleOf(october)).equals(before)).toBe(true)
  })

  it('that another computer wrote since is read in at the open, alone', async () => {
    await twoMonths()
    historyOf('b').h.close()
    const { h } = historyOf('a')
    h.recordAll(files('Ana Silva Dias'), 'aleph')
    h.close()
    const { h: b, commands } = historyOf('b')
    expect(b.fromBundle).toBe(true)
    expect(onBundles(commands).every((c) => c.includes(bundleOf(october)))).toBe(true)
    expect(onBundles(commands)).toHaveLength(2)
    expect(versions('b')).toEqual(versions('a'))
  })
})

describe('the list of the bundles read in', () => {
  it.each(['lost', 'unreadable', 'another shape'] as const)('%s, costs one reading in', async (how) => {
    await twoMonths()
    if (how === 'lost') rmSync(listOf('a'))
    else writeFileSync(listOf('a'), how === 'unreadable' ? '{"2026-09.bundle": {' : '{"2026-09.bundle": "af", "2026-10.bundle": null}')
    // What each holds the repo has: its heads are listed, and nothing is fetched.
    expect(onBundles(historyOf('a').commands)).toEqual([september, october].map((month) => `bundle list-heads ${bundleOf(month)}`))
    expect(historyOf('a').commands).toEqual([])
  })

  it('that names versions the repo lacks is let go before anything is made of it: they are read in, and no line starts anew', async () => {
    await twoMonths()
    historyOf('b').h.close()
    const list = readFileSync(listOf('b'))
    // The repo made again, the list of the last one in it.
    rmSync(join(root, 'b', HISTORY_REPO), { recursive: true })
    createGit(GIT, join(root, 'b', HISTORY_REPO)).runSync(['init', '--bare', '--quiet', '--template=', '--initial-branch=main'])
    writeFileSync(listOf('b'), list)
    const { h } = historyOf('b')
    h.recordAll(files('Ana Silva Dias'), 'aleph')
    await h.settled()
    expect(versions('b')).toHaveLength(3)
    expect(versions('b').slice(1)).toEqual(versions('a'))
  })

  it('holds the size and time of the bundle written', async () => {
    await twoMonths()
    const listed = JSON.parse(readFileSync(listOf('a'), 'utf8')) as Record<string, { size: number; mtimeMs: number }>
    const { size, mtimeMs } = statSync(bundleOf(october))
    expect(listed[`${october}.bundle`]).toMatchObject({ size, mtimeMs })
  })
})
