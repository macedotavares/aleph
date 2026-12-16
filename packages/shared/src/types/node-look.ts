// A node's look (docs/plans/page-icons-and-covers.md): an emoji drawn before
// its name, `:ICON:`, and a picture across its page's top, `:COVER:`, a file
// link into the workspace's `assets/` that Emacs follows with `C-c C-o`.
// Each is kept in the node's drawer and written only when set; neither is
// part of the name, so the name sorts and is found without it.

import { DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '../constants/index.js'
import { dateOfId, yearOfId } from '../block-id.js'
import { figureKindOf } from './assets.js'

/** What says whether a node takes an icon and a cover. */
export interface LookFacts {
  id: string
  /** A tag block, directly under Tags. */
  tag: boolean
  /** A field's definition. */
  definition: boolean
  /** The file it holds whole, when its text is one file link; null otherwise. */
  file: string | null
}

/**
 * Whether a node takes an icon and a cover: not a tag, a field, the anchors
 * holding them, the Calendar, a year, a month or a day, nor an image or a
 * video node (your answers of 2026-11-25 and 2026-12-16).
 */
export function takesLookFacts(f: LookFacts): boolean {
  if (f.id === DAYS_BLOCK_ID || f.id === TAGS_BLOCK_ID || f.id === PROPERTIES_BLOCK_ID) return false
  if (yearOfId(f.id) !== null || dateOfId(f.id) !== null || f.tag || f.definition) return false
  const figure = f.file === null ? null : figureKindOf(f.file)
  return figure !== 'image' && figure !== 'video'
}

/** A node's icon as the window lists them: the node, and its emoji. */
export interface NodeIconEntry {
  id: string
  icon: string
}

/** A node's cover: the picture's path in the folder, `assets/NAME`. */
export interface NodeCover {
  path: string
}

/** `:ICON:`'s value read back: the emoji as written, or null for none. */
export function parseNodeIcon(text: string | null | undefined): string | null {
  const icon = (text ?? '').trim()
  return icon === '' ? null : icon
}

/** `:COVER:`'s value: a link to its file, with no label. */
export function formatCoverLink(path: string): string {
  return `[[file:${path}]]`
}

/**
 * `:COVER:` read back: the path its file link names (`[[file:PATH]]`, with
 * or without a label), or a path written bare by hand, with or without
 * `file:`. Null for none, and for a link to anything but a file.
 */
export function parseCoverLink(text: string | null | undefined): string | null {
  const value = (text ?? '').trim()
  const link = /^\[\[file:([^\]]+)\](?:\[[^\]]*\])?\]$/u.exec(value)
  if (link !== null) return orNull(link[1])
  if (value.startsWith('[[')) return null
  return orNull(value.startsWith('file:') ? value.slice('file:'.length) : value)
}

const orNull = (text: string | undefined): string | null => {
  const t = (text ?? '').trim()
  return t === '' ? null : t
}
