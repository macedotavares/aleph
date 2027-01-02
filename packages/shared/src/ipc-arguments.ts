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

import { DOMAIN, HANDLE_NAME } from './instance-format.js'
import { OPERATOR_CODE, operatorOrderProblems } from './operator-format.js'
import { isPublishedId } from './published-format.js'

/** The workspace folder holding attachments (`ASSETS_DIR` in the desktop's `services/assets.ts`). */
const ASSETS_DIR = 'assets'

/** A full git commit id: 40 hexadecimal characters, nothing else. */
export function isCommitId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)
}

/** A version of a shared node: where its document stood, as Loro names a point of it (`electron/main/sharing/versions.ts`). */
export function isSharedVersionId(value: unknown): value is string {
  return typeof value === 'string' && /^shared-\d+@\d+(?:\+\d+@\d+)*$/.test(value)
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

// The identity channels (docs/plans/n1-identity.md, 4.5). What is typed into
// them (a passphrase, the sheet's words, an approval's words) is never quoted
// in a refusal: a message could reach a log.
const IDENTITY_TEXT_LIMIT = 20_000
const IDENTITY_WORDS_LIMIT = 24
const IDENTITY_WORD_LIMIT = 256
/** The longest display name the channel carries, in UTF-16 units: N2's rules then allow 64 characters of it. */
const IDENTITY_NAME_LIMIT = 256

const identityText = (value: unknown, what: string): string | null =>
  isText(value) && value.length <= IDENTITY_TEXT_LIMIT ? null : `${what} must be text of a sensible length`
const identityTextOrNull = (value: unknown, what: string): string | null => (value === null ? null : identityText(value, what))

function identityWords(value: unknown, what: string): string | null {
  if (!Array.isArray(value) || value.length > IDENTITY_WORDS_LIMIT) return `${what} must be a short list of words`
  return value.every((word) => isText(word) && word.length <= IDENTITY_WORD_LIMIT) ? null : `${what} must be a short list of words`
}

/** A display name as `identity:set-name` takes it: text of at most 256 characters, or null to show none. The service holds it to N2's rules. */
const identityName = (value: unknown): string | null =>
  value === null || (isText(value) && value.length <= IDENTITY_NAME_LIMIT) ? null : 'A name must be text of a sensible length, or none'

/** A device's key as the identity channels take it: 64 lowercase hexadecimal characters. */
const identityDevice = (value: unknown): string | null => (isText(value) && /^[0-9a-f]{64}$/.test(value) ? null : 'A device is named by its key')

const noArguments = (args: readonly unknown[]): string | null => (args.length === 0 ? null : 'This call takes no arguments')

// The publishing channels (docs/plans/n4-publish.md, 4.11). An address as
// typed is checked for its size alone: the service drops its scheme and path,
// and answers `bad-address` when no domain is left.
const PUBLISHED_ADDRESS_LIMIT = 2_048
/** The most rows of the list of published nodes one call reads. */
const PUBLISHED_LIST_LIMIT = 1_000

const publishedId = (value: unknown): string | null => (isPublishedId(value) ? null : 'A node is named by its id')
const publishedAddress = (value: unknown): string | null =>
  isText(value) && value.length <= PUBLISHED_ADDRESS_LIMIT ? null : 'An instance’s address must be text of a sensible length'
const publishedDomainName = (value: unknown): string | null => (isText(value) && DOMAIN.test(value) ? null : 'An instance is named by its domain')
const publishedHandle = (value: unknown): string | null => (isText(value) && HANDLE_NAME.test(value) ? null : 'That is not a handle')
const isCount = (value: unknown, least: number, most: number): boolean => Number.isInteger(value) && (value as number) >= least && (value as number) <= most

function resignChoice(value: unknown): string | null {
  const { changed, elsewhere } = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const known = (changed === 'publish-mine' || changed === 'unpublish') && (elsewhere === 'leave' || elsewhere === 'unpublish')
  return known ? null : 'What to do with the nodes that differ is a choice of two'
}
// The sharing channels (docs/plans/shared-node.md, step 6). An
// invitation link is a secret, so a refusal never quotes what was sent.
const SHARING_LINK_LIMIT = 2048
const SHARING_NAME_LIMIT = 200
const linkText = (value: unknown, what: string): string | null =>
  isText(value) && value.length <= SHARING_LINK_LIMIT ? null : `${what} must be text of a sensible length`
/** A handle with its instance's domain, each at its longest, with room for the spaces around them. */
const SHARING_HANDLE_LIMIT = 320
/** The most a window sends at once: a document's update, or a caret's presence. */
const SHARING_BYTES_LIMIT = 16 * 1024 * 1024

const BLOCK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const sharedNodeId = (value: unknown): string | null => (isText(value) && BLOCK_ID.test(value) ? null : 'A shared node is named by its id')
const sharingBytes = (value: unknown): string | null =>
  (value instanceof Uint8Array || value instanceof ArrayBuffer) && value.byteLength <= SHARING_BYTES_LIMIT
    ? null
    : 'A change to a shared node comes as its bytes'
/** The most rows a step of History names: more than any one gesture touches. */
const SHARING_ROWS_LIMIT = 100_000
const sharingRows = (value: unknown): string | null =>
  Array.isArray(value) && value.length <= SHARING_ROWS_LIMIT && value.every((row) => isText(row) && row.length <= 64) ? null : 'A step’s rows come as their ids'
const sharingKey = (value: unknown, what: string): string | null => (isText(value) && /^[0-9a-f]{64}$/.test(value) ? null : `${what} is named by its key`)
const sharingInvitation = (value: unknown): string | null => (isText(value) && /^[0-9a-f]{32}$/.test(value) ? null : 'An invitation is named by its id')

/** The most people of a node one call names. */
const SHARING_PEOPLE_LIMIT = 10_000
const linkReset = (value: unknown): string | null => (value === undefined || value === true ? null : 'A link is reset or stays')

/** Who a node's private link lets in, and who stays of those who came by it. */
function linkAction({ node, to, keep, reset }: Record<string, unknown>): string | null {
  if (to !== 'people' && to !== 'link-view' && to !== 'link-edit') return 'A link lets nobody in, lets people view or lets them edit'
  const people = Array.isArray(keep) && keep.length <= SHARING_PEOPLE_LIMIT && keep.every((person) => sharingKey(person, 'A person') === null)
  return sharedNodeId(node) ?? (people ? null : 'Those who stay are named by their keys') ?? linkReset(reset)
}

/** What names a shared node and nothing else. */
const OF_A_NODE: ReadonlySet<unknown> = new Set(['copy-link', 'release', 'told', 'release-stop', 'take-back-stop'])
const ENDING: ReadonlySet<unknown> = new Set(['remove', 'leave', 'stop'])

/** What ends a node's sharing: someone taken out, this person leaving, or the owner's stop, with or without the Trash. */
function endingAction(action: Record<string, unknown>): string | null {
  const node = sharedNodeId(action['node'])
  if (node !== null || action['do'] === 'leave') return node
  if (action['do'] === 'remove') return sharingKey(action['person'], 'A person') ?? linkReset(action['reset'])
  if (action['trash'] !== undefined && typeof action['trash'] !== 'boolean') return 'A node goes to the Trash or stays'
  return action['hold'] === undefined || typeof action['hold'] === 'boolean' ? null : 'A stop waits for its notice or goes at once'
}

/** What names someone in a node, or changes what they may do there. */
const memberAction = (action: Record<string, unknown>): string | null =>
  sharedNodeId(action['node']) ??
  sharingKey(action['person'], 'A person') ??
  (action['role'] === 'edit' || action['role'] === 'view' ? null : 'Someone can edit a shared node or view it')

/** A private link to open. What it is refused with never quotes the link, which is a secret. */
const openLinkAction = ({ link, here }: Record<string, unknown>): string | null =>
  linkText(link, 'A link') ?? (here === undefined || here === true ? null : 'A link is looked for here, or opened')

/** What the Share window and Network ask (`NetworkAction`): each by its own name, with its own fields. */
function networkAction(value: unknown): string | null {
  const action = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  switch (action['do']) {
    case 'find':
      return isText(action['typed']) && action['typed'].length <= SHARING_HANDLE_LIMIT ? null : 'A handle must be text of a sensible length'
    case 'share':
    case 'role':
      return memberAction(action)
    case 'accept':
    case 'decline':
    case 'block':
      return sharingKey(action['room'], 'A shared node') ?? sharingKey(action['from'], 'A person')
    case 'unblock':
      return sharingKey(action['person'], 'A person')
    case 'look':
      return null
    case 'link':
      return linkAction(action)
    case 'open-link':
      return openLinkAction(action)
    default:
      if (OF_A_NODE.has(action['do'])) return sharedNodeId(action['node'])
      return ENDING.has(action['do']) ? endingAction(action) : 'That is nothing the network does'
  }
}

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
  'identity:state': noArguments,
  'identity:unlock': ([passphrase]) => identityText(passphrase, 'A passphrase'),
  'identity:create': ([passphrase]) => identityTextOrNull(passphrase, 'A passphrase'),
  'identity:sheet': noArguments,
  'identity:challenge': noArguments,
  'identity:confirm-sheet': ([answers]) => identityWords(answers, 'The answers'),
  'identity:recover': ([text, passphrase, other]) =>
    identityText(text, 'The recovery sheet') ??
    identityTextOrNull(passphrase, 'A passphrase') ??
    (typeof other === 'boolean' ? null : 'Whether to use another identity is yes or no'),
  'identity:ask': noArguments,
  'identity:cancel-ask': noArguments,
  'identity:approve': ([words]) => identityWords(words, 'The words'),
  'identity:remove': ([device]) => identityDevice(device),
  'identity:rejoin': noArguments,
  'identity:forget-key': noArguments,
  'identity:set-name': ([name]) => identityName(name),
  'published:state': noArguments,
  'published:look': ([address]) => publishedAddress(address),
  'published:claim': ([domain, handle]) => publishedDomainName(domain) ?? publishedHandle(handle),
  'published:operator-claim': ([address, code]) =>
    publishedAddress(address) ?? (isText(code) && OPERATOR_CODE.test(code) ? null : 'That is not an instance’s code'),
  'published:operator-order': ([domain, order]) => publishedDomainName(domain) ?? operatorOrderProblems(order)[0] ?? null,
  'published:plan': ([id]) => publishedId(id),
  'published:send': ([id, quiet]) => publishedId(id) ?? (quiet === undefined || typeof quiet === 'boolean' ? null : 'Whether to publish quietly is yes or no'),
  'published:unpublish-plan': ([id]) => publishedId(id),
  'published:unpublish': ([id]) => publishedId(id),
  'published:keep': ([id]) => publishedId(id),
  'published:cancel': noArguments,
  'published:list': ([offset, limit]) =>
    isCount(offset, 0, Number.MAX_SAFE_INTEGER) && isCount(limit, 1, PUBLISHED_LIST_LIMIT) ? null : 'A page of the list is where it starts and how many rows',
  'published:resign-plan': ([device]) => identityDevice(device),
  'published:resign': ([device, choice, anyway]) =>
    identityDevice(device) ?? resignChoice(choice) ?? (typeof anyway === 'boolean' ? null : 'Whether to go on is yes or no'),
  'sharing:profile': noArguments,
  'sharing:set-name': ([name]) => (isText(name) && name.length <= SHARING_NAME_LIMIT ? null : 'A name must be text of a sensible length'),
  'sharing:share': ([node]) => sharedNodeId(node),
  'sharing:invite': ([node]) => sharedNodeId(node),
  'sharing:cancel-invite': ([node, invitation]) => sharedNodeId(node) ?? sharingInvitation(invitation),
  'sharing:join': ([link]) => linkText(link, 'An invitation link'),
  'sharing:dismiss-join': ([room]) => sharingKey(room, 'A request to join'),
  'sharing:network': ([action]) => networkAction(action),
  'sharing:open': ([node]) => sharedNodeId(node),
  'sharing:close': ([node]) => sharedNodeId(node),
  'sharing:update': ([node, bytes]) => sharedNodeId(node) ?? sharingBytes(bytes),
  'sharing:presence': ([node, bytes]) => sharedNodeId(node) ?? sharingBytes(bytes),
  'sharing:later': ([node, since, rows]) => sharedNodeId(node) ?? sharingBytes(since) ?? sharingRows(rows),
}

/** Why a call to an app-level channel is refused, or null: its arguments as the bridge sends them. */
export function checkAppChannelArguments(channel: string, args: readonly unknown[]): string | null {
  return APP_CHANNELS[channel]?.(args) ?? null
}

/** The registry's channels, whose arguments arrive as one object. */
const REGISTRY_CHANNELS: Record<string, (args: Record<string, unknown>) => string | null> = {
  history_open: ({ commit, blockId }) => {
    if (!isCommitId(commit) && !isSharedVersionId(commit)) return 'A past version is named by its full commit id'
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
