/**
 * `in_use`: the configured file is open in another copy of Aleph on this
 * machine (a dev build and the packaged app, say). Two writers on one org file
 * would each overwrite the other's edits, so the second one stops at setup.
 *
 * `unreadable`: the file exists and couldn't be loaded, even into a fresh
 * index. Aleph leaves it untouched and stops at setup, since writing the
 * index back would replace the notes with whatever the index held.
 */
export type WorkspaceStatusKind =
  | 'ready'
  | 'missing'
  | 'not_configured'
  | 'in_use'
  | 'unreadable'
  /** The config names a bare `.org` file from before workspaces were
   *  folders (`docs/plans/workspace-vault.md`). Setup offers the one-time
   *  move into a folder. */
  | 'needs_adoption'
  /** The workspace folder holds several root `.org` files, which only a
   *  change made outside Aleph produces. Setup names them; one file per
   *  workspace is the model. */
  | 'ambiguous'

export interface WorkspaceStatus {
  /** The workspace's org file, when one is identified. */
  path: string | null
  /** The workspace folder (null before adoption and on first run). */
  dir: string | null
  status: WorkspaceStatusKind
}

/** One entry in the workspace switcher's recent list. `path` is the
 *  workspace folder (`docs/plans/workspace-vault.md`). */
export interface RecentWorkspace {
  path: string
  /** The workspace's name (`workspaceName`): the folder's own name. */
  name: string
  /** The parent folder, with the home directory shown as `~`. */
  displayDir: string
  /** Checked when the list is fetched; a moved folder stays listed but inert. */
  exists: boolean
  /** The workspace this launch has open (or tried to, when it is missing). */
  current: boolean
}

/**
 * A workspace as the app names it: the folder's own name — or, for a path
 * from before workspaces were folders, the file name without `.org`. The
 * path stays in the tooltips.
 */
export function workspaceName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const file = i >= 0 ? path.slice(i + 1) : path
  return file.length > 4 && file.toLowerCase().endsWith('.org') ? file.slice(0, -4) : file
}
