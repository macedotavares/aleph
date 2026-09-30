import { useCallback, useEffect, useState } from 'react'
import type { RecentWorkspace } from '@aleph/shared'
import { workspaceService } from '../services/workspace-service.js'

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/**
 * Everything the workspace switcher and the setup screen can do: list and
 * prune the recents, show one in its folder, and switch to, open or create a
 * workspace.
 *
 * A successful switch opens the other workspace in place and reloads the
 * window, so `busy` is never cleared on the success path: the page it would
 * clear is about to start over.
 */
export function useWorkspaceSwitcher() {
  const [recents, setRecents] = useState<RecentWorkspace[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Re-run each time the list is shown: whether a file still exists is only
  // true at the moment it is checked.
  const reload = useCallback(() => {
    workspaceService
      .listRecent()
      .then(setRecents)
      .catch(e => console.error('Failed to load recent workspaces:', e))
  }, [])

  useEffect(reload, [reload])

  const run = useCallback(async (pick: () => Promise<string | null>, act: (p: string) => Promise<void>) => {
    setError(null)
    try {
      const path = await pick()
      if (!path) return
      setBusy(true)
      await act(path)
    } catch (e) {
      setBusy(false)
      setError(message(e))
    }
  }, [])

  const switchTo = useCallback(
    (path: string) => run(() => Promise.resolve(path), p => workspaceService.setPath(p)),
    [run],
  )
  const openExisting = useCallback(
    () => run(() => workspaceService.pickExisting(), p => workspaceService.setPath(p)),
    [run],
  )
  const createNew = useCallback(
    () => run(() => workspaceService.pickNewFile(), p => workspaceService.create(p)),
    [run],
  )

  const forget = useCallback(async (path: string) => {
    setError(null)
    try {
      await workspaceService.forgetRecent(path)
      setRecents(list => list.filter(r => r.path !== path))
    } catch (e) {
      setError(message(e))
    }
  }, [])

  const reveal = useCallback(async (path: string) => {
    setError(null)
    try {
      await workspaceService.reveal(path)
    } catch (e) {
      setError(message(e))
    }
  }, [])

  return { recents, busy, error, reload, switchTo, openExisting, createNew, forget, reveal }
}
