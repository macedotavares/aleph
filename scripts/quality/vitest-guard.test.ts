// The unit-test guard's line (packages/desktop/scripts/vitest-guarded.sh,
// macedotavares/aleph-backlog#1895): the runs that wait are served in the
// order they came, a waiter that died leaves no ticket in the way, and a second
// run takes slot 2 only when memory allows, while the full suite runs alone.
// Each case copies the script into a temporary folder beside a fake vitest that
// holds its slot until the test releases it, and points the script at a lock
// root in that folder, so the Mac's own lock is never read or written.

import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SCRIPT = path.join(root, 'packages/desktop/scripts/vitest-guarded.sh')

// The run's name is its last argument. It writes when it starts and when it
// ends, and waits for its release file in between.
const FAKE_VITEST = `#!/bin/bash
for name; do :; done
echo "start $name" >> "$GUARD_TRACE"
until [ -e "$GUARD_RELEASE/$name" ]; do sleep 0.05; done
echo "end $name" >> "$GUARD_TRACE"
`

// Long enough for a waiter to try a dozen times at the test's pace of 50 ms.
const A_DOZEN_TRIES = 600

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function until(what: string, check: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error(`waited ${String(ms)} ms for ${what}`)
    await pause(25)
  }
}

const exited = (child: ChildProcess): Promise<number | null> =>
  child.exitCode !== null || child.signalCode !== null ? Promise.resolve(child.exitCode) : new Promise((resolve) => child.once('exit', (code) => resolve(code)))

function bench() {
  const dir = mkdtempSync(path.join(tmpdir(), 'aleph-guard-'))
  const app = path.join(dir, 'app')
  mkdirSync(path.join(app, 'scripts'), { recursive: true })
  mkdirSync(path.join(app, 'node_modules/.bin'), { recursive: true })
  mkdirSync(path.join(dir, 'release'))
  mkdirSync(path.join(dir, 'tmp'))
  copyFileSync(SCRIPT, path.join(app, 'scripts/vitest-guarded.sh'))
  writeFileSync(path.join(app, 'node_modules/.bin/vitest'), FAKE_VITEST)
  chmodSync(path.join(app, 'node_modules/.bin/vitest'), 0o755)

  const lock = path.join(dir, 'lock')
  const queue = `${lock}.queue`
  const trace = path.join(dir, 'trace')
  const runs = new Map<string, ChildProcess>()
  const free = (percent: number): void => writeFileSync(path.join(dir, 'free'), `${String(percent)}\n`)
  free(10)

  return {
    lock,
    free,
    start(name: string, ...flags: string[]): ChildProcess {
      const child = spawn('bash', [path.join(app, 'scripts/vitest-guarded.sh'), ...flags, name], {
        env: {
          ...process.env,
          ALEPH_GUARD_LOCK: lock,
          ALEPH_GUARD_FREE_FILE: path.join(dir, 'free'),
          ALEPH_GUARD_POLL: '0.05',
          TMPDIR: path.join(dir, 'tmp'),
          GUARD_TRACE: trace,
          GUARD_RELEASE: path.join(dir, 'release'),
        },
        stdio: 'ignore',
      })
      runs.set(name, child)
      return child
    },
    release: (name: string): void => writeFileSync(path.join(dir, 'release', name), ''),
    started: (): string[] =>
      existsSync(trace)
        ? readFileSync(trace, 'utf8')
            .split('\n')
            .filter((l) => l.startsWith('start '))
            .map((l) => l.slice('start '.length))
        : [],
    tickets: (): string[] => (existsSync(queue) ? readdirSync(queue).sort() : []),
    holder: (slot: 1 | 2): number | undefined => {
      const file = path.join(slot === 1 ? lock : `${lock}.2`, 'pid')
      return existsSync(file) ? Number(readFileSync(file, 'utf8').trim()) : undefined
    },
    async close(): Promise<void> {
      for (const name of runs.keys()) writeFileSync(path.join(dir, 'release', name), '')
      await Promise.race([Promise.all([...runs.values()].map(exited)), pause(5_000)])
      for (const child of runs.values()) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

describe('the unit-test guard', () => {
  let open: ReturnType<typeof bench> | undefined
  const setUp = (): ReturnType<typeof bench> => (open = bench())
  afterEach(async () => {
    await open?.close()
    open = undefined
  })

  it('serves the runs that wait in the order they came', async () => {
    const g = setUp()
    const first = g.start('first')
    await until('the first run to start', () => g.started().length === 1)
    expect(g.holder(1)).toBe(first.pid)

    // Started one after another, each once the one before holds its ticket.
    const waiting = ['second', 'third', 'fourth']
    const runs: ChildProcess[] = []
    for (const [i, name] of waiting.entries()) {
      runs.push(g.start(name))
      await until(`${name}'s ticket`, () => g.tickets().length === i + 1)
    }

    let going = 'first'
    for (const [i, name] of waiting.entries()) {
      g.release(going)
      await until(`${name} to start`, () => g.started().length === i + 2)
      expect(g.started()).toEqual(['first', ...waiting.slice(0, i + 1)])
      expect(g.holder(1)).toBe(runs[i]?.pid)
      going = name
    }
    g.release(going)
    expect(await Promise.all([first, ...runs].map(exited))).toEqual([0, 0, 0, 0])
    expect(g.tickets()).toEqual([])
    expect(existsSync(g.lock)).toBe(false)
  }, 30_000)

  it('clears the ticket of a waiter that died, so the line moves on, and a stopped waiter takes its own ticket away', async () => {
    const g = setUp()
    g.start('holder')
    await until('the holder to start', () => g.started().length === 1)
    const dead = g.start('dead')
    await until("the dead waiter's ticket", () => g.tickets().length === 1)
    const next = g.start('next')
    await until("the next waiter's ticket", () => g.tickets().length === 2)

    // SIGKILL runs no trap, so the dead waiter's ticket stays for others to clear.
    dead.kill('SIGKILL')
    await exited(dead)
    g.release('holder')
    await until('the next waiter to start', () => g.started().length === 2)
    expect(g.started()).toEqual(['holder', 'next'])
    expect(g.holder(1)).toBe(next.pid)
    expect(g.tickets()).toEqual([])

    // Nobody else waits now, so only the stopped waiter's trap can remove its ticket.
    const stopped = g.start('stopped')
    await until("the stopped waiter's ticket", () => g.tickets().length === 1)
    stopped.kill('SIGTERM')
    expect(await exited(stopped)).toBe(143)
    expect(g.tickets()).toEqual([])
    expect(g.started()).toEqual(['holder', 'next'])
  }, 30_000)

  it('takes slot 2 only when memory allows, and runs the full suite alone', async () => {
    const g = setUp()
    g.free(30)
    const one = g.start('one')
    await until('the first run to start', () => g.started().length === 1)
    const two = g.start('two')
    await until("the second run's ticket", () => g.tickets().length === 1)
    await pause(A_DOZEN_TRIES)
    expect(g.started()).toEqual(['one'])
    expect(existsSync(`${g.lock}.2`)).toBe(false)

    g.free(40)
    await until('the second run to take slot 2', () => g.started().length === 2)
    expect(g.holder(1)).toBe(one.pid)
    expect(g.holder(2)).toBe(two.pid)

    // The full suite waits for slot 2 to empty, even with slot 1 free.
    const full = g.start('full', '--full')
    await until("the full run's ticket", () => g.tickets().length === 1)
    g.release('one')
    await exited(one)
    await pause(A_DOZEN_TRIES)
    expect(g.started()).toEqual(['one', 'two'])
    expect(existsSync(g.lock)).toBe(false)

    g.release('two')
    await until('the full run to start', () => g.started().length === 3)
    expect(g.holder(1)).toBe(full.pid)
    expect(existsSync(path.join(g.lock, 'full'))).toBe(true)

    // With memory free, a run still waits beside the full suite.
    const after = g.start('after')
    await until("the last run's ticket", () => g.tickets().length === 1)
    await pause(A_DOZEN_TRIES)
    expect(g.started()).toEqual(['one', 'two', 'full'])
    expect(existsSync(`${g.lock}.2`)).toBe(false)

    g.release('full')
    await until('the last run to start', () => g.started().length === 4)
    expect(g.holder(1)).toBe(after.pid)
    g.release('after')
    expect(await Promise.all([two, full, after].map(exited))).toEqual([0, 0, 0])
  }, 30_000)
})
