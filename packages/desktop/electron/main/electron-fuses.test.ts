// The packaged binary's fuses (backlog #122): electron-builder.yml's
// `electronFuses` block holds seven fuses in the state the app wants (the
// three kept as they were among them, each with its reason in the yml) and
// leaves the inspect fuse unset, so on, for Playwright's launcher.
// The block is read by a small strict reader: it takes only the shape the
// file has (a key, a colon, true or false), so a changed shape fails here.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Each fuse, in electron-builder's key, with the state the app holds it in. */
const WANTED: Record<string, boolean> = {
  enableCookieEncryption: true,
  enableNodeOptionsEnvironmentVariable: false,
  enableEmbeddedAsarIntegrityValidation: true,
  onlyLoadAppFromAsar: true,
  // Kept as they were: the MCP command runs the binary as Node (connections.ts).
  runAsNode: true,
  // Kept as it was: the app's own page loads from a file: address.
  grantFileProtocolExtraPrivileges: true,
  loadBrowserProcessSpecificV8Snapshot: false,
}

/**
 * Left unset on purpose, so on: with it off, Playwright's launcher (which
 * reaches the main process through --inspect) cannot start the app, and no e2e
 * spec runs. The user decides whether it turns off (backlog #122).
 */
const UNSET = ['enableNodeCliInspectArguments']

/** The lines of the yml's top-level `electronFuses` block, read into key and state. */
function readFuses(yml: string): Map<string, boolean> {
  const lines = yml.split('\n')
  const start = lines.findIndex((l) => l === 'electronFuses:')
  if (start < 0) throw new Error('electron-builder.yml has no electronFuses block')
  const fuses = new Map<string, boolean>()
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (!line.startsWith('  ')) break
    const m = /^ {2}([A-Za-z0-9]+): (true|false)$/.exec(line)
    if (!m) throw new Error(`electronFuses holds a line this reader does not take: ${line}`)
    const [, name = '', state] = m
    if (fuses.has(name)) throw new Error(`electronFuses names ${name} twice`)
    fuses.set(name, state === 'true')
  }
  return fuses
}

describe('electron-builder.yml electronFuses', () => {
  const yml = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../electron-builder.yml'), 'utf8')
  const fuses = readFuses(yml)

  for (const [name, state] of Object.entries(WANTED)) {
    it(`${name} is ${state ? 'on' : 'off'}`, () => {
      expect(fuses.get(name)).toBe(state)
    })
  }

  for (const name of UNSET) {
    it(`${name} is left unset`, () => {
      expect(fuses.has(name)).toBe(false)
    })
  }

  it('names the seven fuses and no others', () => {
    expect([...fuses.keys()].sort()).toEqual(Object.keys(WANTED).sort())
  })
})
