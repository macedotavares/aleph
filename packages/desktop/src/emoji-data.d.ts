// The emoji panel's data, joined at build time (scripts/emoji-data.ts,
// served by electron.vite.config.ts).
declare module 'virtual:aleph-emoji' {
  import type { EmojiData } from '@aleph/shared'
  const data: EmojiData
  export default data
}
