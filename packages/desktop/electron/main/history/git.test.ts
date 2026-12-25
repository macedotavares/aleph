// Where the history finds git (MC10 of the test audit): the first of the
// places it is given that holds a file, and none when none does, which turns
// the history off.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gitEnvironment, locateGit } from './git.js'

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

describe('git’s environment', () => {
  it('on the Mac names the system’s folders and an empty global config, as before', () => {
    const env = gitEnvironment('/x/bin/git', '/w/.git', undefined, 'darwin')
    expect(env['PATH']).toBe('/x/bin:/usr/bin:/bin')
    expect(env['GIT_CONFIG_GLOBAL']).toBe('/dev/null')
    expect(env['SystemRoot']).toBeUndefined()
  })

  it('on Windows joins PATH with semicolons, names System32 and SystemRoot, and reads no global config', () => {
    const env = gitEnvironment('/x/bin/git', '/w/.git', undefined, 'win32')
    expect(env['PATH']?.startsWith('/x/bin;')).toBe(true)
    expect(env['PATH']?.endsWith('System32')).toBe(true)
    expect(env['SystemRoot']).toBeTruthy()
    expect(env['GIT_CONFIG_GLOBAL']).toBe('NUL')
  })
})
