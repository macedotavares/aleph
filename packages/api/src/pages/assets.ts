// The files a page loads, by their addresses: the stylesheet, the faces, and the one script of
// a private link's page.

import type { PageAnswer } from '../http/respond.js'
import { buildAssets } from './assets-build.js'
import { LINK_JS } from './link-js.js'

const built = await buildAssets()

export const { stylesheet, preload } = built

/** A name with a fingerprint in it never means other bytes, so a browser may keep the file. */
const KEPT = 'public, max-age=31536000, immutable'

const answers = new Map<string, PageAnswer>([
  ...built.files.map(({ path, type, bytes }): [string, PageAnswer] => [
    path,
    { status: 200, headers: { 'content-type': type, 'cache-control': KEPT }, body: bytes },
  ]),
  ['/assets/link.js', { status: 200, headers: { 'content-type': 'text/javascript; charset=utf-8' }, body: LINK_JS }],
])

/** The file at an address, or null where there is none. */
export const assetAt = (path: string): PageAnswer | null => answers.get(path) ?? null
