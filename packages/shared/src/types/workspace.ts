export type WorkspaceStatusKind = 'ready' | 'missing' | 'not_configured'

export interface WorkspaceStatus {
  path: string | null
  status: WorkspaceStatusKind
}

/** One entry in the workspace switcher's recent list. */
export interface RecentWorkspace {
  path: string
  /** The file name, e.g. `notes.org`. */
  name: string
  /** The parent folder, with the home directory shown as `~`. */
  displayDir: string
  /** Checked when the list is fetched; a moved file stays listed but inert. */
  exists: boolean
  /** The workspace this launch has open (or tried to, when it is missing). */
  current: boolean
}
