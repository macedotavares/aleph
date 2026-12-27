// The open job's wait for files kept online only (macedotavares/aleph-backlog#1420,
// docs/plans/files-kept-online-only.md): it counts from the last file that arrived, asks again for what is left
// whenever a read that downloads ends, and gives the open a last try once nothing has come for long enough. On fake
// timers, over real files whose bytes the fake keeps (`dataless-files.ts`).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OpenedWorkspace } from './open-workspace.js'
import { askCloudForFile, downloadByReading, isOnlineOnly, onDownloaded } from './platform.js'
import { openWhenHere, untilHere, type OpenStep } from './when-here.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../test-support/dataless-files.js'
import { download, evict } from '../../test-support/icloud-placeholders.js'

vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
  onDownloaded: vi.fn(),
}))

const QUIET = 120_000
const FILES = ['a.org', 'b.org', 'c.org']

let folder: string
/** Who hears that a read which downloads has ended. */
let listeners: Set<() => void>
const at = (name: string) => join(folder, name)
const readEnded = () => {
  for (const heard of listeners) heard()
}
const away = (names: readonly string[], code = 'ONLINE_ONLY') => new Map(names.map((name) => [name, code]))

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'aleph-when-here-'))
  for (const name of FILES) {
    writeFileSync(at(name), `* ${name}\n`)
    makeDataless(at(name))
  }
  listeners = new Set()
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.mocked(onDownloaded).mockImplementation((heard) => {
    listeners.add(heard)
    return () => void listeners.delete(heard)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  forgetDataless()
  for (const mock of [askCloudForFile, isOnlineOnly, downloadByReading, onDownloaded]) vi.mocked(mock).mockReset()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true, force: true })
})

/** The wait's answer, once it has one. */
function waitFor(files: ReadonlyMap<string, string>): { answer: () => boolean | null } {
  let answer: boolean | null = null
  void untilHere(folder, files, QUIET).then((here) => {
    answer = here
  })
  return { answer: () => answer }
}

describe('the wait for files kept online only', () => {
  it('goes on while files arrive, longer than it would wait for one, and reads none', async () => {
    const wait = waitFor(away(FILES))
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(...FILES.map(at))
    for (const name of FILES) {
      await vi.advanceTimersByTimeAsync(100_000)
      expect(wait.answer()).toBeNull()
      materialize(at(name))
    }
    await vi.advanceTimersByTimeAsync(1_000)
    expect(wait.answer()).toBe(true)
    for (const name of FILES) expect(downloadReads(at(name))).toBe(0)
    expect(listeners.size).toBe(0)
  })

  it('ends once two minutes pass with none arriving', async () => {
    const wait = waitFor(away(FILES))
    await vi.advanceTimersByTimeAsync(60_000)
    materialize(at('a.org'))
    await vi.advanceTimersByTimeAsync(119_000)
    expect(wait.answer()).toBeNull()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(wait.answer()).toBe(false)
    expect(listeners.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('asks again for what is left as soon as a read that brought files ends', async () => {
    const wait = waitFor(away(FILES))
    await vi.advanceTimersByTimeAsync(2_000)
    materialize(at('a.org'))
    readEnded()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(downloadByReading).toHaveBeenCalledTimes(2)
    expect(downloadByReading).toHaveBeenLastCalledWith(at('b.org'), at('c.org'))
    materialize(at('b.org'))
    materialize(at('c.org'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(wait.answer()).toBe(true)
  })

  it('starts no read after read offline, where each ends at once with nothing', async () => {
    vi.mocked(downloadByReading).mockImplementation(() => {
      queueMicrotask(readEnded)
    })
    const wait = waitFor(away(FILES))
    await vi.advanceTimersByTimeAsync(QUIET + 1_000)
    expect(wait.answer()).toBe(false)
    const asks = vi.mocked(downloadByReading).mock.calls.length
    expect(asks).toBeGreaterThan(10)
    expect(asks).toBeLessThanOrEqual(QUIET / 5_000 + 1)
  })

  it('asks iCloud again for a placeholder once a minute, since nothing says when it gave up', async () => {
    materialize(at('a.org'))
    evict(at('a.org'))
    const wait = waitFor(away(['a.org'], 'CLOUD_ONLY'))
    await vi.advanceTimersByTimeAsync(59_000)
    expect(askCloudForFile).toHaveBeenCalledExactlyOnceWith(at('a.org'))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(askCloudForFile).toHaveBeenCalledTimes(2)
    download(at('a.org'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(wait.answer()).toBe(true)
  })
})

describe('the open that waits', () => {
  const refused = (names: readonly string[]): OpenedWorkspace => ({ ok: false, error: new Error('away'), away: away(names), recorded: true })

  it('opens again once the files are here, told that History holds what the first one found', async () => {
    const steps: OpenStep[] = []
    const last: OpenedWorkspace = { ok: false, error: new Error('no more') }
    const done = openWhenHere(
      folder,
      (step) => {
        steps.push(step)
        return steps.length === 1 ? refused(['a.org']) : last
      },
      QUIET,
    )
    await vi.advanceTimersByTimeAsync(3_000)
    materialize(at('a.org'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await done).toBe(last)
    expect(steps).toEqual([{ away: 'wait' }, { away: 'wait', recorded: true }])
  })

  it('tries once more when nothing arrived, and takes that answer', async () => {
    const steps: OpenStep[] = []
    const done = openWhenHere(
      folder,
      (step) => {
        steps.push(step)
        return refused(['a.org'])
      },
      QUIET,
    )
    await vi.advanceTimersByTimeAsync(QUIET + 1_000)
    expect((await done).ok).toBe(false)
    expect(steps.map((step) => step.away)).toEqual(['wait', 'waited'])
  })

  it('waits for nothing when the open names nothing to wait for', async () => {
    const plain: OpenedWorkspace = { ok: false, error: new Error('NEXTCLOUD_ONLY') }
    expect(await openWhenHere(folder, () => plain, QUIET)).toBe(plain)
    expect(vi.getTimerCount()).toBe(0)
    expect(downloadByReading).not.toHaveBeenCalled()
  })
})
