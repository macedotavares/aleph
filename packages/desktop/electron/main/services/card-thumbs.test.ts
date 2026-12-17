// A card's picture, small (docs/plans/page-icons-and-covers.md, part 4b):
// the copy served in a big picture's place, the picture itself when it is
// small or drawn in lines, a copy wanted otherwise; a copy kept only as a
// WebP of a picture in `assets/`, in the app's cache and never the folder;
// a picture changed wants a new copy; the cache trimmed oldest first.

import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_PICTURE_BYTES, cardThumbFile, keepCardThumb, trimCardThumbs } from './card-thumbs.js'

let root = ''
let workspace = ''
let cache = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-card-thumbs-'))
  workspace = join(root, 'workspace')
  cache = join(root, 'appdata', 'card-pictures')
  mkdirSync(join(workspace, 'assets'), { recursive: true })
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** A WebP's first bytes and a body: enough for the check, `size` long. */
const webp = (size = 64): Uint8Array => {
  const bytes = new Uint8Array(size)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WEBP'), 8)
  return bytes
}

const picture = (name: string, size: number): string => {
  writeFileSync(join(workspace, 'assets', name), new Uint8Array(size))
  return `assets/${name}`
}

describe('cardThumbFile', () => {
  it('serves a small picture, and any SVG, as it is; a big one wants a copy until one is kept', async () => {
    const small = picture('small.png', SMALL_PICTURE_BYTES)
    const lines = picture('lines.svg', SMALL_PICTURE_BYTES * 4)
    const big = picture('big.jpg', SMALL_PICTURE_BYTES + 1)
    expect(cardThumbFile(cache, workspace, small)).toEqual({ file: join(workspace, small) })
    expect(cardThumbFile(cache, workspace, lines)).toEqual({ file: join(workspace, lines) })
    expect(cardThumbFile(cache, workspace, big)).toBe('wanted')

    expect(await keepCardThumb(cache, workspace, big, webp())).toBe(true)
    const served = cardThumbFile(cache, workspace, big)
    expect(served).not.toBe('wanted')
    expect(served !== null && served !== 'wanted' && served.file.startsWith(cache)).toBe(true)
    // In the app's cache alone: the workspace's folder holds the picture and nothing more.
    expect(readdirSync(join(workspace, 'assets'))).toEqual(['big.jpg', 'lines.svg', 'small.png'])
    expect(readdirSync(cache)).toHaveLength(1)
  })

  it('wants a new copy once the picture changes in the folder', async () => {
    const big = picture('big.jpg', SMALL_PICTURE_BYTES * 2)
    await keepCardThumb(cache, workspace, big, webp())
    expect(cardThumbFile(cache, workspace, big)).not.toBe('wanted')
    writeFileSync(join(workspace, big), new Uint8Array(SMALL_PICTURE_BYTES * 3))
    expect(cardThumbFile(cache, workspace, big)).toBe('wanted')
  })

  it('serves nothing outside assets/, and nothing for a picture not there', () => {
    writeFileSync(join(workspace, 'home.org'), '* Home\n')
    expect(cardThumbFile(cache, workspace, 'home.org')).toBeNull()
    expect(cardThumbFile(cache, workspace, 'assets/../home.org')).toBeNull()
    expect(cardThumbFile(cache, workspace, 'assets/gone.jpg')).toBeNull()
  })
})

describe('keepCardThumb', () => {
  it('keeps only a WebP of a picture in assets/, no larger than 2 MB', async () => {
    const big = picture('big.jpg', SMALL_PICTURE_BYTES * 2)
    expect(await keepCardThumb(cache, workspace, big, new TextEncoder().encode('<script>no picture</script>'))).toBe(false)
    expect(await keepCardThumb(cache, workspace, big, webp(2 * 1024 * 1024 + 1))).toBe(false)
    expect(await keepCardThumb(cache, workspace, 'assets/gone.jpg', webp())).toBe(false)
    expect(await keepCardThumb(cache, workspace, '../outside.jpg', webp())).toBe(false)
    expect(cardThumbFile(cache, workspace, big)).toBe('wanted')
    expect(await keepCardThumb(cache, workspace, big, webp())).toBe(true)
  })
})

describe('trimCardThumbs', () => {
  it('past its most, takes the oldest copies away, down to nine in ten', async () => {
    mkdirSync(cache, { recursive: true })
    for (let n = 0; n < 12; n++) {
      const file = join(cache, `${String(n).padStart(2, '0')}.webp`)
      writeFileSync(file, webp())
      utimesSync(file, new Date(2026, 0, 1 + n), new Date(2026, 0, 1 + n))
    }
    expect(await trimCardThumbs(cache, 20)).toBe(0)
    expect(await trimCardThumbs(cache, 10)).toBe(3)
    expect(readdirSync(cache).sort()).toEqual(['03', '04', '05', '06', '07', '08', '09', '10', '11'].map((n) => `${n}.webp`))
  })
})
