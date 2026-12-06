// The notice for a file or folder the session can't read (macedotavares/aleph-backlog#1362,
// docs/plans/unread-toast.md): each path is told to the windows once a session, however often a
// pass finds it failing, and whatever no window heard waits for the next to ask (`take`), as the
// files left out of the load do.

import type { UnreadFile } from '@aleph/shared'

/** Hears the files and folders the session couldn't read; the app tells the windows. True when a window heard them. */
export type UnreadListener = (files: UnreadFile[]) => boolean

export function createUnreadNotices(hear: UnreadListener): {
  note: (found: ReadonlyMap<string, string>) => void
  take: () => UnreadFile[]
  reset: () => void
} {
  const told = new Set<string>()
  let pending: UnreadFile[] = []
  return {
    /** Tells the entries of `found` not told yet, sorted by path; a pass that finds none new says nothing. */
    note: (found) => {
      const fresh = [...found]
        .filter(([path]) => !told.has(path))
        .map(([path, code]): UnreadFile => ({ path, code }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
      if (fresh.length === 0) return
      for (const file of fresh) told.add(file.path)
      if (!hear(fresh)) pending.push(...fresh)
    },
    /** What no window has heard of yet, once. */
    take: () => {
      const files = pending
      pending = []
      return files
    },
    reset: () => {
      told.clear()
      pending = []
    },
  }
}
