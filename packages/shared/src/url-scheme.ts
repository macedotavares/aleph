// The app's URL scheme (TASKS.md, App & settings, "A URL scheme"; your
// answer of 2026-10-08: the first part of the API, read-only). A link that
// opens a node from Mail, Things, a calendar event or a script:
//
//   aleph://id/<uuid>
//
// `id` as in Org's `[[id:…]]` links, which name a block the same way. It
// opens, and writes nothing. The main process registers the scheme and
// hands the id to the window; "Copy link" on a row's menu writes one.

export const URL_SCHEME = 'aleph'

/** The link that opens `blockId`: the id is the path's one segment, encoded. */
export function blockUrl(blockId: string): string {
  return `${URL_SCHEME}://id/${encodeURIComponent(blockId)}`
}

/**
 * The block a link names, or null for anything that is not one of ours. An
 * `:ID:` read from a file is kept as written (docs/plans/row-ids-and-times.md),
 * so the id is whatever the path's one segment decodes to: Aleph's own are
 * UUIDs, a file's can be anything.
 */
export function parseBlockUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    // why: text that isn't a URL names no block.
    return null
  }
  // A scheme of our own has an opaque host, which the parser leaves in its case.
  if (parsed.protocol !== `${URL_SCHEME}:` || parsed.hostname.toLowerCase() !== 'id') return null
  const segment = parsed.pathname.replace(/^\/+/u, '').replace(/\/+$/u, '')
  if (segment === '' || segment.includes('/')) return null
  try {
    return decodeURIComponent(segment)
  } catch {
    // why: a malformed escape (a lone %) decodes to no id.
    return null
  }
}
