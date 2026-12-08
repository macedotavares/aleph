import { useCallback, useEffect, useState } from 'react'
import type { RecentWorkspace } from '@aleph/shared'
import { workspaceService } from '../services/workspace-service.js'
import { errorWords } from '../lib/error-words.js'

// What each action says when the main process gives no words of its own. Its
// own sentence reaches the screen without the bridge's prefix (`errorWords`).
const FAILED = {
  open: 'Aleph couldn’t open the workspace.',
  create: 'Aleph couldn’t create the workspace.',
  forget: 'Aleph couldn’t remove the workspace from the list.',
  reveal: 'Aleph couldn’t show the workspace’s folder.',
  log: 'Aleph couldn’t show the log.',
}

/**
 * Everything the workspace switcher and the setup screen can do: list and
 * prune the recents, show one in its folder, switch to, open or create a
 * workspace, and show the log of an open that failed.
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
      .catch((e: unknown) => { console.error('Failed to load recent workspaces:', e) })
  }, [])

  useEffect(reload, [reload])

  const run = useCallback(async (pick: () => Promise<string | null>, act: (p: string) => Promise<void>, failed: string) => {
    setError(null)
    try {
      const path = await pick()
      if (!path) return
      setBusy(true)
      await act(path)
    } catch (e) {
      // why: the error is shown to the person.
      setBusy(false)
      setError(errorWords(e, failed))
    }
  }, [])

  const switchTo = useCallback(
    (dir: string) => run(() => Promise.resolve(dir), d => workspaceService.open(d), FAILED.open),
    [run],
  )
  const openExisting = useCallback(
    () => run(() => workspaceService.pickExisting(), d => workspaceService.open(d), FAILED.open),
    [run],
  )
  const createNew = useCallback(
    () => run(() => workspaceService.pickNewFolder(), d => workspaceService.create(d), FAILED.create),
    [run],
  )
  const forget = useCallback(async (path: string) => {
    setError(null)
    try {
      await workspaceService.forgetRecent(path)
      setRecents(list => list.filter(r => r.path !== path))
    } catch (e) {
      // why: the error is shown to the person.
      setError(errorWords(e, FAILED.forget))
    }
  }, [])

  /** Something shown in the file manager: only a failure says anything. */
  const show = useCallback(async (act: () => Promise<void>, failed: string) => {
    setError(null)
    try {
      await act()
    } catch (e) {
      // why: the error is shown to the person.
      setError(errorWords(e, failed))
    }
  }, [])
  const reveal = useCallback((path: string) => show(() => workspaceService.reveal(path), FAILED.reveal), [show])
  const showLog = useCallback(() => show(() => workspaceService.revealStartupLog(), FAILED.log), [show])

  return { recents, busy, error, reload, switchTo, openExisting, createNew, forget, reveal, showLog }
}
