// The one rename that renamed the workspace's folder (#2216). The window starts
// over after it, so what the field asked for waits in this window's
// sessionStorage, and the window that comes back says the folder was renamed
// only when the folder it opened on carries that name: a refused rename says
// nothing.

import { workspaceName } from '@aleph/shared'
import { getWorkspaceStatus } from './ipc.js'

const KEY = 'aleph.renamed-folder'
let said: string | null = null

/** Note the folder name a rename is about to ask for; null forgets it, once the answer is that the folder stayed. */
export function askedForFolder(folder: string | null): void {
  if (folder === null) sessionStorage.removeItem(KEY)
  else sessionStorage.setItem(KEY, folder)
}

/** Whether the window came back from a rename: true holds the folder's new name for `renamedFolder`. */
export async function cameBackRenamed(): Promise<boolean> {
  const asked = sessionStorage.getItem(KEY)
  if (asked === null) return false
  const status = await getWorkspaceStatus()
  sessionStorage.removeItem(KEY)
  if (status.dir === null || workspaceName(status.dir) !== asked) return false
  said = asked
  return true
}

/** The new name Settings › Workspace says the folder has, until `forgetRenamedFolder`. */
export function renamedFolder(): string | null {
  return said
}

export function forgetRenamedFolder(): void {
  said = null
}
