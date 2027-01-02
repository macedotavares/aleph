// The files a page loads, by their addresses: the stylesheet, the faces and the script.

import type { PageAnswer } from '../http/respond.js'
import { buildAssets } from './assets-build.js'

const built = await buildAssets()

export const { stylesheet, script, preload } = built

/** A name with a fingerprint in it never means other bytes, so a browser may keep the file. */
export const KEPT = 'public, max-age=31536000, immutable'

const answers = new Map(
  built.files.map(({ path, type, bytes }): [string, PageAnswer] => [
    path,
    { status: 200, headers: { 'content-type': type, 'cache-control': KEPT }, body: bytes },
  ]),
)

/** The file at an address, or null where there is none. */
export const assetAt = (path: string): PageAnswer | null => answers.get(path) ?? null
