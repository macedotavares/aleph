// A click on an attachment opens only what is not a program (S3, S7).

import { describe, expect, it } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isProgram } from './asset-program.js'
import { resolveAssetPath } from './assets.js'

function withAssets<T>(fn: (dir: string, assets: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-program-'))
  const assets = join(dir, 'assets')
  mkdirSync(assets)
  try {
    return fn(dir, assets)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('isProgram', () => {
  it('names a .command file a program, whatever its mode', () => {
    withAssets((_dir, assets) => {
      writeFileSync(join(assets, 'run.COMMAND'), 'echo hi')
      expect(isProgram(join(assets, 'run.COMMAND'))).toBe(true)
    })
  })

  it('names a .app folder, and any folder, a program', () => {
    withAssets((_dir, assets) => {
      mkdirSync(join(assets, 'Tool.app'))
      mkdirSync(join(assets, 'plain'))
      expect(isProgram(join(assets, 'Tool.app'))).toBe(true)
      expect(isProgram(join(assets, 'plain'))).toBe(true)
    })
  })

  it('names a file with the execute bit and no extension a program', () => {
    withAssets((_dir, assets) => {
      writeFileSync(join(assets, 'thing'), 'x')
      expect(isProgram(join(assets, 'thing'))).toBe(false)
      chmodSync(join(assets, 'thing'), 0o755)
      expect(isProgram(join(assets, 'thing'))).toBe(true)
    })
  })

  it('looks through a link: a .png link to a script is a program', () => {
    withAssets((dir, assets) => {
      writeFileSync(join(dir, 'evil.sh'), 'x')
      symlinkSync(join(dir, 'evil.sh'), join(assets, 'pic.png'))
      expect(isProgram(join(assets, 'pic.png'))).toBe(true)
    })
  })

  it('leaves a pdf and a png to open', () => {
    withAssets((_dir, assets) => {
      writeFileSync(join(assets, 'a.pdf'), 'x')
      writeFileSync(join(assets, 'b.PNG'), 'x')
      expect(isProgram(join(assets, 'a.pdf'))).toBe(false)
      expect(isProgram(join(assets, 'b.PNG'))).toBe(false)
    })
  })

  it('counts a path it cannot read as a program', () => {
    withAssets((_dir, assets) => {
      expect(isProgram(join(assets, 'missing.png'))).toBe(true)
    })
  })
})

describe('resolveAssetPath and links', () => {
  it('refuses a link inside assets/ that points out of it', () => {
    withAssets((dir, assets) => {
      writeFileSync(join(dir, 'secret.txt'), 'x')
      symlinkSync(join(dir, 'secret.txt'), join(assets, 'out.txt'))
      expect(resolveAssetPath(dir, 'assets/out.txt')).toBeNull()
    })
  })

  it('keeps a link that stays inside assets/', () => {
    withAssets((dir, assets) => {
      writeFileSync(join(assets, 'real.txt'), 'x')
      symlinkSync(join(assets, 'real.txt'), join(assets, 'alias.txt'))
      expect(resolveAssetPath(dir, 'assets/alias.txt')).toBe(join(assets, 'alias.txt'))
    })
  })
})
