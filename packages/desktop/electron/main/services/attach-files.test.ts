// Files picked and copied into `assets/` (backlog #1901): a slow read, as a file kept online only gives while it
// downloads, leaves this process free, and the windows hear how far it is. The slow file is a named pipe: a read of
// one waits until somebody writes to it, as the download's reader waits.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LongWriteProgress } from '@aleph/shared'
import { attachFiles } from './attach-files.js'

let root: string
let dir: string
let heard: LongWriteProgress[]
const tell = (progress: LongWriteProgress) => {
  heard.push(progress)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-attach-'))
  dir = join(root, 'workspace')
  mkdirSync(dir)
  // A workspace folder holds `home.org`: no write lands in one that doesn't (#1694).
  writeFileSync(join(dir, 'home.org'), '')
  heard = []
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const picked = (name: string, text: string): string => {
  writeFileSync(join(root, name), text)
  return join(root, name)
}

describe('attachFiles', () => {
  it('copies each picked file by name, leaves the sources, and says nothing of a copy that ends at once', async () => {
    const paths = [picked('relatório.pdf', 'pdf bytes'), picked('photo.png', 'png')]
    expect(await attachFiles(dir, paths, tell)).toEqual([
      { relPath: 'assets/relatório.pdf', fileName: 'relatório.pdf' },
      { relPath: 'assets/photo.png', fileName: 'photo.png' },
    ])
    expect(readFileSync(join(dir, 'assets', 'relatório.pdf'), 'utf8')).toBe('pdf bytes')
    expect(readFileSync(join(root, 'relatório.pdf'), 'utf8')).toBe('pdf bytes')
    expect(heard).toEqual([])
  })

  it('waits for a file still downloading off this process, says how far it is, and writes nothing of it before it is whole', async () => {
    const slow = join(root, 'talk.mov')
    execFileSync('mkfifo', [slow])
    const done = attachFiles(dir, [picked('notes.txt', 'notes'), slow], tell)
    // This process goes on: the timer runs while the read waits.
    await new Promise((r) => setTimeout(r, 350))
    expect(heard.length).toBeGreaterThan(0)
    expect(heard.at(-1)).toMatchObject({ kind: 'attach', done: 1, total: 2, ended: false, blocking: false, cancellable: false })
    expect(readdirSync(join(dir, 'assets'))).toEqual(['notes.txt'])
    await writeFile(slow, 'the talk')
    expect((await done).map((f) => f.fileName)).toEqual(['notes.txt', 'talk.mov'])
    expect(readFileSync(join(dir, 'assets', 'talk.mov'), 'utf8')).toBe('the talk')
    expect(heard.at(-1)).toMatchObject({ done: 2, total: 2, ended: true, outcome: 'done' })
  })

  it('a file that can’t be read ends the line as a failure, and the pick fails as it did', async () => {
    const slow = join(root, 'talk.mov')
    execFileSync('mkfifo', [slow])
    const done = attachFiles(dir, [slow, join(root, 'gone.pdf')], tell)
    await new Promise((r) => setTimeout(r, 250))
    await writeFile(slow, 'the talk')
    await expect(done).rejects.toThrow('ENOENT')
    expect(heard.at(-1)).toMatchObject({ done: 1, total: 2, ended: true, outcome: 'failed' })
  })
})
