// A card's picture, small (docs/plans/page-icons-and-covers.md, part 4b): a
// copy of a big picture at a card's size, kept in the app's cache and never
// in the workspace folder. The probe of 300 cards each holding a
// 12-megapixel photo found the window decoding every photo whole, 48 MB and
// about 70 ms each, again each time its card came back on screen; the
// copies decode in a millisecond. The window draws a copy on a thread of
// its own (src/lib/card-thumbs.worker.ts) and hands it here; the
// `aleph-asset:` handler serves it at `aleph-asset://thumb/<path>`. A copy is
// named by the picture's place, size and time, so a picture changed in the
// folder is drawn again and its old copy is left to the trim.

import { createHash } from 'node:crypto'
import { statSync } from 'node:fs'
import { mkdir, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { resolveAssetPath } from './assets.js'

/** The cache's folder, in the app's data folder. */
export const CARD_THUMBS_DIR = 'card-pictures'
/** A picture this size or smaller is served as it is: it decodes quickly. */
export const SMALL_PICTURE_BYTES = 300 * 1024
/** The largest copy taken: one at a card's size is a tenth of this. */
const MAX_THUMB_BYTES = 2 * 1024 * 1024
/** The copies kept: past this many, the oldest go, down to nine in ten. */
const MAX_THUMBS = 10_000

/** A copy's name: the picture's place, size and time, hashed. Null when there is no picture there. */
function copyName(file: string): string | null {
  try {
    const s = statSync(file)
    if (!s.isFile()) return null
    return `${createHash('sha1').update(`${file}\0${s.size}\0${s.mtimeMs}`).digest('hex')}.webp`
  } catch {
    // why: no picture at that path, so there is nothing to copy
    return null
  }
}

/**
 * What `aleph-asset://thumb/<relPath>` serves: the picture's copy when one
 * is kept; the picture itself when it is small or drawn in lines (SVG);
 * `wanted` when a copy should be drawn; null for a path outside the
 * workspace's `assets/`, or no picture there.
 */
export function cardThumbFile(cacheDir: string, workspaceDir: string, relPath: string): { file: string } | 'wanted' | null {
  const file = resolveAssetPath(workspaceDir, relPath)
  if (file === null) return null
  const name = copyName(file)
  if (name === null) return null
  if (extname(file).toLowerCase() === '.svg' || statSync(file).size <= SMALL_PICTURE_BYTES) return { file }
  const copy = join(cacheDir, name)
  try {
    statSync(copy)
    return { file: copy }
  } catch {
    // why: no copy kept yet
    return 'wanted'
  }
}

/** Whether `bytes` read as a WebP picture: `RIFF`, a length, `WEBP`. */
function isWebp(bytes: Uint8Array): boolean {
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  return bytes.length > 12 && tag(0) === 'RIFF' && tag(8) === 'WEBP'
}

let trimmed = false

/**
 * Keep the window's copy of the picture at `relPath`: a WebP no larger than
 * 2 MB, written whole or not at all. False when the path names no picture
 * in `assets/` or the bytes are no WebP. The first copy kept in a run trims
 * the cache to its size.
 */
export async function keepCardThumb(cacheDir: string, workspaceDir: string, relPath: string, bytes: Uint8Array): Promise<boolean> {
  const file = resolveAssetPath(workspaceDir, relPath)
  const name = file === null ? null : copyName(file)
  if (name === null || bytes.length > MAX_THUMB_BYTES || !isWebp(bytes)) return false
  await mkdir(cacheDir, { recursive: true })
  const part = join(cacheDir, `${name}.part`)
  await writeFile(part, bytes)
  await rename(part, join(cacheDir, name))
  if (!trimmed) {
    trimmed = true
    await trimCardThumbs(cacheDir, MAX_THUMBS)
  }
  return true
}

/** Past `most` copies, the oldest go, down to nine in ten of `most`; the count removed. */
export async function trimCardThumbs(cacheDir: string, most: number): Promise<number> {
  const names = (await readdir(cacheDir)).filter((n) => n.endsWith('.webp'))
  if (names.length <= most) return 0
  const dated = await Promise.all(names.map(async (n) => ({ n, at: (await stat(join(cacheDir, n))).mtimeMs })))
  dated.sort((a, b) => a.at - b.at)
  const gone = dated.slice(0, names.length - Math.floor(most * 0.9))
  await Promise.all(gone.map(({ n }) => unlink(join(cacheDir, n))))
  return gone.length
}
