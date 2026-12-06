import type { UnreadFile } from '@aleph/shared'

/**
 * Hear the files and folders the session couldn't read (#1362): the ones no
 * window had heard of as this one started, then each new one. Returns the
 * unsubscribe; a no-op with no bridge. Kept beside `ipc.ts`, whose size the
 * ratchet holds.
 */
export function onWorkspaceUnread(callback: (files: UnreadFile[]) => void): () => void {
  if (typeof window.aleph === 'undefined') return () => {}
  const off = window.aleph.onWorkspaceUnread?.(callback) ?? (() => {})
  void window.aleph.takeUnreadFiles?.().then((files) => {
    if (files.length > 0) callback(files)
  })
  return off
}
