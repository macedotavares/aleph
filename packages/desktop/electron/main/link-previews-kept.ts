// The pages of the cards shown, kept for the phone (backlog #1772,
// docs/plans/web-link-pill.md): a link's card is read in this process when a
// window shows it (`link-preview.ts`), and kept for the session alone. The
// phone draws a card where the Mac does, from the snapshot, which is written
// after a save whatever the windows showed this session; so each card's page
// is kept here too, its title and its site's name, by its address, in app
// data (`link-previews.json`), as the sites' icons are (`site-icons.json`).
// A card taken off its row forgets it. The phone reads nothing from the web,
// so a page's picture comes as a copy the Mac shrank into the workspace
// folder (`link-pictures.ts`, backlog #1788), which the kept page names once
// it is written, and which goes with the card.
//
// Kept for every workspace at once: the snapshot carries the pages its own
// rows name (`org-sync/snapshot-web.ts`). At most `KEPT_PAGES`, the one kept
// longest ago going first, so the file stays small however long it is used;
// the pictures of the pages that go past it leave the open workspace's folder.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isLinkPicturePath, type LinkPreview, type SnapshotLinkPreview } from '@aleph/shared'
import { keepLinkPicture, removeLinkPicture } from './link-pictures.js'

const FILE = 'link-previews.json'
/** The most pages kept, a few hundred KB at most. */
export const KEPT_PAGES = 5_000
/** A title and a site's name are cut to these, as no card shows more. */
const TITLE_LIMIT = 300
const SITE_LIMIT = 100

let keptDir: string | null = null
/** The pages by address, the one kept longest ago first. */
let kept: Map<string, SnapshotLinkPreview> | null = null
/** `kept` as the snapshot takes it, made again after a change. */
let asRecord: Record<string, SnapshotLinkPreview> | null = null

function load(appDataDir: string): Map<string, SnapshotLinkPreview> {
  if (kept !== null && keptDir === appDataDir) return kept
  keptDir = appDataDir
  asRecord = null
  kept = new Map()
  try {
    const path = join(appDataDir, FILE)
    const raw: unknown = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : []
    if (Array.isArray(raw)) for (const entry of raw as unknown[]) keepEntry(kept, entry)
  } catch {
    // why: a kept file that can't be read starts empty; each card's page is kept again as it shows.
  }
  return kept
}

/** One entry of the file, `[address, page]`, kept when it is one. */
function keepEntry(into: Map<string, SnapshotLinkPreview>, entry: unknown): void {
  if (!Array.isArray(entry) || typeof entry[0] !== 'string') return
  const page = entry[1] as Partial<Record<string, unknown>> | null
  if (page === null || typeof page !== 'object') return
  const kept = cut(typeof page['title'] === 'string' ? page['title'] : null, typeof page['siteName'] === 'string' ? page['siteName'] : null)
  if (isLinkPicturePath(page['picture'])) kept.picture = page['picture']
  into.set(entry[0], kept)
}

function save(appDataDir: string, all: Map<string, SnapshotLinkPreview>): void {
  asRecord = null
  const path = join(appDataDir, FILE)
  try {
    writeFileSync(`${path}.tmp`, JSON.stringify([...all]))
    renameSync(`${path}.tmp`, path)
  } catch {
    // why: the pages stay kept for the session, and are kept again as their cards show.
  }
}

/** A card's page as the phone draws it: its title and its site's name, each when there and cut to what a card shows. */
function cut(title: string | null, siteName: string | null): SnapshotLinkPreview {
  const page: SnapshotLinkPreview = {}
  const t = title?.replace(/\s+/g, ' ').trim().slice(0, TITLE_LIMIT)
  const s = siteName?.replace(/\s+/g, ' ').trim().slice(0, SITE_LIMIT)
  if (t) page.title = t
  if (s) page.siteName = s
  return page
}

const sameCard = (a: SnapshotLinkPreview, b: SnapshotLinkPreview): boolean => a.title === b.title && a.siteName === b.siteName && a.picture === b.picture

/**
 * Keeps the page of a card shown, and gives the preview back at once. A
 * video's player is no card, and a page kept as it reads now writes nothing.
 * With the open workspace's `folder`, the page's picture is made sure of
 * there after the answer (`link-pictures.ts`), and the page names it once it
 * is written; a page that has no picture now loses its file.
 */
export function keepLinkPreview(appDataDir: string, preview: LinkPreview | null, folder: string | null = null): LinkPreview | null {
  if (preview?.player !== null) return preview
  const all = load(appDataDir)
  const page = cut(preview.title, preview.siteName)
  const was = all.get(preview.url)
  // The picture's file stays named while the page has a picture: it is looked for below.
  if (preview.image !== null && was?.picture !== undefined) page.picture = was.picture
  if (was === undefined || !sameCard(was, page)) {
    keepLast(all, preview.url, page, folder)
    save(appDataDir, all)
  }
  if (folder === null) return preview
  if (preview.image !== null) void namePicture(appDataDir, folder, preview.url, preview.image, page.picture ?? null)
  else if (was?.picture !== undefined) void removeLinkPicture(folder, preview.url)
  return preview
}

/** Kept again, a page goes last: the one kept longest ago goes first past the limit, with its picture in `folder`. */
function keepLast(all: Map<string, SnapshotLinkPreview>, url: string, page: SnapshotLinkPreview, folder: string | null): void {
  all.delete(url)
  all.set(url, page)
  for (const [address, gone] of all) {
    if (all.size <= KEPT_PAGES) break
    all.delete(address)
    if (gone.picture !== undefined && folder !== null) void removeLinkPicture(folder, address)
  }
}

/** The page of `url` names its picture once the file is in `folder`, and none when it couldn't be made. */
async function namePicture(appDataDir: string, folder: string, url: string, image: string, was: string | null): Promise<void> {
  const path = await keepLinkPicture(folder, url, image, was)
  const all = load(appDataDir)
  const page = all.get(url)
  // Forgotten meanwhile: its removal follows the write.
  if (page === undefined || page.picture === (path ?? undefined)) return
  const named: SnapshotLinkPreview = { ...page }
  if (path === null) delete named.picture
  else named.picture = path
  // In its place: a picture written is no page kept again.
  all.set(url, named)
  save(appDataDir, all)
}

/** Forgets the page of `url`, and its picture in the open workspace's `folder`: its card was taken off its row, or is read afresh. */
export function forgetKeptLinkPreview(appDataDir: string, url: string, folder: string | null = null): void {
  const all = load(appDataDir)
  if (all.delete(url)) save(appDataDir, all)
  if (folder !== null) void removeLinkPicture(folder, url)
}

/** The pages kept, by address: the phone's snapshot carries those its rows name. */
export function keptLinkPreviews(appDataDir: string): Readonly<Record<string, SnapshotLinkPreview>> {
  const all = load(appDataDir)
  asRecord ??= Object.fromEntries(all)
  return asRecord
}
