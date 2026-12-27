// The stand-in for a file kept online only (`dataless-files.ts`) catches each way Aleph reads one (#1421): through
// `node:fs`, through the thread pool, and by git in a process of its own. A case elsewhere that counts no download
// proves its reader guarded only while these hold.

import { spawnSync, execFile } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { copyFile, open, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless } from './dataless-files.js'

vi.mock('node:fs', async (original) => (await import('./dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('node:fs/promises', async (original) => (await import('./dataless-files.js')).withDatalessPromises(await original<typeof import('node:fs/promises')>()))
vi.mock('node:child_process', async (original) =>
  (await import('./dataless-files.js')).withDatalessPrograms(await original<typeof import('node:child_process')>()),
)

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-dataless-'))
  file = join(dir, 'a.txt')
  writeFileSync(file, 'a made-up line')
  makeDataless(file)
})

afterEach(() => {
  forgetDataless()
  rmSync(dir, { recursive: true, force: true })
})

describe('a read of a file kept online only', () => {
  it('leaves a file no read met without its bytes', () => {
    expect(statSync(file).blocks).toBe(0)
    expect(isMadeDataless(file)).toBe(true)
    expect(downloadReads(file)).toBe(0)
  })

  it.each<[string, () => unknown]>([
    ['readFileSync', () => readFileSync(file, 'utf8')],
    [
      'copyFileSync',
      () => {
        copyFileSync(file, join(dir, 'b.txt'))
      },
    ],
    ['readFile through the thread pool', () => readFile(file, 'utf8')],
    ['copyFile through the thread pool', () => copyFile(file, join(dir, 'b.txt'))],
    [
      'a handle opened through the thread pool',
      async () => {
        await (await open(file, 'r')).close()
      },
    ],
    ['a program held for', () => spawnSync('/bin/cat', [file])],
    [
      'a program in the background',
      () =>
        new Promise((resolve) => {
          execFile('/bin/cat', [file], resolve)
        }),
    ],
  ])('is counted when %s reads it, and finds its bytes', async (_name, read) => {
    await read()
    expect(downloadReads(file)).toBe(1)
    expect(isMadeDataless(file)).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe('a made-up line')
  })
})
