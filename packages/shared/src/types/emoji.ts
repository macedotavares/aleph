// The emoji the workspace's emoji panel offers (docs/plans/emoji-panel.md):
// emojibase's data in six languages, joined at build time
// (`packages/desktop/scripts/emoji-data.ts`) into one module the panel
// reads from disk.

/** The languages an emoji's name is searched in, English first. */
export const EMOJI_LANGS = ['en', 'pt', 'fr', 'es', 'de', 'it'] as const
export type EmojiLang = (typeof EMOJI_LANGS)[number]

/** A skin tone, as emojibase and Frimousse name them; `none` is the yellow default. */
export const SKIN_TONES = ['none', 'light', 'medium-light', 'medium', 'medium-dark', 'dark'] as const
export type SkinTone = (typeof SKIN_TONES)[number]

/**
 * One emoji: itself, its category (emojibase's group order), the Unicode
 * emoji version it came in, its name in each of `EMOJI_LANGS`, its
 * keywords' words in all six cut by S5's rule (`searchWords`), space
 * joined, and its five toned forms, light to dark, when it takes a tone.
 */
export type EmojiEntry = readonly [emoji: string, group: number, version: number, labels: readonly string[], words: string, skins?: readonly string[]]

export interface EmojiData {
  /** Each category's name by group order, in English as Aleph's words are; the components group (2) is ''. */
  readonly groups: readonly string[]
  /** Each skin tone's name, in English. */
  readonly tones: Readonly<Record<Exclude<SkinTone, 'none'>, string>>
  /** In emojibase's order, the components left out. */
  readonly emojis: readonly EmojiEntry[]
}
