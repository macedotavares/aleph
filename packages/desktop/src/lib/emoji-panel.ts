import type { EmojiData as PanelData } from 'frimousse'
import { EMOJI_LANGS, SKIN_TONES, isNearMatch, rankByNames, searchWords, type EmojiData, type EmojiLang, type SkinTone, present } from '@aleph/shared'
import { NEAR_LABEL } from './near-rows.js'

// The workspace's emoji panel (docs/plans/emoji-panel.md): what its grid
// shows, from the six languages' data (`virtual:aleph-emoji`), for what's
// typed and the emoji picked before. Frimousse draws it; this says what it
// draws.

/** The grid's emoji a row. */
export const PANEL_COLUMNS = 9
/** How many recent picks Recent shows: two rows. */
export const RECENT_KEPT = PANEL_COLUMNS * 2
/** Fewer matches than this, and the emoji a typo may have meant follow. */
const NEAR_ROOM = 40

// The panel's own categories, past emojibase's groups (0 to 9).
export const RECENT_CATEGORY = 100
export const RESULTS_CATEGORY = 101
export const NEAR_CATEGORY = 102

type PanelEmoji = PanelData['emojis'][number]

/** An emoji as the panel holds it: what Frimousse draws, and its names cut for the search. */
interface PanelEntry {
  readonly item: PanelEmoji
  /** Its label in your language, in English, in the other four, then its keywords. */
  readonly names: ReadonlyArray<readonly string[]>
}

/** The emoji this system draws, named in your language. */
export interface EmojiSet {
  readonly lang: EmojiLang
  readonly entries: readonly PanelEntry[]
  /** emojibase's groups that hold an emoji, in order. */
  readonly categories: ReadonlyArray<{ index: number; label: string }>
  readonly tones: PanelData['skinTones']
  /** An emoji's entry by any of its forms, toned or not. */
  readonly byForm: ReadonlyMap<string, PanelEntry>
}

/** The first of your languages the names come in; English otherwise. */
export function emojiLang(languages: readonly string[]): EmojiLang {
  for (const l of languages) {
    const lang = EMOJI_LANGS.find((e) => l.toLowerCase().split('-')[0] === e)
    if (lang !== undefined) return lang
  }
  return 'en'
}

// A flag drawn from two regional indicators (a country's) or from tag
// characters (England's, Scotland's): systems with no flags (Windows) draw
// them as letters.
const COUNTRY_FLAG = /^\p{Regional_Indicator}{2}$|\u{E0067}/u
const TONED = ['light', 'medium-light', 'medium', 'medium-dark', 'dark'] as const

/**
 * The set the panel draws: the emoji up to the newest version the system
 * draws, country flags only where it draws them, each named in `lang`.
 */
export function emojiSet(data: EmojiData, { lang, maxVersion, flags }: { lang: EmojiLang; maxVersion: number; flags: boolean }): EmojiSet {
  const order = [EMOJI_LANGS.indexOf(lang), ...EMOJI_LANGS.flatMap((l, i) => (l === lang ? [] : [i]))]
  const entries: PanelEntry[] = []
  const byForm = new Map<string, PanelEntry>()
  const groups = new Set<number>()
  for (const [emoji, group, version, labels, words, skins] of data.emojis) {
    if (version > maxVersion || (!flags && COUNTRY_FLAG.test(emoji))) continue
    const item: PanelEmoji = {
      emoji,
      category: group,
      label: present(labels[present(order[0])]),
      version,
      tags: [],
      ...(skins === undefined ? {} : { skins: Object.fromEntries(TONED.map((t, i) => [t, present(skins[i])])) as PanelEmoji['skins'] }),
    }
    const entry: PanelEntry = { item, names: [...order.map((i) => searchWords(present(labels[i]))), words === '' ? [] : words.split(' ')] }
    entries.push(entry)
    byForm.set(emoji, entry)
    for (const toned of skins ?? []) byForm.set(toned, entry)
    groups.add(group)
  }
  const categories = data.groups.flatMap((label, index) => (groups.has(index) && label !== '' ? [{ index, label }] : []))
  return { lang, entries, categories, tones: data.tones, byForm }
}

/**
 * What the grid shows: with nothing typed, Recent (your last picks, newest
 * first) and then every category; with something typed, the matches by
 * S5's rule (best name first: your language's label, another's, the
 * keywords), then under "Close to what you typed" what a typo may have
 * meant.
 */
export function panelData(set: EmojiSet, { query, recent }: { query: string; recent: readonly string[] }): PanelData {
  if (query.trim() !== '') {
    // A pasted emoji has no words to rank by: it finds itself (backlog #1663).
    if (searchWords(query).length === 0) {
      const entry = set.byForm.get(query.trim())
      const hit = entry === undefined ? [] : [{ ...entry.item, category: RESULTS_CATEGORY }]
      return {
        locale: set.lang,
        emojis: hit,
        categories: hit.length > 0 ? [{ index: RESULTS_CATEGORY, label: 'Results' }] : [],
        skinTones: set.tones,
      }
    }
    const ranked = rankByNames(set.entries, query, (e) => e.names, NEAR_ROOM)
    const found = ranked.filter((r) => !isNearMatch(present(r.match))).map((r) => ({ ...r.item.item, category: RESULTS_CATEGORY }))
    const near = ranked.filter((r) => isNearMatch(present(r.match))).map((r) => ({ ...r.item.item, category: NEAR_CATEGORY }))
    return {
      locale: set.lang,
      emojis: [...found, ...near],
      categories: [
        ...(found.length > 0 ? [{ index: RESULTS_CATEGORY, label: 'Results' }] : []),
        ...(near.length > 0 ? [{ index: NEAR_CATEGORY, label: NEAR_LABEL }] : []),
      ],
      skinTones: set.tones,
    }
  }
  const recents = recent.flatMap((e) => {
    const entry = set.byForm.get(e)
    return entry === undefined ? [] : [{ ...entry.item, category: RECENT_CATEGORY }]
  })
  return {
    locale: set.lang,
    emojis: [...recents, ...set.entries.map((e) => e.item)],
    categories: [...(recents.length > 0 ? [{ index: RECENT_CATEGORY, label: 'Recent' }] : []), ...set.categories],
    skinTones: set.tones,
  }
}

/**
 * Where each category the grid shows starts, in rows and in heads before
 * it, as Frimousse lays them out: a category's emoji fill rows of
 * `columns`, each category under its head, an empty one left out.
 */
export function categoryStarts(data: PanelData, columns = PANEL_COLUMNS): Array<{ index: number; label: string; row: number; heads: number }> {
  const counts = new Map<number, number>()
  for (const e of data.emojis) counts.set(e.category, (counts.get(e.category) ?? 0) + 1)
  const out: Array<{ index: number; label: string; row: number; heads: number }> = []
  let row = 0
  for (const c of data.categories) {
    const n = counts.get(c.index) ?? 0
    if (n === 0) continue
    out.push({ index: c.index, label: c.label, row, heads: out.length })
    row += Math.ceil(n / columns)
  }
  return out
}

/** The emoji `emoji` is a form of, untoned: what Recent keeps. */
export function untoned(set: EmojiSet, emoji: string): string {
  return set.byForm.get(emoji)?.item.emoji ?? emoji
}

// This Mac's choices, out of the workspace's files, as Cmd+F's recent
// searches are (lib/recent-searches.ts).
const RECENT_KEY = 'aleph:emoji-recent'
const TONE_KEY = 'aleph:emoji-tone'

/** Your recent picks, newest first, untoned; none when storage is out of reach. */
export function readRecentEmoji(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((e): e is string => typeof e === 'string' && e !== '').slice(0, RECENT_KEPT) : []
  } catch {
    // why: unreadable storage means no recent picks.
    return []
  }
}

/** Keep `emoji` (untoned) as your newest pick. */
export function rememberEmoji(emoji: string): void {
  const next = [emoji, ...readRecentEmoji().filter((e) => e !== emoji)].slice(0, RECENT_KEPT)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // why: out of reach: the pick goes unremembered.
  }
}

/** The skin tone you picked last; none picked, the yellow default. */
export function readSkinTone(): SkinTone {
  try {
    const t = localStorage.getItem(TONE_KEY)
    return SKIN_TONES.find((s) => s === t) ?? 'none'
  } catch {
    // why: unreadable storage means no tone was picked.
    return 'none'
  }
}

export function saveSkinTone(tone: SkinTone): void {
  try {
    localStorage.setItem(TONE_KEY, tone)
  } catch {
    // why: out of reach: the tone holds while the app runs.
  }
}

/**
 * Whether the system draws `emoji` as one coloured picture: drawn in blue
 * and in red, a colour emoji's pixels don't change, and an emoji it lacks
 * is drawn as several glyphs, too wide. Frimousse's own check (MIT),
 * which its data loader runs and Aleph's data skips.
 */
function drawsEmoji(emoji: string): boolean {
  const size = 2
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (ctx === null) return true
  ctx.canvas.width = size
  ctx.canvas.height = size
  ctx.font = `${size}px 'Apple Color Emoji', 'Noto Color Emoji', 'Segoe UI Emoji', sans-serif`
  ctx.textBaseline = 'middle'
  if (ctx.measureText(emoji).width >= size * 2) return false
  ctx.fillStyle = '#00f'
  ctx.fillText(emoji, 0, 0)
  const blue = ctx.getImageData(0, 0, size, size).data
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#f00'
  ctx.fillText(emoji, 0, 0)
  const red = ctx.getImageData(0, 0, size, size).data
  for (let i = 0; i < blue.length; i++) if (blue[i] !== red[i]) return false
  return true
}

/** The newest emoji version the system draws, and whether it draws country flags. */
export function systemEmoji(data: EmojiData, draws: (emoji: string) => boolean = drawsEmoji): { maxVersion: number; flags: boolean } {
  const firstOf = new Map<number, string>()
  for (const [emoji, , version] of data.emojis) if (!firstOf.has(version)) firstOf.set(version, emoji)
  const versions = [...firstOf.keys()].sort((a, b) => b - a)
  const maxVersion = versions.find((v) => draws(present(firstOf.get(v)))) ?? versions[versions.length - 1] ?? 0
  return { maxVersion, flags: draws('🇪🇺') }
}
