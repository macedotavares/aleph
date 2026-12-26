// The window never reaches the instance's API itself
// (docs/plans/n4-publish.md, D4 and D25): it calls the main process's
// channels, so neither it nor the bridge names `@aleph/shared/instance-api`.

import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const DESKTOP = resolve(import.meta.dirname, '../../..')

const filesUnder = (folder: string): string[] =>
  readdirSync(join(DESKTOP, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))

describe('the layers', () => {
  it('no file of the window or the bridge holds the text “instance-api”', () => {
    const files = [...filesUnder('src'), ...filesUnder('electron/preload')]
    expect(files.length).toBeGreaterThan(100)
    expect(files.filter((file) => readFileSync(file, 'utf8').includes('instance-api'))).toEqual([])
  })
})
