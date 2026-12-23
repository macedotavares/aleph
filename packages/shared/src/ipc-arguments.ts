// What the window may send on the channels that take a folder, a path, an
// address or a past version's id (S5, docs/quality/security-findings.md).
// Only Aleph's own page can call a channel, so each check is a second line:
// it matters once the window is led elsewhere. A check returns the reason a
// call is refused, or null when its arguments are good. The main process
// throws the reason as an invalid-input error (`ipc/guard.ts` for the
// app-level channels, `ipc/registry.ts` for the registry's).
//
// A check accepts every value the app sends today and the shapes the main
// process then resolves itself: a workspace folder is absolute, an
// attachment's path is `assets/…` under the workspace, a web address is
// http or https, a past version's id is a full git commit id.

/** The workspace folder holding attachments (`ASSETS_DIR` in the desktop's `services/assets.ts`). */
const ASSETS_DIR = 'assets'

/** A full git commit id: 40 hexadecimal characters, nothing else. */
export function isCommitId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)
}

const isText = (value: unknown): value is string => typeof value === 'string'
const hasNul = (value: string): boolean => value.includes('\0')

/** A path as the platform's file dialogs give it: a drive, a share or a root. */
const ABSOLUTE = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/

function absolutePath(value: unknown, what: string): string | null {
  if (!isText(value) || value === '') return `${what} needs a folder path`
  if (hasNul(value)) return `${what} has a character a path cannot hold`
  if (!ABSOLUTE.test(value)) return `${what} needs a full path, and “${value}” is a relative one`
  return null
}

function attachmentPath(value: unknown): string | null {
  if (!isText(value) || value === '') return 'An attachment needs a path'
  if (hasNul(value)) return 'An attachment’s path has a character a path cannot hold'
  if (ABSOLUTE.test(value)) return `“${value}” is a full path, and an attachment’s path starts at ${ASSETS_DIR}/`
  if (!value.startsWith(`${ASSETS_DIR}/`)) return `“${value}” is outside ${ASSETS_DIR}/, where attachments live`
  if (value.split(/[\\/]/).includes('..')) return `“${value}” steps out of ${ASSETS_DIR}/`
  return null
}

function webAddress(value: unknown): string | null {
  if (!isText(value) || value === '') return 'A web address is needed'
  if (hasNul(value)) return 'A web address has a character it cannot hold'
  let url: URL
  try {
    url = new URL(value)
  } catch {
    // why: a string that does not parse is the refusal itself.
    return `“${value}” is not a web address`
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return `“${value}” is not an http or https address`
  return null
}

/** A site as a pill names it: a host, `example.com`, `[::1]` for a numeric one. */
function siteName(value: unknown): string | null {
  if (!isText(value) || value === '' || value.length > 253) return 'A site is a host name'
  if (/[\s\0/\\@?#]/.test(value)) return `“${value}” is not a host name`
  return null
}

const KEEP_PARTS = ['article', 'copy', 'picture', 'archive'] as const

function keepRequest(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return 'Keeping a page needs its address, title and parts'
  const request = value as Record<string, unknown>
  const bad = webAddress(request['url'])
  if (bad !== null) return bad
  if (!isText(request['title'])) return 'A kept page needs a title'
  const parts = request['parts']
  if (parts === null || typeof parts !== 'object') return 'Keeping a page needs the parts to keep'
  for (const part of KEEP_PARTS) {
    if (typeof (parts as Record<string, unknown>)[part] !== 'boolean') return `The part “${part}” is yes or no`
  }
  return null
}

type Check = (args: readonly unknown[]) => string | null

/** The app-level channels, their arguments in the order the bridge sends them. */
const APP_CHANNELS: Record<string, Check> = {
  'aleph:open_workspace_dir': ([dir]) => absolutePath(dir, 'A workspace'),
  'aleph:create_workspace': ([dir]) => absolutePath(dir, 'A new workspace'),
  'aleph:rename_asset': ([relPath, newName]) =>
    attachmentPath(relPath) ?? (isText(newName) && newName !== '' && !hasNul(newName) ? null : 'An attachment needs a new name'),
  'aleph:open_asset': ([relPath]) => attachmentPath(relPath),
  'aleph:reveal_asset': ([relPath]) => attachmentPath(relPath),
  'aleph:reveal_assets': ([relPaths]) => {
    if (!Array.isArray(relPaths)) return 'Revealing attachments needs their paths'
    for (const relPath of relPaths) {
      const bad = attachmentPath(relPath)
      if (bad !== null) return bad
    }
    return null
  },
  'aleph:trash_unused_assets': ([names]) => {
    if (!Array.isArray(names)) return 'Cleaning up needs the names of the files to move'
    for (const name of names) {
      if (!isText(name) || name === '') return 'A file to move needs a name'
      if (hasNul(name) || /[\\/]/.test(name) || name === '..' || name === '.') return `“${name}” is not a file name in ${ASSETS_DIR}/`
    }
    return null
  },
  'aleph:keep_page_estimate': ([url]) => webAddress(url),
  'aleph:keep_page': ([request]) => keepRequest(request),
  'aleph:link_preview': ([url]) => webAddress(url),
  // The phone's copy of a card's picture (backlog #1788): its address, and the bytes the window made.
  'aleph:link_picture_wanted': ([url]) => webAddress(url),
  'aleph:write_link_picture': ([url, bytes]) =>
    webAddress(url) ?? (bytes instanceof ArrayBuffer || bytes instanceof Uint8Array ? null : 'A card’s picture comes as its bytes'),
  'aleph:site_icon': ([site]) => siteName(site),
}

/** Why a call to an app-level channel is refused, or null: its arguments as the bridge sends them. */
export function checkAppChannelArguments(channel: string, args: readonly unknown[]): string | null {
  return APP_CHANNELS[channel]?.(args) ?? null
}

/** The registry's channels, whose arguments arrive as one object. */
const REGISTRY_CHANNELS: Record<string, (args: Record<string, unknown>) => string | null> = {
  history_open: ({ commit, blockId }) => {
    if (!isCommitId(commit)) return 'A past version is named by its full commit id'
    return isText(blockId) && blockId !== '' && !hasNul(blockId) ? null : 'A past version belongs to a block'
  },
}

/** Whether the registry checks `channel`'s arguments. */
export function registryChecks(channel: string): boolean {
  return channel in REGISTRY_CHANNELS
}

/** Why a call to a registry channel is refused, or null. */
export function checkRegistryArguments(channel: string, args: Record<string, unknown>): string | null {
  return REGISTRY_CHANNELS[channel]?.(args) ?? null
}
