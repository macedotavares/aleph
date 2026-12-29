// A shared node's document (docs/plans/shared-node.md, D1 to D3): one Loro
// document in the shape of one bucket of the workspace's document
// (`document.ts`), so the reader, the translator and the applier that keep
// your devices in step read and write it too. It holds
//
//   blocks    each of its rows a map, its record, with the row's text as a
//             Loro text under `text`, its formatting as marks (D2)
//   lists     each of its rows' child list, as the workspace's lists are
//   members   each member's signed profile card, by their person key (D30)
//
// The workspace's own document keeps a row's text as one value: character
// merge is paid for only inside shared nodes. A phone writes this document
// too (SN8), so its names, and the marks' rules, are named here.

import type { Emphasis } from './org-code.js'

/** The map of the rows' records. */
export const SHARED_BLOCKS = 'blocks'
/** The map of the rows' child lists. */
export const SHARED_LISTS = 'lists'
/** The map of the members' profile cards. */
export const SHARED_MEMBERS = 'members'
/** The key of a row's text in its record. */
export const SHARED_TEXT = 'text'
/**
 * The seconds a person's typing goes on as one of Loro's changes, each kept
 * with its time and its writer: how closely a shared node's History can tell
 * what was written when (SN5). Loro's own 1,000 would make a quarter of an
 * hour of typing one change with one time, and a node shared like that can't
 * be put right later, so every copy that writes sets this from the first.
 */
export const SHARED_CHANGE_SECONDS = 10

/**
 * The marks a shared row's text carries (D3): the five emphases, inline code
 * with its Org marker, and the four pieces kept whole, each one placeholder
 * character (`ATOM_CHAR`, `shared-text.ts`).
 */
export type SharedMarkKey = Emphasis | 'code' | 'pill' | 'web' | 'file' | 'formula'

/** How a mark grows when text is typed at its edge, as Loro's `configTextStyle` takes it. */
export interface SharedTextStyle {
  expand: 'after' | 'none'
}

/**
 * The `configTextStyle` argument every copy of a shared document is made with,
 * before any mark is read or written (D3). An emphasis grows with text typed
 * at its end, as it does in the editor. Code doesn't, and a piece kept whole
 * never does, since a letter typed beside a mention is no part of it.
 */
export const SHARED_TEXT_STYLES: Readonly<Record<SharedMarkKey, SharedTextStyle>> = {
  bold: { expand: 'after' },
  italic: { expand: 'after' },
  underline: { expand: 'after' },
  strike: { expand: 'after' },
  highlight: { expand: 'after' },
  code: { expand: 'none' },
  pill: { expand: 'none' },
  web: { expand: 'none' },
  file: { expand: 'none' },
  formula: { expand: 'none' },
}
