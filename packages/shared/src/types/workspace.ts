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
  /** The workspace's name: its own (`WorkspaceSettings.name`), else its folder's (`workspaceName`). */
  name: string
  /** Its emoji, from its settings; null for none. */
  emoji: string | null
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

/**
 * The file was changed outside Aleph and the index reloaded from it, in
 * place (LR1, docs/plans/live-reload.md). Sent to every window, which reads
 * again what it shows, drops the undo steps that named the blocks changed,
 * and says so in a toast.
 */
export interface WorkspaceReload {
  /** The blocks whose headings changed outside Aleph: own lines, children, or gone. */
  changed: string[]
  /** How many headings changed: the toast's count. */
  headings: number
  /** Blocks changed on both sides: Aleph's text kept, the file's beside it as a copy. */
  conflicts: number
}

/**
 * The workspace's own settings, kept in its folder and carried with it, in
 * `.aleph/settings.json` (docs/plans/workspace-settings.md). A key at its
 * default isn't written.
 */
export interface WorkspaceSettings {
  /** The workspace's name, standing apart from its folder's; null: the folder's. */
  name: string | null
  /** An emoji beside its name; null: none. */
  emoji: string | null
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = { name: null, emoji: null }

/** The name a workspace shows: its own, else its folder's. */
export function workspaceDisplayName(path: string, settings: WorkspaceSettings): string {
  return settings.name ?? workspaceName(path)
}
