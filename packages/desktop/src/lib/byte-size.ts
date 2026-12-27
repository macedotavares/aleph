// A file's size as the window writes it: "512 B", "48 KB", "3.2 MB". Kept
// apart from the words that read the platform (`storage-words.ts`), so a
// module that only needs a size, such as publishing's words and the action
// catalog that reads them, never loads `platform.ts`.

/** "5 B", "12 KB", "1.2 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
