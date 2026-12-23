// The pictures of the web link cards, for the phone (backlog #1788,
// `link-pictures.ts`): a page's picture read from its header, cut at the
// card's proportions and shrunk to the card's size at three pixels a point,
// written into the folder's `.aleph/link-pictures/` by a hash of its address
// once, and removed with its card; the kept pages name their pictures, and
// the pages past the limit take theirs with them. nativeImage is a fake that
// reads the sizes these tests' headers carry and says what was done to them.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isLinkPicturePath, type LinkPreview } from '@aleph/shared'

const { decoded } = vi.hoisted(() => ({ decoded: { count: 0 } }))

vi.mock('electron', () => {
  interface Rect {
    x: number
    y: number
    width: number
    height: number
  }
  /** A picture as the fake holds it: its size, whether it is opaque, and what was done to it. */
  class Fake {
    constructor(
      readonly w: number,
      readonly h: number,
      readonly opaque: boolean,
      readonly steps: readonly string[] = [],
    ) {}
    isEmpty = () => this.w === 0 || this.h === 0
    getSize = () => ({ width: this.w, height: this.h })
    crop = (r: Rect) => new Fake(r.width, r.height, this.opaque, [...this.steps, `crop ${r.x},${r.y} ${r.width}x${r.height}`])
    resize = (o: { width: number; height: number }) => new Fake(o.width, o.height, this.opaque, [...this.steps, `resize ${o.width}x${o.height}`])
    // Four bytes a pixel, its alpha last: all opaque, or all see-through.
    toBitmap = () => Buffer.alloc(this.w * this.h * 4, this.opaque ? 255 : 0)
    toJPEG = () => Buffer.from(`jpeg ${this.w}x${this.h}: ${this.steps.join('; ')}`)
    toPNG = () => Buffer.from(`png ${this.w}x${this.h}: ${this.steps.join('; ')}`)
  }
  /** A PNG's size from its IHDR, see-through when its colour type has alpha (6) and none for type 99; a JPEG's from its SOF0. */
  const createFromBuffer = (bytes: Buffer) => {
    decoded.count += 1
    if (bytes[0] === 0x89) return bytes[25] === 99 ? new Fake(0, 0, true) : new Fake(bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25] !== 6)
    const sof = bytes.indexOf(Buffer.from([0xff, 0xc0]))
    return sof === -1 ? new Fake(0, 0, true) : new Fake(bytes.readUInt16BE(sof + 7), bytes.readUInt16BE(sof + 5), true)
  }
  return { nativeImage: { createFromBuffer } }
})

const { coverCrop, headerPixels, keepLinkPicture, linkPicturePath, linkPicturesSettled, MAX_PIXELS, removeLinkPicture, shrinkLinkPicture } =
  await import('./link-pictures.js')
const { forgetKeptLinkPreview, KEPT_PAGES, keepLinkPreview, keptLinkPreviews } = await import('./link-previews-kept.js')

/** A PNG's first bytes: its signature and IHDR, `colorType` 2 for RGB, 6 for RGBA. */
function png(width: number, height: number, colorType = 2): Buffer {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  b[24] = 8
  b[25] = colorType
  return b
}

/** A JPEG's first bytes: its start, a JFIF segment, then the frame's header. */
function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0', 'latin1'), 1, 1, 0, 0, 1, 0, 1, 0, 0])
  const sof = Buffer.alloc(19)
  sof[0] = 0xff
  sof[1] = 0xc0
  sof.writeUInt16BE(17, 2)
  sof[4] = 8
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  sof[9] = 3
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof])
}

const dataUrl = (bytes: Buffer, type = 'image/jpeg') => `data:${type};base64,${bytes.toString('base64')}`
const PHOTO = dataUrl(jpeg(1200, 630))
const GARDENS = 'https://example.org/gardens'

const dirs: string[] = []
afterEach(async () => {
  await linkPicturesSettled()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-link-pictures-'))
  dirs.push(dir)
  return dir
}

const pictures = (folder: string): string[] => {
  const at = join(folder, '.aleph', 'link-pictures')
  return existsSync(at) ? readdirSync(at).sort() : []
}

describe('a card’s picture, shrunk for the phone', () => {
  it('reads a PNG’s and a JPEG’s pixels from their headers, and none from any other file', () => {
    expect(headerPixels(png(1200, 630))).toBe(756_000)
    expect(headerPixels(jpeg(4000, 3000))).toBe(12_000_000)
    // A GIF, a WebP, a JPEG cut before its frame, and bytes that are no picture.
    expect(headerPixels(Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'))).toBeNull()
    expect(headerPixels(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))).toBeNull()
    expect(headerPixels(jpeg(4000, 3000).subarray(0, 22))).toBeNull()
    expect(headerPixels(Buffer.from('not a picture at all, longer than a header'))).toBeNull()
  })

  it('cuts the middle at the card’s proportions, as the Mac’s card draws it', () => {
    // Wider than the card: its sides go; taller: its top and bottom; the card's own proportions: all of it.
    expect(coverCrop(1200, 630)).toEqual({ x: 127, y: 0, width: 945, height: 630 })
    expect(coverCrop(600, 1200)).toEqual({ x: 0, y: 400, width: 600, height: 400 })
    expect(coverCrop(288, 192)).toEqual({ x: 0, y: 0, width: 288, height: 192 })
    expect(coverCrop(1, 1)).toEqual({ x: 0, y: 0, width: 1, height: 1 })
  })

  it('shrinks a page’s picture to the card’s size at three pixels a point, as JPEG, or PNG when it is see-through', () => {
    expect(shrinkLinkPicture(PHOTO)).toEqual({ kind: 'jpg', bytes: Buffer.from('jpeg 288x192: crop 127,0 945x630; resize 288x192') })
    expect(shrinkLinkPicture(dataUrl(png(600, 400, 6), 'image/png'))).toEqual({
      kind: 'png',
      bytes: Buffer.from('png 288x192: crop 0,0 600x400; resize 288x192'),
    })
    // A PNG with no alpha is a JPEG, a few times smaller.
    expect(shrinkLinkPicture(dataUrl(png(600, 400), 'image/png'))?.kind).toBe('jpg')
    // Smaller than the card's: cut, never made larger.
    expect(shrinkLinkPicture(dataUrl(jpeg(150, 120)))).toEqual({ kind: 'jpg', bytes: Buffer.from('jpeg 150x100: crop 0,10 150x100') })
  })

  it('leaves out a kind nativeImage can’t read and a picture past the limit, both before decoding them, and one it can’t decode', () => {
    const before = decoded.count
    expect(shrinkLinkPicture('data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=')).toBeNull()
    expect(shrinkLinkPicture('data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==')).toBeNull()
    expect(shrinkLinkPicture(dataUrl(jpeg(5000, 4000)))).toBeNull()
    expect(5000 * 4000).toBeGreaterThan(MAX_PIXELS)
    expect(decoded.count).toBe(before)
    expect(shrinkLinkPicture(dataUrl(png(600, 400, 99), 'image/png'))).toBeNull()
  })

  it('writes the picture into the folder’s .aleph/link-pictures/ by a hash of its address, once, and again when it went missing', async () => {
    const folder = tempDir()
    const path = await keepLinkPicture(folder, GARDENS, PHOTO)
    expect(path).toBe(linkPicturePath(GARDENS, 'jpg'))
    expect(path).toMatch(/^\.aleph\/link-pictures\/[0-9a-f]{32}\.jpg$/u)
    expect(isLinkPicturePath(path)).toBe(true)
    expect(readFileSync(join(folder, path ?? '')).toString()).toBe('jpeg 288x192: crop 127,0 945x630; resize 288x192')
    // No half-written file stays beside it.
    expect(pictures(folder)).toEqual([path?.split('/').pop()])
    // Shown again, the card finds its picture there and decodes nothing.
    const before = decoded.count
    expect(await keepLinkPicture(folder, GARDENS, PHOTO, path)).toBe(path)
    expect(decoded.count).toBe(before)
    // Removed outside Aleph, it is made again the next time the card shows.
    rmSync(join(folder, path ?? ''))
    expect(await keepLinkPicture(folder, GARDENS, PHOTO, path)).toBe(path)
    expect(existsSync(join(folder, path ?? ''))).toBe(true)
    expect(linkPicturePath('https://example.org/other', 'jpg')).not.toBe(path)
  })

  it('writes nothing for a picture it can’t shrink, tries it once a session, and again once its card is read afresh', async () => {
    const folder = tempDir()
    expect(await keepLinkPicture(folder, 'https://example.org/webp', 'data:image/webp;base64,AAAA')).toBeNull()
    const broken = dataUrl(png(600, 400, 99), 'image/png')
    const other = 'https://example.org/broken'
    const before = decoded.count
    expect(await keepLinkPicture(folder, other, broken)).toBeNull()
    expect(await keepLinkPicture(folder, other, broken)).toBeNull()
    expect(decoded.count).toBe(before + 1)
    await removeLinkPicture(folder, other)
    expect(await keepLinkPicture(folder, other, broken)).toBeNull()
    expect(decoded.count).toBe(before + 2)
    expect(existsSync(join(folder, '.aleph'))).toBe(false)
  })

  it('removes a card’s picture of either kind, a picture already gone being no failure, and a removal asked during a write lands after it', async () => {
    const folder = tempDir()
    await keepLinkPicture(folder, GARDENS, PHOTO)
    writeFileSync(join(folder, linkPicturePath(GARDENS, 'png')), 'an older one')
    await removeLinkPicture(folder, GARDENS)
    expect(pictures(folder)).toEqual([])
    await removeLinkPicture(folder, GARDENS)
    // Shown and taken off at once: the write goes first, then the removal.
    void keepLinkPicture(folder, GARDENS, PHOTO)
    await removeLinkPicture(folder, GARDENS)
    expect(pictures(folder)).toEqual([])
  })
})

const card = (url: string, title: string | null, image: string | null = PHOTO): LinkPreview => ({
  url,
  site: 'example.org',
  player: null,
  title,
  description: null,
  image,
  siteName: null,
})

describe('the kept pages name their pictures', () => {
  it('names a card’s picture once it is written, and keeps the name at the next launch', async () => {
    const appData = tempDir()
    const folder = tempDir()
    keepLinkPreview(appData, card(GARDENS, 'Notes on gardens'), folder)
    // The answer goes before the picture: the page names none yet.
    expect(keptLinkPreviews(appData)[GARDENS]).toEqual({ title: 'Notes on gardens' })
    await linkPicturesSettled()
    const picture = linkPicturePath(GARDENS, 'jpg')
    expect(keptLinkPreviews(appData)[GARDENS]).toEqual({ title: 'Notes on gardens', picture })
    expect(existsSync(join(folder, picture))).toBe(true)
    keptLinkPreviews(tempDir())
    expect(keptLinkPreviews(appData)[GARDENS]).toEqual({ title: 'Notes on gardens', picture })
  })

  it('writes no file for a page with no picture or behind a sign-in, nor with no workspace open', async () => {
    const appData = tempDir()
    const folder = tempDir()
    keepLinkPreview(appData, card('https://example.org/plain', 'A page with no picture', null), folder)
    keepLinkPreview(appData, card('https://example.org/in', null, null), folder)
    keepLinkPreview(appData, card(GARDENS, 'Notes on gardens'), null)
    await linkPicturesSettled()
    expect(pictures(folder)).toEqual([])
    expect(keptLinkPreviews(appData)).toEqual({
      'https://example.org/plain': { title: 'A page with no picture' },
      'https://example.org/in': {},
      [GARDENS]: { title: 'Notes on gardens' },
    })
  })

  it('removes the picture with its card taken off, and with a page read again that has none now', async () => {
    const appData = tempDir()
    const folder = tempDir()
    keepLinkPreview(appData, card(GARDENS, 'Notes on gardens'), folder)
    keepLinkPreview(appData, card('https://example.org/b', 'B page'), folder)
    await linkPicturesSettled()
    expect(pictures(folder)).toHaveLength(2)
    forgetKeptLinkPreview(appData, GARDENS, folder)
    keepLinkPreview(appData, card('https://example.org/b', 'B page', null), folder)
    await linkPicturesSettled()
    expect(pictures(folder)).toEqual([])
    expect(keptLinkPreviews(appData)).toEqual({ 'https://example.org/b': { title: 'B page' } })
  })

  it('takes a page’s picture with it past the limit, the page kept longest ago going first', async () => {
    const appData = tempDir()
    const folder = tempDir()
    const first = 'https://example.org/0'
    keepLinkPreview(appData, card(first, 'Page 0'), folder)
    await linkPicturesSettled()
    expect(pictures(folder)).toHaveLength(1)
    // The rest of the limit, kept since.
    const kept = JSON.parse(readFileSync(join(appData, 'link-previews.json'), 'utf8')) as unknown[]
    const more = Array.from({ length: KEPT_PAGES - 1 }, (_, i) => [`https://example.org/${i + 1}`, { title: `Page ${i + 1}` }])
    writeFileSync(join(appData, 'link-previews.json'), JSON.stringify([...kept, ...more]))
    keptLinkPreviews(tempDir())
    keepLinkPreview(appData, card('https://example.org/new', 'A new page'), folder)
    await linkPicturesSettled()
    const now = keptLinkPreviews(appData)
    expect(Object.keys(now)).toHaveLength(KEPT_PAGES)
    expect(now[first]).toBeUndefined()
    expect(pictures(folder)).toEqual([linkPicturePath('https://example.org/new', 'jpg').split('/').pop()])
  })

  it('reads a picture’s name from the kept file only when it is a path in the pictures’ folder', () => {
    const appData = tempDir()
    writeFileSync(
      join(appData, 'link-previews.json'),
      JSON.stringify([
        ['https://example.org/a', { title: 'A page', picture: '.aleph/link-pictures/abc.jpg' }],
        ['https://example.org/b', { title: 'B page', picture: '../outside.jpg' }],
      ]),
    )
    keptLinkPreviews(tempDir())
    expect(keptLinkPreviews(appData)).toEqual({
      'https://example.org/a': { title: 'A page', picture: '.aleph/link-pictures/abc.jpg' },
      'https://example.org/b': { title: 'B page' },
    })
  })
})
