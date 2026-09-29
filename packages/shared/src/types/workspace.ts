/**
 * `in_use`: the configured file is open in another copy of Aleph on this
 * machine (a dev build and the packaged app, say). Two writers on one org file
 * would each overwrite the other's edits, so the second one stops at setup.
 *
 * `unreadable`: the file exists and couldn't be loaded, even into a fresh
 * index. Aleph leaves it untouched and stops at setup, since writing the
 * index back would replace the notes with whatever the index held.
 */
export type WorkspaceStatusKind = 'ready' | 'missing' | 'not_configured' | 'in_use' | 'unreadable'

export interface WorkspaceStatus {
  path: string | null
  status: WorkspaceStatusKind
}

/** One entry in the workspace switcher's recent list. */
export interface RecentWorkspace {
  path: string
  /** The workspace's name (`workspaceName`), e.g. `notes` for `notes.org`. */
  name: string
  /** The parent folder, with the home directory shown as `~`. */
  displayDir: string
  /** Checked when the list is fetched; a moved file stays listed but inert. */
  exists: boolean
  /** The workspace this launch has open (or tried to, when it is missing). */
  current: boolean
}

/**
 * A workspace as the app names it: the file name without `.org`, which
 * every workspace has. The path stays in the tooltips.
 */
export function workspaceName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const file = i >= 0 ? path.slice(i + 1) : path
  return file.length > 4 && file.toLowerCase().endsWith('.org') ? file.slice(0, -4) : file
}
