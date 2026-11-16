import { emojiLang, emojiSet, systemEmoji, type EmojiSet } from './emoji-panel.js'

// The emoji panel's set, read once a session (docs/plans/emoji-panel.md):
// the six languages' data from disk, a module of its own the build joins,
// fitted to what the system draws. Settings › Workspace starts the read as
// it opens, so a click finds the set in memory and the panel opens at once.

let loading: Promise<EmojiSet> | null = null
let held: EmojiSet | null = null

/** The set, read on the first call; each later call has it. */
export function loadEmojiSet(): Promise<EmojiSet> {
  loading ??= import('virtual:aleph-emoji').then(({ default: data }) => {
    held = emojiSet(data, { lang: emojiLang(navigator.languages), ...systemEmoji(data) })
    return held
  })
  return loading
}

/** The set, once read; null before. */
export function heldEmojiSet(): EmojiSet | null {
  return held
}
