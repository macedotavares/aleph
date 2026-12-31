// The pictures and films an export links on the other app's servers, saved
// in the workspace's `assets/` (docs/plans/tana-import.md): the export holds
// their addresses alone, and an address stops working with the account.

import { basename, extname } from 'node:path'
import { saveAsset } from './services/assets.js'

const AT_ONCE = 4
const WAIT_MS = 60_000

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/heic': '.heic',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'application/pdf': '.pdf',
}

/** A file's name from its address, or from what the server says it is when the address names none. */
function nameOf(address: string, type: string | null): string {
  // A storage address holds the whole path as one part, its slashes encoded.
  let path = new URL(address).pathname
  try {
    path = decodeURIComponent(path)
  } catch {
    // why: a stray % in a path names the file as written
  }
  const name = basename(path) || 'file'
  return extname(name) === '' ? `${name}${EXTENSIONS[(type ?? '').split(';')[0]?.trim() ?? ''] ?? ''}` : name
}

export interface FetchedMedia {
  /** Each address saved, to the path its link carries. */
  saved: Map<string, string>
  /** Each address left as a link, with why. */
  failed: Map<string, string>
}

/** Saves what each address holds in the workspace at `folder`, a few at a time. One that fails stays a link. */
export async function fetchMedia(folder: string, addresses: readonly string[], get: typeof fetch = fetch): Promise<FetchedMedia> {
  const out: FetchedMedia = { saved: new Map(), failed: new Map() }
  const queue = [...addresses]
  const work = async (): Promise<void> => {
    for (let address = queue.shift(); address !== undefined; address = queue.shift()) {
      try {
        const answer = await get(address, { signal: AbortSignal.timeout(WAIT_MS) })
        if (!answer.ok) throw new Error(`the server answered ${String(answer.status)}`)
        const bytes = new Uint8Array(await answer.arrayBuffer())
        out.saved.set(address, saveAsset(folder, nameOf(address, answer.headers.get('content-type')), bytes).relPath)
      } catch (e) {
        // why: the row keeps the link, and the report names the address and the reason
        out.failed.set(address, e instanceof Error ? e.message : String(e))
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  return out
}
