// The pictures of the web link cards, for the phone (backlog #1788,
// docs/plans/web-link-pill.md). When a window shows a card whose page has a
// picture, a copy shrunk to the card's picture goes into the workspace
// folder's `.aleph/link-pictures/`, named by a hash of the address, and the
// card's page kept for the phone names it (`link-previews-kept.ts`), so the
// phone draws it without reading the web. A copy is a few KB: the middle of
// the picture at the card's proportions, 96 by 64 px at three pixels a
// point, the phone's screens; JPEG, or PNG for a picture that is see-through.
//
// The folder syncs, so it holds the pictures alone: no lock and no list. Each
// is made again from the web: a file missing is written again the next time
// the card shows. A page behind a sign-in has no picture and gets no file,
// and a picture nativeImage can't read (only PNG and JPEG) gets none either.
//
// nativeImage lives on the main process alone (Electron 44 gives it to no
// utility process and no worker thread, tried 2026-12-23), so a picture is
// decoded and shrunk there, one at a time, each in a turn of its own after
// the card's answer has gone; the files are read and written by node's
// thread pool. Measured on the Mac: about 5 ms for a picture of 1,200 by
// 1,200 and 22 ms for 3,000 by 3,000. A picture past `MAX_PIXELS` is left
// out, which keeps the longest turn near 60 ms (a 36-megapixel one took 130).

import { createHash } from 'node:crypto'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { nativeImage } from 'electron'
import { LINK_PICTURES_DIR } from '@aleph/shared'

/** The card's picture on the Mac, 96 by 64 px (`.web-embed-card-image`), at three pixels a point. */
const LINK_PICTURE_SIZE = { width: 288, height: 192 } as const
/** The most pixels a picture may hold to be shrunk (16 megapixels, about 60 ms of the main process). */
export const MAX_PIXELS = 16_000_000
const JPEG_QUALITY = 80

export type LinkPictureKind = 'jpg' | 'png'
const KINDS: readonly LinkPictureKind[] = ['jpg', 'png']

/** A rectangle of a picture, in its pixels. */
export interface PictureRect {
  x: number
  y: number
  width: number
  height: number
}

/** A picture shrunk for its card, and the kind of file it is. */
export interface ShrunkPicture {
  bytes: Buffer
  kind: LinkPictureKind
}

/** The path of `url`'s card's picture in the folder: a hash of the address, so the name says nothing of it. */
export function linkPicturePath(url: string, kind: LinkPictureKind): string {
  return `${LINK_PICTURES_DIR}/${createHash('sha256').update(url).digest('hex').slice(0, 32)}.${kind}`
}

/** The start of a JPEG frame's header: SOF0 to SOF15, less DHT (C4), JPG (C8) and DAC (CC). */
const isFrameMarker = (m: number): boolean => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc

/** A JPEG's pixels, from its first frame's header: its markers are walked to it. */
function jpegPixels(bytes: Buffer): number | null {
  let at = 2
  while (at + 9 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] ?? 0
    // A fill byte, or a marker that has no length (RST0 to RST7, TEM).
    if (marker === 0xff || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += marker === 0xff ? 1 : 2
      continue
    }
    if (isFrameMarker(marker)) return bytes.readUInt16BE(at + 5) * bytes.readUInt16BE(at + 7)
    // The scan starts before any frame: no picture this reads.
    if (marker === 0xda) return null
    at += 2 + bytes.readUInt16BE(at + 2)
  }
  return null
}

/**
 * The pixels a PNG or a JPEG holds, read from its header, a few bytes in;
 * null for any other file, or a header it can't read.
 */
export function headerPixels(bytes: Buffer): number | null {
  if (bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.toString('latin1', 12, 16) === 'IHDR') {
    return bytes.readUInt32BE(16) * bytes.readUInt32BE(20)
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return jpegPixels(bytes)
  return null
}

/**
 * The part of a picture of `width` by `height` pixels the card shows: its
 * middle at the card's proportions, as the Mac's `object-fit: cover` draws it.
 */
export function coverCrop(width: number, height: number): PictureRect {
  const { width: w, height: h } = LINK_PICTURE_SIZE
  // Wider than the card: its sides are cut; taller, its top and bottom.
  if (width * h > height * w) {
    const cut = Math.max(1, Math.min(width, Math.round((height * w) / h)))
    return { x: Math.floor((width - cut) / 2), y: 0, width: cut, height }
  }
  const cut = Math.max(1, Math.min(height, Math.round((width * h) / w)))
  return { x: 0, y: Math.floor((height - cut) / 2), width, height: cut }
}

/** Whether a bitmap of four bytes a pixel, its alpha last, has a pixel that isn't opaque. */
function seeThrough(bitmap: Buffer): boolean {
  for (let i = 3; i < bitmap.length; i += 4) if (bitmap[i] !== 255) return true
  return false
}

/**
 * The page's picture, a data URL as `link-preview.ts` hands it to the card,
 * shrunk for the phone: its middle at the card's proportions, at most
 * `LINK_PICTURE_SIZE` and never made larger. Null for a kind nativeImage
 * can't read, one past `MAX_PIXELS`, and one it can't decode.
 */
export function shrinkLinkPicture(dataUrl: string): ShrunkPicture | null {
  const head = /^data:image\/(?:png|jpeg);base64,/iu.exec(dataUrl)
  if (head === null) return null
  const bytes = Buffer.from(dataUrl.slice(head[0].length), 'base64')
  const pixels = headerPixels(bytes)
  if (pixels === null || pixels === 0 || pixels > MAX_PIXELS) return null
  const image = nativeImage.createFromBuffer(bytes)
  if (image.isEmpty()) return null
  const { width, height } = image.getSize()
  const crop = coverCrop(width, height)
  const cut = image.crop(crop)
  const small = crop.width > LINK_PICTURE_SIZE.width ? cut.resize({ ...LINK_PICTURE_SIZE, quality: 'good' }) : cut
  if (small.isEmpty()) return null
  return seeThrough(small.toBitmap()) ? { bytes: small.toPNG(), kind: 'png' } : { bytes: small.toJPEG(JPEG_QUALITY), kind: 'jpg' }
}

/** The addresses whose picture couldn't be shrunk this session: a card shown again doesn't try again, one read afresh does. */
const unshrinkable = new Set<string>()

/** The pictures' work, one at a time, in the order it was asked: a removal waits for a write of the same card. */
let queue: Promise<void> = Promise.resolve()

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(
    // A turn of its own, after whatever asked: the card's answer goes first.
    () => new Promise<void>((resolve) => setImmediate(resolve)).then(work),
  )
  queue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/** Once the pictures' work asked so far is done. */
export function linkPicturesSettled(): Promise<void> {
  return queue
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    // why: a file that can't be read is missing: it is written again.
    return false
  }
}

/** Writes `bytes` at `path` in the folder by a rename, so a reader never sees half of one. */
async function writeInFolder(folder: string, path: string, bytes: Buffer): Promise<void> {
  const file = join(folder, path)
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  try {
    await writeFile(tmp, bytes)
    await rename(tmp, file)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
}

/**
 * Makes sure the picture of `url`'s card is in `folder`: a file there already
 * is kept as it is (`was`, the path its kept page names, looked for first);
 * one missing is shrunk from `image` and written. The path found or written,
 * or null when the picture can't be shrunk or written.
 */
export function keepLinkPicture(folder: string, url: string, image: string, was: string | null = null): Promise<string | null> {
  return inTurn(async () => {
    const paths = [...new Set([...(was === null ? [] : [was]), ...KINDS.map((kind) => linkPicturePath(url, kind))])]
    for (const path of paths) if (await isFile(join(folder, path))) return path
    if (unshrinkable.has(url)) return null
    try {
      const shrunk = shrinkLinkPicture(image)
      if (shrunk === null) {
        unshrinkable.add(url)
        return null
      }
      const path = linkPicturePath(url, shrunk.kind)
      await writeInFolder(folder, path, shrunk.bytes)
      return path
    } catch (err) {
      console.error('[link-pictures] a card’s picture could not be made; it is tried again when the card shows:', err)
      return null
    }
  })
}

/** Removes the picture of `url`'s card from `folder`, of either kind: its card was taken off, or its page went. */
export function removeLinkPicture(folder: string, url: string): Promise<void> {
  unshrinkable.delete(url)
  return inTurn(async () => {
    for (const kind of KINDS) {
      try {
        await rm(join(folder, linkPicturePath(url, kind)), { force: true })
      } catch {
        // why: a picture that can't be removed now stays as a file nothing names: the phone reads only the pictures its snapshot names.
      }
    }
  })
}
