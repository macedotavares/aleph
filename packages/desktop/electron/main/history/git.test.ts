// Where the history finds git (MC10 of the test audit): the first of the
// places it is given that holds a file, and none when none does, which turns
// the history off.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locateGit } from './git.js'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-locate-git-'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('finding git', () => {
  it('takes the first place that holds a file, in the order given', () => {
    const own = join(root, 'own-git')
    const system = join(root, 'system-git')
    writeFileSync(system, '')
    expect(locateGit([own, system])).toBe(system)
    writeFileSync(own, '')
    expect(locateGit([own, system])).toBe(own)
    expect(locateGit([system, own])).toBe(system)
  })

  it('finds none where no place holds one, and for no places', () => {
    expect(locateGit([join(root, 'nowhere'), join(root, 'nor-here')])).toBeNull()
    expect(locateGit([])).toBeNull()
  })
})
