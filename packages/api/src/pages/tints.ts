// The sheet of a page's tag colours (docs/plans/published-colours-and-days.md). A page's policy
// allows no inline style, so the page links a second stylesheet whose address says which
// colours it holds, and the instance writes the sheet from that address alone.

import { createHash } from 'node:crypto'
import { isCustomTagColor, isTagColorName, TAG_COLOR_NAMES } from '@aleph/shared'
import type { PageAnswer } from '../http/respond.js'
import { KEPT } from './assets.js'
import { MOST_COLORS, MOST_SETS, ruleOf, type Tints } from './tint-sets.js'

/** The longest address that is read. One that holds the most of both is shorter. */
const MOST_CHARS = 5000

/** A fingerprint of how a colour is written, so a browser that keeps a sheet for good never keeps one from an earlier way. */
const FORM = createHash('sha256')
  .update([...TAG_COLOR_NAMES, '808080', 'green-purple'].map(ruleOf).join(''))
  .digest('hex')
  .slice(0, 8)
const START = `/assets/tints-${FORM}/`
const END = '.css'

/** The address of the sheet that holds every set `tints` gathered, or null when none was. */
export function tintsAddress(tints: Tints): string | null {
  const sets = tints.sets()
  return sets.length === 0 ? null : `${START}${sets.join()}${END}`
}

const isSet = (key: string): boolean => {
  const words = key.split('-')
  return words.length <= MOST_COLORS && words.every((word) => isTagColorName(word) || isCustomTagColor(`#${word}`))
}

/** The sheet at an address, or null for an address `makeTints` can't give. */
export function tintsAt(path: string): PageAnswer | null {
  if (path.length > MOST_CHARS || !path.startsWith(START) || !path.endsWith(END)) return null
  const keys = path.slice(START.length, -END.length).split(',')
  if (keys.length > MOST_SETS || !keys.every(isSet)) return null
  return { status: 200, headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': KEPT }, body: keys.map(ruleOf).join('') }
}
