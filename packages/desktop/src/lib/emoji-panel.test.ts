import { beforeEach, describe, expect, it } from 'vitest'
import { present, type EmojiData } from '@aleph/shared'
import { buildEmojiData } from '../../scripts/emoji-data.js'
import {
  NEAR_CATEGORY,
  RECENT_CATEGORY,
  RECENT_KEPT,
  RESULTS_CATEGORY,
  categoryStarts,
  emojiLang,
  emojiSet,
  panelData,
  readRecentEmoji,
  readSkinTone,
  rememberEmoji,
  saveSkinTone,
  systemEmoji,
  untoned,
} from './emoji-panel.js'
import { NEAR_LABEL } from './near-rows.js'

// The emoji panel's grid (docs/plans/emoji-panel.md), from the data the
// build joins: the six languages, S5's rule, Recent, the tones, the
// emoji the system can't draw.

const data: EmojiData = buildEmojiData()
const everything = { maxVersion: 99, flags: true }
const pt = emojiSet(data, { lang: 'pt', ...everything })
const en = emojiSet(data, { lang: 'en', ...everything })
const shown = (query: string, set = pt, recent: string[] = []) => panelData(set, { query, recent }).emojis.map((e) => e.emoji)

describe('the emoji panel finds an emoji', () => {
  it('by its name in any of the six languages', () => {
    for (const q of ['cat', 'gato', 'chat', 'Katze', 'gatto']) expect(shown(q), q).toContain('🐈')
    for (const q of ['fox', 'raposa', 'renard', 'zorro', 'Fuchs', 'volpe']) expect(shown(q), q).toContain('🦊')
  })

  it('with accents aside, and a plural for its singular', () => {
    expect(shown('coracao')).toEqual(shown('coração'))
    expect(shown('coracao')).toContain('❤️')
    expect(shown('gatos')).toContain('🐈')
  })

  it('named in your language first, then in another, then by its keywords', () => {
    // "gato" names the cat in Portuguese and Spanish; its keywords name more.
    const results = shown('gato')
    expect(results.indexOf('🐈')).toBeLessThan(results.indexOf('😺'))
    // In English "heart" starts "Heart suit" and only follows "Red".
    const hearts = shown('heart', en)
    expect(hearts.indexOf('♥️')).toBeLessThan(hearts.indexOf('❤️'))
  })

  it('lists what a typo may have meant under its own heading, after the matches', () => {
    const data = panelData(en, { query: 'raccon', recent: [] })
    expect(data.categories).toEqual([{ index: NEAR_CATEGORY, label: NEAR_LABEL }])
    expect(data.emojis.map((e) => e.emoji)).toContain('🦝')
    const found = panelData(en, { query: 'raccoon', recent: [] })
    expect(found.categories[0]).toEqual({ index: RESULTS_CATEGORY, label: 'Results' })
  })

  it('a pasted emoji, or a symbol with no letters, throws nothing and finds that emoji (backlog #1663)', () => {
    expect(shown('🧭')).toEqual(['🧭'])
    expect(shown(' 🧭 ')).toEqual(['🧭'])
    expect(shown('???')).toEqual([])
    expect(() => panelData(pt, { query: '🧭', recent: [] })).not.toThrow()
  })

  it('finds nothing for words no emoji holds', () => {
    expect(panelData(pt, { query: 'qqxzv', recent: [] })).toMatchObject({ emojis: [], categories: [] })
  })
})

describe('the grid with nothing typed', () => {
  it('starts with Recent, newest first, then every category in emojibase’s order', () => {
    const grid = panelData(pt, { query: '', recent: ['🦊', '👋🏽', 'not an emoji'] })
    expect(grid.categories.map((c) => c.label)).toEqual([
      'Recent', 'Smileys & emotion', 'People & body', 'Animals & nature', 'Food & drink', 'Travel & places', 'Activities', 'Objects', 'Symbols', 'Flags',
    ])
    expect(grid.emojis.filter((e) => e.category === RECENT_CATEGORY).map((e) => e.emoji)).toEqual(['🦊', '👋'])
  })

  it('names each emoji in your language', () => {
    expect(present(pt.byForm.get('🦊')).item.label).toBe('Rosto de raposa')
    expect(present(en.byForm.get('🦊')).item.label).toBe('Fox')
  })

  it('lays its categories out in rows of nine, each under its head', () => {
    const grid = panelData(en, { query: '', recent: ['🦊'] })
    const starts = categoryStarts(grid)
    expect(starts[0]).toMatchObject({ index: RECENT_CATEGORY, row: 0, heads: 0 })
    expect(starts[1]).toMatchObject({ index: 0, row: 1, heads: 1 })
    const smileys = grid.emojis.filter((e) => e.category === 0).length
    expect(starts[2]).toMatchObject({ index: 1, row: 1 + Math.ceil(smileys / 9), heads: 2 })
  })
})

describe('what the system draws', () => {
  it('leaves out emoji newer than it draws, and country flags where it draws none', () => {
    const old = emojiSet(data, { lang: 'en', maxVersion: 13, flags: false })
    expect(old.entries.every((e) => e.item.version <= 13)).toBe(true)
    expect(old.byForm.has('🇵🇹')).toBe(false)
    expect(old.byForm.has('🏁')).toBe(true)
  })

  it('reads the newest version from the first emoji of each that draws', () => {
    const newest = Math.max(...data.emojis.map((e) => e[2]))
    expect(systemEmoji(data, () => true)).toEqual({ maxVersion: newest, flags: true })
    const firstOf14 = present(data.emojis.find((e) => e[2] === 14))[0]
    const drawsTo14 = (emoji: string) => present(data.emojis.find((e) => e[0] === emoji))[2] <= 14 && emoji !== '🇪🇺'
    expect(systemEmoji(data, drawsTo14)).toEqual({ maxVersion: 14, flags: false })
    expect(firstOf14).toBeTruthy()
  })
})

describe('this Mac’s picks and tone', () => {
  beforeEach(() => { localStorage.clear() })

  it('keeps the picks newest first, once each, untoned, as many as Recent shows', () => {
    rememberEmoji('🦊')
    rememberEmoji(untoned(pt, '👋🏽'))
    rememberEmoji('🦊')
    expect(readRecentEmoji()).toEqual(['🦊', '👋'])
    for (let i = 0; i < 30; i++) rememberEmoji(String(i))
    expect(readRecentEmoji()).toHaveLength(RECENT_KEPT)
  })

  it('keeps the tone, and reads none as the yellow default', () => {
    expect(readSkinTone()).toBe('none')
    saveSkinTone('medium-dark')
    expect(readSkinTone()).toBe('medium-dark')
    localStorage.setItem('aleph:emoji-tone', 'purple')
    expect(readSkinTone()).toBe('none')
  })

  it('tones only the emoji that take one', () => {
    expect(present(pt.byForm.get('👋')).item.skins?.['medium-dark']).toBe('👋🏾')
    expect(present(pt.byForm.get('🦊')).item.skins).toBeUndefined()
  })
})

describe('your language', () => {
  it('is the first of the six among your languages, English otherwise', () => {
    expect(emojiLang(['pt-PT', 'en-US'])).toBe('pt')
    expect(emojiLang(['ja-JP', 'de-CH'])).toBe('de')
    expect(emojiLang(['ja-JP'])).toBe('en')
  })
})
