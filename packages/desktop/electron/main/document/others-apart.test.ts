// Which computers in the folder count as apart from this one (backlog #1952): by their facts, or by a log's head,
// whichever sync brought first.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DocumentFolder, type DeviceFile } from './folder.js'
import { othersApart } from './others-apart.js'

const T = Date.UTC(2026, 10, 5, 12)
const MINE = '11'
const OTHER = '22'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-others-apart-'))
  writeFileSync(join(root, 'home.org'), '')
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const here = (seed: string | null = MINE) => othersApart(new DocumentFolder(root, 'a'), seed)
const facts = (more: Partial<DeviceFile> = {}) => {
  new DocumentFolder(root, 'b').writeDevice({ name: 'b', kind: 'desktop', ...more })
}
const log = (seed: string | null) => {
  new DocumentFolder(root, 'b').append([[0, new Uint8Array([1, 2, 3])]], T, 'UTC', seed)
}
const text = (name: string, body: string) => {
  mkdirSync(join(root, '.aleph', 'devices', 'b'), { recursive: true })
  writeFileSync(join(root, '.aleph', 'devices', 'b', name), body)
}

describe('othersApart', () => {
  it('counts nobody alone, or beside a computer of the same seed', () => {
    expect(here()).toBe(false)
    facts({ seed: MINE })
    log(MINE)
    expect(here()).toBe(false)
  })

  it('counts a computer whose facts name another seed, closed and with no base too', () => {
    facts({ seed: OTHER, seededAt: T, seen: 0 })
    expect(here()).toBe(true)
  })

  it('counts a computer by its log, with its facts still to come, or naming this seed already', () => {
    log(OTHER)
    expect(here()).toBe(true)
    facts({ seed: MINE })
    expect(here()).toBe(true)
  })

  it('counts a log for nothing while it holds only its head, as a computer that joined leaves it', () => {
    facts({ seed: MINE })
    log(OTHER)
    const b = new DocumentFolder(root, 'b')
    b.writeFolded(b.logFile(T, 'UTC').path, [], OTHER)
    expect(here()).toBe(false)
  })

  it('counts a phone, facts and logs that name no seed, and a document with none as together', () => {
    facts({ kind: 'phone', seed: OTHER })
    expect(here()).toBe(false)
    facts()
    log(null)
    expect(here()).toBe(false)
    facts({ seed: OTHER })
    expect(here(null)).toBe(false)
  })

  it('counts facts that are there and won’t read as apart, until they do', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    text('device.json', '{ "name": "b", "ki')
    expect(here()).toBe(true)
    rmSync(join(root, '.aleph', 'devices', 'b', 'device.json'))
    text('.device.json.icloud', '')
    expect(here()).toBe(true)
    rmSync(join(root, '.aleph', 'devices', 'b', '.device.json.icloud'))
    facts({ seed: MINE })
    expect(here()).toBe(false)
  })
})
